import { defineConfig } from "vitest/config";
import react from "@vitejs/plugin-react";
import path from "node:path";

const soPath = path.resolve(import.meta.dirname, "fixtures/cp_amm.so");

export default defineConfig({
  plugins: [react()],
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname, "src") },
  },
  test: {
    projects: [
      {
        // On-chain behaviour: LiteSVM against the real cp-amm binary.
        extends: true,
        test: {
          name: "chain",
          include: ["tests/chain/**/*.test.ts"],
          environment: "node",
          testTimeout: 120_000,
          env: { CP_AMM_SO_PATH: soPath },
        },
      },
      {
        // Pure logic: no DOM, no network.
        extends: true,
        test: {
          name: "unit",
          include: ["tests/unit/**/*.test.ts"],
          environment: "node",
        },
      },
      {
        // Geometry, overflow and touch targets: needs a real browser.
        extends: true,
        test: {
          name: "browser",
          include: ["tests/browser/**/*.test.ts"],
          environment: "node",
          testTimeout: 120_000,
          hookTimeout: 120_000,
          globalSetup: ["tests/browser/globalSetup.ts"],
        },
      },
      {
        // Rendered output: markup, accessibility, behaviour.
        extends: true,
        test: {
          name: "ui",
          include: ["tests/ui/**/*.test.{ts,tsx}"],
          environment: "jsdom",
          setupFiles: ["tests/ui/setup.ts"],
        },
      },
    ],
  },
});
