import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { setImmediate } from "node:timers/promises";

import { isTerraformFile } from "./files";
import type { Hint } from "./hint";
import { Project } from "./project";

export { isConfigFile, isTerraformFile } from "./files";
export type { Hint, Location, Position } from "./hint";

/** How long indexing may block the event loop at once, in milliseconds. */
const MAX_BLOCKING_TIME = 10;

/** Keeps a project in sync with the files on disk and the unsaved documents of an editor. */
export class Workspace {
  /** Paths that changed since the last `load()` started, which may have read them too early. */
  readonly #changedPaths = new Set<string>();
  readonly #documents = new Map<string, string>();
  #loadId = 0;
  #project = new Project();
  #roots: string[] = [];

  get fileCount(): number {
    return this.#project.fileCount;
  }

  /** Indexes all Terraform files in `roots`. The previous index stays available until this is done. */
  async load(
    roots: string[] = this.#roots,
    options?: LoadOptions
  ): Promise<void> {
    this.#roots = roots;
    const loadId = ++this.#loadId;
    const project = new Project();
    this.#changedPaths.clear();

    let blockedSince = performance.now();
    for (const path of findTerraformFiles(roots)) {
      const text = path === undefined ? undefined : readTextFile(path);
      if (path !== undefined && text !== undefined) project.setFile(path, text);

      if (performance.now() - blockedSince > MAX_BLOCKING_TIME) {
        options?.onProgress?.(project.fileCount);
        await setImmediate();
        if (loadId !== this.#loadId) return;
        blockedSince = performance.now();
      }
    }

    for (const [path, text] of this.#documents) project.setFile(path, text);
    this.#project = project;
    for (const path of this.#changedPaths) this.syncPath(path);
  }

  /** Uses the text of an open document instead of its file. */
  setDocument(path: string, text: string): void {
    this.#documents.set(path, text);
    this.#project.setFile(path, text);
  }

  closeDocument(path: string): void {
    this.#documents.delete(path);
    this.syncPath(path);
  }

  /** Reads a created, changed or deleted path again. Returns whether this can change any hints. */
  syncPath(path: string): boolean {
    this.#changedPaths.add(path);
    if (this.#documents.has(path)) return false;
    if (!isTerraformFile(path)) return this.#syncDirectory(path);

    const text = this.#isIndexed(path) ? readTextFile(path) : undefined;
    if (text === undefined) return this.#project.deletePath(path);
    this.#project.setFile(path, text);
    return true;
  }

  getHints(path: string, start?: number, end?: number): Hint[] {
    return this.#project.getHints(path, start, end);
  }

  /** Editors also report directories that still exist, whose files get their own events. */
  #syncDirectory(path: string) {
    if (existsSync(path) || !this.#project.deletePath(path)) return false;

    for (const [document, text] of this.#documents) {
      if (document.startsWith(path + sep)) {
        this.#project.setFile(document, text);
      }
    }
    return true;
  }

  #isIndexed(path: string) {
    return this.#roots.some((root) => {
      const segments = relative(root, path).split(sep);
      return !segments.slice(0, -1).some(isIgnoredDirectory);
    });
  }
}

/** Yields each file, and `undefined` after each directory so that the caller can pause in large trees. */
function* findTerraformFiles(roots: string[]) {
  const directories = [...roots];
  for (;;) {
    const directory = directories.pop();
    if (directory === undefined) return;

    for (const entry of readDirectory(directory)) {
      const path = join(directory, entry.name);
      if (entry.isDirectory()) {
        if (!isIgnoredDirectory(entry.name)) directories.push(path);
      } else if (isTerraformFile(entry.name)) {
        yield path;
      }
    }
    yield;
  }
}

/** Ignores hidden directories like `.git` and `.terraform`, and the `..` of paths outside of a root. */
function isIgnoredDirectory(name: string) {
  return name.startsWith(".") || name === "node_modules";
}

function readDirectory(path: string) {
  try {
    return readdirSync(path, { withFileTypes: true });
  } catch (error) {
    if (isFileSystemError(error)) return [];
    throw error;
  }
}

function readTextFile(path: string) {
  try {
    return readFileSync(path, "utf8");
  } catch (error) {
    if (isFileSystemError(error)) return;
    throw error;
  }
}

function isFileSystemError(error: unknown) {
  return error instanceof Error && "code" in error;
}

interface LoadOptions {
  /** Called now and then with the number of files that are indexed so far. */
  onProgress?: (fileCount: number) => void;
}
