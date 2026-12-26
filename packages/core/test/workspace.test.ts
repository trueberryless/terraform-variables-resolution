import { rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, test } from "vitest";

import { Workspace } from "../src/workspace";
import { writeFiles } from "./utils";

describe("Workspace", () => {
  let root: string;
  let workspace: Workspace;

  beforeEach(async () => {
    root = writeFiles({
      ".terraform/modules/x/main.tf": "locals { a = 1 }",
      "deeply/nested/module/main.tf":
        'variable "x" {}\noutput "o" { value = var.x }',
      "main.tf":
        'module "m" {\n  source = "./deeply/nested/module"\n  x = 1\n}',
    });
    workspace = new Workspace();
    await workspace.load([root]);
  });

  afterEach(() => rmSync(root, { recursive: true }));

  test("indexes nested directories and skips hidden ones", () => {
    expect(workspace.fileCount).toBe(2);
    expect(getLabel()).toBe("→ 1");
  });

  test("prefers unsaved text until the document is closed", async () => {
    const main = join(root, "main.tf");
    workspace.setDocument(main, moduleCall(2));
    expect(getLabel()).toBe("→ 2");

    writeFileSync(main, moduleCall(3));
    expect(workspace.syncPath(main)).toBe(false);
    await workspace.load();
    expect(getLabel()).toBe("→ 2");

    workspace.closeDocument(main);
    expect(getLabel()).toBe("→ 3");
  });

  test("follows changed, created and deleted files", () => {
    const main = join(root, "main.tf");
    writeFileSync(main, moduleCall(4));
    expect(workspace.syncPath(main)).toBe(true);
    expect(getLabel()).toBe("→ 4");

    rmSync(main);
    workspace.syncPath(main);
    expect(getLabel()).toBeUndefined();
  });

  test("forgets every file of a deleted directory", () => {
    rmSync(join(root, "deeply"), { recursive: true });
    expect(workspace.syncPath(join(root, "deeply"))).toBe(true);
    expect(workspace.fileCount).toBe(1);
  });

  test("keeps the files of a directory that still exists", () => {
    expect(workspace.syncPath(join(root, "deeply"))).toBe(false);
    expect(workspace.fileCount).toBe(2);
  });

  test("keeps open documents of a deleted directory", () => {
    const path = join(root, "deeply/nested/module/main.tf");
    workspace.setDocument(path, "locals { a = 1 }");
    rmSync(join(root, "deeply"), { recursive: true });
    workspace.syncPath(join(root, "deeply"));
    expect(workspace.fileCount).toBe(2);
  });

  test("ignores changes in hidden directories", () => {
    workspace.syncPath(join(root, ".terraform/modules/x/main.tf"));
    expect(workspace.fileCount).toBe(2);
  });

  test("keeps changes that happen while it loads", async () => {
    const main = join(root, "main.tf");
    const loading = workspace.load();
    writeFileSync(main, moduleCall(5));
    workspace.syncPath(main);
    await loading;
    expect(getLabel()).toBe("→ 5");
  });

  test("handles a root that doesn't exist", async () => {
    await workspace.load([join(root, "missing")]);
    expect(workspace.fileCount).toBe(0);
  });

  function getLabel() {
    const path = join(root, "deeply/nested/module/main.tf");
    return workspace.getHints(path)[0]?.label;
  }
});

function moduleCall(value: number) {
  return `module "m" {\n  source = "./deeply/nested/module"\n  x = ${value}\n}`;
}
