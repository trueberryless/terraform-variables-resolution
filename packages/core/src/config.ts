import { dirname, resolve } from "node:path";

import type { Expression } from "./expression";
import {
  isTopLevelBlock,
  readIdentifier,
  skipBalanced,
  skipExpression,
  skipInlineTrivia,
  skipToken,
  skipTrivia,
} from "./scanner";

const BLOCK_TYPES = new Set(["locals", "module", "output", "variable"]);
const LOCAL_MODULE_RE = /^\.\.?(?:\/|$)/;

/** Parses the blocks of a `.tf` or `.tofu` file that can hold or pass on values. */
export function parseConfig(source: Source): Config {
  const { text } = source;
  const config: Config = {
    calls: [],
    locals: new Map(),
    outputs: new Map(),
    variables: new Map(),
  };

  let position = skipTrivia(text, 0);
  while (position < text.length) {
    const type = readIdentifier(text, position);
    if (!type) {
      position = skipTrivia(text, skipToken(text, position));
      continue;
    }

    const header = readBlockHeader(text, position + type.length);
    position = header.end;
    if (text[position] === "{") {
      if (BLOCK_TYPES.has(type)) {
        const body = readBody(source, position + 1);
        addBlock(config, { body, name: header.labels[0], source, type });
        position = body.end;
      } else {
        position = skipBalanced(text, position);
      }
    }
    position = skipTrivia(text, position);
  }

  return config;
}

/** Parses the values of a `.tfvars` or `.tfvars.json` file. */
export function parseVariableFile(source: Source): Definitions {
  return source.path.endsWith(".json")
    ? readJsonBody(source)
    : readBody(source, 0).definitions;
}

function addBlock(config: Config, block: Block) {
  const { body, name, source, type } = block;
  const { definitions } = body;

  if (type === "locals") {
    for (const [local, definition] of definitions) {
      config.locals.set(local, definition);
    }
    return;
  }
  if (!name) return;

  if (type === "variable") {
    config.variables.set(name, {
      default: definitions.get("default"),
      isSensitive: readRawValue(definitions.get("sensitive")) === "true",
    });
  } else if (type === "output") {
    const value = definitions.get("value");
    if (value) config.outputs.set(name, value);
  } else {
    config.calls.push({
      arguments: definitions,
      directory: resolveModuleDirectory(source, definitions.get("source")),
      name,
    });
  }
}

function resolveModuleDirectory(source: Source, definition?: Definition) {
  const path = readRawValue(definition)?.slice(1, -1);
  return path && LOCAL_MODULE_RE.test(path)
    ? resolve(dirname(source.path), path)
    : undefined;
}

function readRawValue(definition?: Definition) {
  return definition?.source.text.slice(definition.start, definition.end);
}

function readBlockHeader(text: string, position: number) {
  const labels: string[] = [];
  position = skipInlineTrivia(text, position);
  while (position < text.length) {
    if (text[position] === '"') {
      const end = skipToken(text, position);
      labels.push(text.slice(position + 1, end - 1));
      position = end;
    } else {
      const label = readIdentifier(text, position);
      if (!label) break;
      labels.push(label);
      position += label.length;
    }
    position = skipInlineTrivia(text, position);
  }
  return { end: position, labels };
}

function readBody(source: Source, position: number): Body {
  const { text } = source;
  const definitions: Definitions = new Map();

  position = skipTrivia(text, position);
  while (position < text.length) {
    if (text[position] === "}") return { definitions, end: position + 1 };
    if (isTopLevelBlock(text, position)) break;

    const name = readIdentifier(text, position);
    if (!name) {
      position = skipTrivia(text, skipToken(text, position));
      continue;
    }

    position = skipInlineTrivia(text, position + name.length);
    if (text[position] === "=") {
      const start = skipInlineTrivia(text, position + 1);
      const end = skipExpression(text, start);
      definitions.set(name, { end, source, start });
      position = end;
    } else {
      position = readBlockHeader(text, position).end;
      if (text[position] === "{") position = skipBalanced(text, position);
    }
    position = skipTrivia(text, position);
  }

  return { definitions, end: position };
}

function readJsonBody(source: Source): Definitions {
  const { text } = source;
  const definitions: Definitions = new Map();

  let position = text.indexOf("{") + 1;
  while (position > 0 && position < text.length) {
    position = skipTrivia(text, position);
    if (text[position] !== '"') break;

    const nameEnd = skipToken(text, position);
    const name = text.slice(position + 1, nameEnd - 1);
    const start = skipTrivia(text, skipTrivia(text, nameEnd) + 1);
    const end = skipExpression(text, start);
    definitions.set(name, { end, source, start });
    position = skipTrivia(text, end) + 1;
  }

  return definitions;
}

export interface Config {
  calls: ModuleCall[];
  locals: Definitions;
  outputs: Definitions;
  variables: Map<string, Variable>;
}

/** The place where a name gets its value. */
export interface Definition {
  end: number;
  /** The parsed value, which is filled in when it is first needed. */
  expression?: Expression;
  source: Source;
  start: number;
}

export type Definitions = Map<string, Definition>;

export interface ModuleCall {
  arguments: Definitions;
  /** The directory of a local module, or `undefined` for registry and remote modules. */
  directory: string | undefined;
  name: string;
}

export interface Source {
  path: string;
  text: string;
}

export interface Variable {
  default: Definition | undefined;
  isSensitive: boolean;
}

interface Block {
  body: Body;
  name: string | undefined;
  source: Source;
  type: string;
}

interface Body {
  definitions: Definitions;
  end: number;
}
