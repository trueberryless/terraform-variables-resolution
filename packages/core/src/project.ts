import { dirname, sep } from "node:path";

import {
  type Config,
  type Definitions,
  parseConfig,
  parseVariableFile,
  type Source,
} from "./config";
import type { Expression } from "./expression";
import {
  compareLoadOrder,
  isAutomaticVariableFile,
  isConfigFile,
} from "./files";
import { createHint, type Hint, type ResolvedValue } from "./hint";
import {
  createModule,
  evaluateInContext,
  getContexts,
  type Module,
  resetLinks,
} from "./module";
import { findReferences } from "./references";
import { formatValue, isKnown } from "./value";

const WHITESPACE_RE = /\s+/g;

/** An in-memory index of Terraform files that knows the value of every reference. */
export class Project {
  readonly #directories = new Map<string, Directory>();
  #isLinked = false;

  get fileCount(): number {
    let count = 0;
    for (const { configFiles, variableFiles } of this.#directories.values()) {
      count += configFiles.size + variableFiles.size;
    }
    return count;
  }

  setFile(path: string, text: string): void {
    const source = { path, text };
    const directory = this.#getOrCreateDirectory(dirname(path));
    if (isConfigFile(path)) {
      directory.configFiles.set(path, { config: parseConfig(source), source });
      directory.module = undefined;
    } else {
      directory.variableFiles.set(path, {
        definitions: parseVariableFile(source),
        source,
      });
    }
    this.#isLinked = false;
  }

  /** Deletes a file, or every file inside of a directory. */
  deletePath(path: string): boolean {
    let isDeleted = false;

    const parent = this.#directories.get(dirname(path));
    if (parent?.configFiles.delete(path)) {
      parent.module = undefined;
      isDeleted = true;
    } else if (parent?.variableFiles.delete(path)) {
      isDeleted = true;
    }
    for (const directory of this.#directories.keys()) {
      if (directory === path || directory.startsWith(path + sep)) {
        isDeleted = this.#directories.delete(directory);
      }
    }

    if (isDeleted) this.#isLinked = false;
    return isDeleted;
  }

  /** Returns a hint for each reference that ends between the offsets `start` and `end`. */
  getHints(path: string, start = 0, end = Infinity): Hint[] {
    if (!this.#isLinked) this.#linkModules();
    const directory = this.#directories.get(dirname(path));
    const file = directory?.configFiles.get(path);
    if (!file || !directory?.module) return [];

    file.references ??= findReferences(file.source.text);
    const hints: Hint[] = [];
    for (const reference of file.references) {
      if (reference.end < start || reference.end > end) continue;
      const hint = resolveReference(reference, file.source, directory.module);
      if (hint) hints.push(hint);
    }
    return hints;
  }

  #getOrCreateDirectory(path: string) {
    let directory = this.#directories.get(path);
    if (!directory) {
      directory = { configFiles: new Map(), variableFiles: new Map() };
      this.#directories.set(path, directory);
    }
    return directory;
  }

  #linkModules() {
    const modules = new Map<string, Module>();
    for (const [path, directory] of this.#directories) {
      if (directory.configFiles.size === 0) continue;
      directory.module ??= createModule(
        path,
        sortFiles(directory.configFiles).map((file) => file.config)
      );
      resetLinks(directory.module);
      modules.set(path, directory.module);
    }

    for (const module of modules.values()) {
      for (const call of module.calls.values()) {
        call.module = call.directory ? modules.get(call.directory) : undefined;
        call.module?.callers.push({ call, module });
      }
    }
    this.#linkVariableFiles(modules);
    this.#isLinked = true;
  }

  #linkVariableFiles(modules: Map<string, Module>) {
    const filesByModule = new Map<Module, VariableFile[]>();
    for (const [path, { variableFiles }] of this.#directories) {
      if (variableFiles.size === 0) continue;
      const owner = findOwner(path, modules);
      const candidates = owner ? [owner] : findRootModules(path, modules);
      for (const file of variableFiles.values()) {
        for (const module of candidates) {
          if (owner || declaresAny(module, file.definitions)) {
            addToGroup(filesByModule, module, file);
          }
        }
      }
    }

    for (const [module, files] of filesByModule) {
      module.variableSets = createVariableSets(module, files);
    }
  }
}

function resolveReference(
  reference: Expression,
  source: Source,
  module: Module
): Hint | undefined {
  const code = source.text
    .slice(reference.start, reference.end)
    .replace(WHITESPACE_RE, " ");
  const values = new Map<string, ResolvedValue>();

  for (const context of getContexts(module)) {
    const value = evaluateInContext(reference, source, context);
    const isUnknownOutput = code.startsWith("module.") && !isKnown(value);
    const text = formatValue(value);
    if (isUnknownOutput || text === code) continue;

    const resolved = values.get(text);
    if (resolved) {
      resolved.origins.push(value.origin);
    } else {
      values.set(text, { origins: [value.origin], text, value });
    }
  }

  if (values.size > 0) {
    return createHint(source, reference, Array.from(values.values()));
  }
  const target = getStaticTarget(reference);
  return target && resolveReference(target, source, module);
}

/** Returns the collection of an access like `local.names[count.index]`, whose key differs per resource. */
function getStaticTarget(reference: Expression) {
  const isDynamic =
    reference.kind === "splat" ||
    (reference.kind === "access" && reference.key.kind !== "literal");
  return isDynamic && reference.target.kind !== "name"
    ? reference.target
    : undefined;
}

/** Finds the closest module whose directory contains a variable file. */
function findOwner(directory: string, modules: Map<string, Module>) {
  for (const parent of getDirectoryAndParents(directory)) {
    const module = modules.get(parent);
    if (module) return module;
  }
  return;
}

/** Finds the root modules next to a directory like `config/` that only holds variable files. */
function findRootModules(directory: string, modules: Map<string, Module>) {
  for (const parent of getDirectoryAndParents(directory)) {
    const prefix = parent.endsWith(sep) ? parent : parent + sep;
    const rootModules = Array.from(modules.values()).filter(
      (module) =>
        module.callers.length === 0 && module.directory.startsWith(prefix)
    );
    if (rootModules.length > 0) return rootModules;
  }
  return [];
}

function* getDirectoryAndParents(directory: string) {
  let current = directory;
  let previous: string | undefined;
  while (current !== previous) {
    yield current;
    previous = current;
    current = dirname(current);
  }
}

function declaresAny(module: Module, definitions: Definitions) {
  return Array.from(definitions.keys()).some((name) =>
    module.variables.has(name)
  );
}

function createVariableSets(module: Module, files: VariableFile[]) {
  const automatic: Definitions = new Map();
  const optionalFiles: VariableFile[] = [];
  for (const file of files.sort(compareFiles)) {
    const { path } = file.source;
    if (dirname(path) === module.directory && isAutomaticVariableFile(path)) {
      for (const [name, value] of file.definitions) automatic.set(name, value);
    } else {
      optionalFiles.push(file);
    }
  }

  return optionalFiles.length > 0
    ? optionalFiles.map((file) => new Map([...automatic, ...file.definitions]))
    : [automatic];
}

function sortFiles<File extends { source: Source }>(files: Map<string, File>) {
  return Array.from(files.values()).sort(compareFiles);
}

function compareFiles(left: { source: Source }, right: { source: Source }) {
  return compareLoadOrder(left.source.path, right.source.path);
}

function addToGroup<Key, Item>(groups: Map<Key, Item[]>, key: Key, item: Item) {
  const group = groups.get(key);
  if (group) {
    group.push(item);
  } else {
    groups.set(key, [item]);
  }
}

interface ConfigFile {
  config: Config;
  references?: Expression[];
  source: Source;
}

interface Directory {
  configFiles: Map<string, ConfigFile>;
  module?: Module | undefined;
  variableFiles: Map<string, VariableFile>;
}

interface VariableFile {
  definitions: Definitions;
  source: Source;
}
