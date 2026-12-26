import { join } from "node:path";
import { describe, expect, test } from "vitest";

import { Workspace } from "../src/workspace";

const EXAMPLES = join(import.meta.dirname, "../../../examples");

describe("examples", () => {
  test.each([
    "terraform/main.tf",
    "terraform/modules/service/main.tf",
    "terraform/modules/service/outputs.tf",
    "terraform/modules/service/modules/label/main.tf",
    "opentofu/main.tofu",
    "opentofu/modules/greeting/main.tofu",
  ])("have the expected hints in %s", async (path) => {
    const root = join(EXAMPLES, path.split("/")[0] ?? "");
    const workspace = new Workspace();
    await workspace.load([root]);

    const hints = workspace.getHints(join(EXAMPLES, path));
    expect(
      hints.map((hint) => `${hint.position.line + 1} ${hint.label}`)
    ).toMatchSnapshot();
    expect(JSON.stringify(hints)).not.toContain("never-shown-in-a-hint");
  });
});
