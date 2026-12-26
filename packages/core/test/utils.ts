import { mkdirSync, mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";

import { Project } from "../src/project";

const ROOT = resolve("/project");

export type Files = Record<string, string>;

export function createProject(files: Files): Project {
  const project = new Project();
  for (const [path, text] of Object.entries(files)) {
    project.setFile(resolve(ROOT, path), text);
  }
  return project;
}

/** Returns the file with each hint in place, like an editor shows it. */
export function renderHints(files: Files, path: string): string {
  const lines = (files[path] ?? "").split("\n");
  const shifts = new Map<number, number>();
  for (const { label, position } of getHints(files, path)) {
    const line = lines[position.line] ?? "";
    const shift = shifts.get(position.line) ?? 0;
    const character = position.character + shift;
    lines[position.line] =
      `${line.slice(0, character)} ${label}${line.slice(character)}`;
    shifts.set(position.line, shift + label.length + 1);
  }
  return lines.join("\n");
}

export function getHints(files: Files, path: string) {
  return createProject(files)
    .getHints(resolve(ROOT, path))
    .sort(
      (left, right) =>
        left.position.line - right.position.line ||
        left.position.character - right.position.character
    );
}

/** Returns the label for `expression` in a root module that contains `config`. */
export function getLabel(expression: string, config = ""): string | undefined {
  const files = {
    "main.tf": `locals {\n  result = ${expression}\n}\n${config}`,
    "test.tf": 'output "result" {\n  value = local.result\n}\n',
  };
  return getHints(files, "test.tf")[0]?.label;
}

export function writeFiles(files: Files): string {
  const root = realpathSync(mkdtempSync(join(tmpdir(), "terraform-")));
  for (const [path, text] of Object.entries(files)) {
    mkdirSync(dirname(join(root, path)), { recursive: true });
    writeFileSync(join(root, path), text);
  }
  return root;
}
