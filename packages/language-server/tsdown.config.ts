import { defineConfig } from "tsdown";

export default defineConfig({
  deps: { alwaysBundle: [/./] },
  dts: false,
  entry: ["src/cli.ts"],
  format: "esm",
  minify: true,
  platform: "node",
  target: "node20",
});
