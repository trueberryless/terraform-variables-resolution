import type {
  Config,
  Definition,
  Definitions,
  ModuleCall,
  Variable,
} from "./config";
import { type AccessExpression, evaluate, type ResolvedName } from "./evaluate";
import { type Expression, parseExpression } from "./expression";
import type { Value } from "./value";

/** Caps the usages per module, because nested modules multiply them. */
const MAX_CONTEXTS = 500;

export function createModule(directory: string, configs: Config[]): Module {
  const module: Module = {
    callers: [],
    calls: new Map(),
    directory,
    locals: new Map(),
    outputs: new Map(),
    variableSets: [],
    variables: new Map(),
  };

  for (const config of configs) {
    for (const [name, local] of config.locals) module.locals.set(name, local);
    for (const [name, output] of config.outputs) {
      module.outputs.set(name, output);
    }
    for (const [name, variable] of config.variables) {
      const previous = module.variables.get(name);
      module.variables.set(name, {
        default: variable.default ?? previous?.default,
        isSensitive: variable.isSensitive || (previous?.isSensitive ?? false),
      });
    }
    for (const call of config.calls) {
      const previous = module.calls.get(call.name);
      module.calls.set(call.name, {
        arguments: previous
          ? new Map([...previous.arguments, ...call.arguments])
          : call.arguments,
        directory: call.directory ?? previous?.directory,
        name: call.name,
      });
    }
  }

  return module;
}

/** Removes everything that depends on other modules or on variable files. */
export function resetLinks(module: Module): void {
  module.callers = [];
  module.contexts = undefined;
  module.variableSets = [];
}

/** Returns one context for each way that the module is used in the project. */
export function getContexts(module: Module): Context[] {
  if (module.contexts) return module.contexts;

  // Modules that call each other in a cycle see this empty list.
  module.contexts = [];
  const contexts: Context[] = [];
  for (const { call, module: caller } of module.callers) {
    for (const parent of getContexts(caller)) {
      if (contexts.length === MAX_CONTEXTS) break;
      contexts.push(getChildContext(parent, call, module));
    }
  }
  if (module.callers.length === 0 || module.variableSets.length > 0) {
    const variableSets =
      module.variableSets.length > 0 ? module.variableSets : [new Map()];
    for (const inputs of variableSets) {
      contexts.push(createContext(module, inputs));
    }
  }

  module.contexts = contexts;
  return contexts;
}

/** Evaluates an expression from one of the module's files. */
export function evaluateInContext(
  expression: Expression,
  source: Definition["source"],
  context: Context
): Value {
  return evaluate(expression, {
    resolve: (root, accesses) => resolveName(root, accesses, context),
    source,
  });
}

function resolveName(
  root: string,
  accesses: AccessExpression[],
  context: Context
): ResolvedName | undefined {
  const name = getKey(accesses[0]);
  if (name === undefined) return;

  if (root === "module") return resolveOutput(name, accesses, context);
  if (root !== "local" && root !== "var") return;

  const value =
    root === "local"
      ? evaluateDefinition(context.module.locals.get(name), context)
      : resolveVariable(name, context);
  return value && { accessCount: 1, value };
}

function resolveVariable(name: string, context: Context): Value | undefined {
  const variable = context.module.variables.get(name);
  const input = context.inputs.get(name);
  const value = input
    ? evaluateDefinition(input, context.parent ?? context)
    : evaluateDefinition(variable?.default, context);

  return value && variable?.isSensitive
    ? { kind: "unknown", origin: value.origin, text: "(sensitive value)" }
    : value;
}

function resolveOutput(
  name: string,
  accesses: AccessExpression[],
  context: Context
): ResolvedName | undefined {
  const call = context.module.calls.get(name);
  if (!call?.module || isInside(context, call.module)) return;

  const outputIndex = accesses[1]?.isIndex ? 2 : 1;
  const output = getKey(accesses[outputIndex]);
  if (output === undefined) return;

  const value = evaluateDefinition(
    call.module.outputs.get(output),
    getChildContext(context, call, call.module)
  );
  return value && { accessCount: outputIndex + 1, value };
}

/** Detects modules that call themselves, which would nest contexts forever. */
function isInside(context: Context | undefined, module: Module): boolean {
  return (
    context !== undefined &&
    (context.module === module || isInside(context.parent, module))
  );
}

function evaluateDefinition(
  definition: Definition | undefined,
  context: Context
): Value | undefined {
  if (!definition || definition.start === definition.end) return;
  if (context.values.has(definition)) return context.values.get(definition);

  // Definitions that refer to themselves see this missing value.
  context.values.set(definition, undefined);
  const { end, source, start } = definition;
  definition.expression ??= parseExpression(source.text, start, end);
  const value = evaluateInContext(definition.expression, source, context);
  context.values.set(definition, value);
  return value;
}

function getChildContext(parent: Context, call: LinkedCall, module: Module) {
  let context = parent.children.get(call);
  if (!context) {
    context = createContext(module, call.arguments, parent);
    parent.children.set(call, context);
  }
  return context;
}

function createContext(
  module: Module,
  inputs: Definitions,
  parent?: Context
): Context {
  return { children: new Map(), inputs, module, parent, values: new Map() };
}

function getKey(access?: AccessExpression) {
  return access?.key.kind === "literal" ? String(access.key.value) : undefined;
}

/** One way a module is used: by a `module` block, or as a root module with a set of variable files. */
export interface Context {
  children: Map<LinkedCall, Context>;
  inputs: Definitions;
  module: Module;
  parent: Context | undefined;
  values: Map<Definition, Value | undefined>;
}

interface LinkedCall extends ModuleCall {
  module?: Module;
}

export interface Module {
  callers: { call: LinkedCall; module: Module }[];
  calls: Map<string, LinkedCall>;
  contexts?: Context[] | undefined;
  directory: string;
  locals: Definitions;
  outputs: Definitions;
  /** The values of each variable file that can be used with this root module. */
  variableSets: Definitions[];
  variables: Map<string, Variable>;
}
