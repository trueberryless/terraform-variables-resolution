import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, beforeAll, describe, test } from "vitest";

import { writeLargeProject } from "../../../examples/generate-large";
import { Workspace } from "../src/workspace";

const SERVICE = "teams/team-000/service-00000";
const SERVICE_COUNT = 1000;

describe(`${SERVICE_COUNT} services`, () => {
  const root = mkdtempSync(join(tmpdir(), "terraform-bench-"));
  const main = join(root, SERVICE, "modules/app/main.tf");
  const variables = join(root, SERVICE, "variables.tf");
  const workspace = new Workspace();

  beforeAll(async () => {
    writeLargeProject(root, SERVICE_COUNT);
    await workspace.load([root]);
  });

  afterAll(() => rmSync(root, { recursive: true }));

  test("index the workspace", async ({ bench }) => {
    await bench("index", () => new Workspace().load([root])).run({
      iterations: 10,
      time: 0,
      warmupIterations: 2,
    });
  });

  test("get the hints of a file", async ({ bench }) => {
    await bench("hints", () => void workspace.getHints(main)).run();
  });

  test("get the hints after an edit in another file", async ({ bench }) => {
    const text = readFileSync(variables, "utf8");
    await bench("edit", () => {
      workspace.setDocument(variables, text);
      workspace.getHints(main);
    }).run();
  });
});
