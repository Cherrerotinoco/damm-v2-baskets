import axe from "axe-core";
import { expect } from "vitest";

export type AxeOptions = {
  /** Rule ids to skip, each with a reason. Never skip one without saying why. */
  skip?: Record<string, string>;
};

/**
 * Runs axe-core over a container and fails with a readable report.
 *
 * jsdom has no layout engine, so rules that need real geometry
 * (colour-contrast, target-size) cannot run here. Those are covered by the
 * Playwright checks in `scripts/audit.mjs`, which run against a real browser.
 */
export async function expectNoAxeViolations(
  container: HTMLElement,
  options: AxeOptions = {},
): Promise<void> {
  const results = await axe.run(container, {
    rules: Object.fromEntries(
      Object.keys(options.skip ?? {}).map((id) => [id, { enabled: false }]),
    ),
  });

  if (results.violations.length === 0) return;

  const report = results.violations
    .map((violation) => {
      const nodes = violation.nodes
        .map((node) => `      ${node.target.join(" ")}\n        ${node.failureSummary}`)
        .join("\n");
      return `  [${violation.impact}] ${violation.id}: ${violation.help}\n${nodes}`;
    })
    .join("\n\n");

  expect.fail(`axe found ${results.violations.length} violation(s):\n\n${report}`);
}
