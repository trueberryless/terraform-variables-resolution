import { defineConfig, type UserConfig } from "tsdown";

const shared: UserConfig = {
  deps: { alwaysBundle: [/core$/], neverBundle: ["vscode"] },
  dts: false,
  format: "cjs",
  platform: "node",
  target: "node16",
};

export default defineConfig([
  { ...shared, entry: ["src/extension.ts"], minify: true },
  { ...shared, clean: false, entry: ["test/extension.e2e.ts"] },
]);
