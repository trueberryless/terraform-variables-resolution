import { defineConfig } from "@vscode/test-cli";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";

export default defineConfig({
  files: "dist/**/*.e2e.cjs",
  launchArgs: [
    "--disable-extensions",
    // The default directory exceeds the maximum socket path length in nested checkouts.
    `--user-data-dir=${mkdtempSync(join(tmpdir(), "vscode-"))}`,
  ],
  mocha: { ui: "tdd" },
  workspaceFolder: "test/fixture",
});
