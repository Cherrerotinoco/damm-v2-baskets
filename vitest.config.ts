import { defineConfig } from "vitest/config";
import path from "node:path";

export default defineConfig({
  test: {
    include: ["tests/**/*.test.ts"],
    testTimeout: 120_000,
    env: {
      // The vendored helpers look for the program binary next to themselves;
      // ours lives at the repo root.
      CP_AMM_SO_PATH: path.resolve(import.meta.dirname, "fixtures/cp_amm.so"),
    },
  },
});
