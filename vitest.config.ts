import { defineConfig } from "vitest/config";

export default defineConfig({
  test: {
    benchmark: { include: ["packages/*/bench/**/*.bench.ts"] },
    coverage: { include: ["packages/{core,language-server}/src/**"] },
    include: ["packages/*/test/**/*.test.ts"],
  },
});
