import { describe, expect, it } from "vitest";
import { allocate, type AllocationLeg } from "@/lib/allocate";

const DECIMALS = 8; // WBTC

function legs(...weights: number[]): AllocationLeg[] {
  return weights.map((weightBps, i) => ({
    poolAddress: `pool-${i}`,
    symbol: `T${i}`,
    weightBps,
  }));
}

describe("allocate", () => {
  it("splits the deposit by weight", () => {
    const plan = allocate(1_000_000n, legs(5_000, 5_000), DECIMALS);
    expect(plan.legs.map((l) => l.quoteAmount)).toEqual([500_000n, 500_000n]);
  });

  it("never allocates more than was deposited", () => {
    // The sum of the parts is the invariant that matters: over-allocating
    // means a transaction that fails after earlier ones have already run.
    for (const weights of [
      [3_333, 3_333, 3_334],
      [1, 9_999],
      [2_500, 2_500, 2_500, 2_500],
      [10_000],
    ]) {
      const deposit = 1_000_000_007n;
      const plan = allocate(deposit, legs(...weights), DECIMALS);
      const total = plan.legs.reduce((sum, l) => sum + l.quoteAmount, 0n);
      expect(total).toBeLessThanOrEqual(deposit);
    }
  });

  it("gives the rounding dust to the largest leg, not the first", () => {
    // Dust on a 1% leg is proportionally large; on the biggest leg it is noise.
    const plan = allocate(1_000_000_007n, legs(100, 9_900), DECIMALS);
    const total = plan.legs.reduce((sum, l) => sum + l.quoteAmount, 0n);
    expect(total).toBe(1_000_000_007n);
    expect(plan.legs[1]!.quoteAmount).toBeGreaterThan(plan.legs[0]!.quoteAmount);
  });

  it("earmarks half of each leg for the swap into the paired token", () => {
    // In-range liquidity needs both sides, so half the quote has to become
    // the other token before anything can be deposited.
    const plan = allocate(1_000_000n, legs(10_000), DECIMALS);
    expect(plan.legs[0]!.swapAmount).toBe(500_000n);
    expect(plan.legs[0]!.keepAmount).toBe(500_000n);
    expect(plan.legs[0]!.swapAmount + plan.legs[0]!.keepAmount).toBe(
      plan.legs[0]!.quoteAmount,
    );
  });

  it("rounds the swap down so the kept side is never short", () => {
    const plan = allocate(7n, legs(10_000), DECIMALS);
    expect(plan.legs[0]!.swapAmount).toBe(3n);
    expect(plan.legs[0]!.keepAmount).toBe(4n);
  });

  it("refuses a deposit too small to split", () => {
    // Below one base unit per leg there is nothing to allocate, and a
    // zero-amount instruction fails on chain with AmountIsZero.
    const plan = allocate(1n, legs(5_000, 5_000), DECIMALS);
    expect(plan.problems).toContainEqual(
      expect.objectContaining({ kind: "dust" }),
    );
  });

  it("refuses weights that do not total 100%", () => {
    const plan = allocate(1_000_000n, legs(5_000, 4_000), DECIMALS);
    expect(plan.problems).toContainEqual(
      expect.objectContaining({ kind: "weights" }),
    );
  });

  it("refuses a basket with no legs", () => {
    expect(allocate(1_000_000n, [], DECIMALS).problems).toContainEqual(
      expect.objectContaining({ kind: "empty" }),
    );
  });

  it("refuses a deposit of nothing", () => {
    expect(allocate(0n, legs(10_000), DECIMALS).problems).toContainEqual(
      expect.objectContaining({ kind: "empty" }),
    );
  });

  it("is executable only when nothing is wrong with it", () => {
    expect(allocate(1_000_000n, legs(10_000), DECIMALS).executable).toBe(true);
    expect(allocate(1_000_000n, legs(9_000), DECIMALS).executable).toBe(false);
  });

  it("explains each problem in words, not codes", () => {
    const plan = allocate(1n, legs(5_000, 4_000), DECIMALS);
    expect(plan.problems.length).toBeGreaterThan(0);
    for (const problem of plan.problems) {
      expect(problem.message.length).toBeGreaterThan(20);
    }
  });

  it("counts the transactions the plan implies", () => {
    // One swap and one deposit per leg, so the user knows how many times
    // they will be asked to sign before they start.
    const plan = allocate(1_000_000n, legs(5_000, 5_000), DECIMALS);
    expect(plan.transactionCount).toBe(4);
  });
});
