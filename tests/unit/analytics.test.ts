import { describe, expect, it } from "vitest";
import { analyseBasket, driftOf } from "@/lib/analytics";
import type { EnrichedPosition } from "@/lib/walletPositions";
import type { ReconciledBasket } from "@/lib/positions";

const SOL = { address: "SoL", symbol: "SOL", decimals: 9 };

function position(
  pool: string,
  over: Partial<EnrichedPosition> = {},
): EnrichedPosition {
  return {
    address: `pos-${pool}`,
    pool,
    nftMint: "",
    unlockedLiquidity: 1n,
    poolName: `${pool}-SOL`,
    tokenX: { address: pool, symbol: pool.toUpperCase(), decimals: 6 },
    tokenY: SOL,
    valueUsd: 100,
    unclaimedFeesUsd: 0,
    depositedUsd: 100,
    claimedFeesUsd: 0,
    pnlUsd: 0,
    pnlPct: 0,
    createdAt: 1_700_000_000,
    withdrawablePct: 100,
    permanentlyLocked: false,
    coverage: "complete",
    ...over,
  };
}

function basket(
  positions: EnrichedPosition[],
  targets: Record<string, number>,
): ReconciledBasket {
  return {
    id: "b1",
    name: "Test",
    quoteMint: SOL.address,
    quoteSymbol: "SOL",
    createdAt: 0,
    legs: Object.entries(targets).map(([poolAddress, weightBps]) => ({
      tokenAddress: `token-${poolAddress}`,
      symbol: poolAddress.toUpperCase(),
      poolAddress,
      weightBps,
    })),
    positions,
    missingLegs: [],
  };
}

describe("driftOf", () => {
  it("is zero when a leg sits exactly on its target", () => {
    expect(driftOf(5_000, 5_000)).toBe(0);
  });

  it("is positive when a leg has grown past its target", () => {
    expect(driftOf(6_000, 5_000)).toBe(1_000);
  });

  it("is negative when a leg has fallen behind", () => {
    expect(driftOf(4_000, 5_000)).toBe(-1_000);
  });
});

describe("analyseBasket", () => {
  it("adds up what went in and what is there now", () => {
    const result = analyseBasket(
      basket(
        [
          position("a", { depositedUsd: 100, valueUsd: 120 }),
          position("b", { depositedUsd: 100, valueUsd: 60 }),
        ],
        { a: 5_000, b: 5_000 },
      ),
    );
    expect(result.depositedUsd).toBe(200);
    expect(result.valueUsd).toBe(180);
  });

  it("separates fees already taken from fees still owed", () => {
    const result = analyseBasket(
      basket(
        [position("a", { claimedFeesUsd: 3, unclaimedFeesUsd: 1.5 })],
        { a: 10_000 },
      ),
    );
    expect(result.feesClaimedUsd).toBe(3);
    expect(result.feesUnclaimedUsd).toBe(1.5);
    expect(result.feesTotalUsd).toBe(4.5);
  });

  it("reports the net result against what was put in", () => {
    const result = analyseBasket(
      basket([position("a", { depositedUsd: 100, valueUsd: 80 })], { a: 10_000 }),
    );
    expect(result.netUsd).toBe(-20);
    expect(result.netPct).toBeCloseTo(-20, 5);
  });

  it("does not divide by zero when nothing was deposited", () => {
    const result = analyseBasket(
      basket([position("a", { depositedUsd: 0, valueUsd: 0 })], { a: 10_000 }),
    );
    expect(result.netPct).toBe(0);
  });

  it("compares each leg's actual share against its target", () => {
    const result = analyseBasket(
      basket(
        [
          position("a", { valueUsd: 150 }),
          position("b", { valueUsd: 50 }),
        ],
        { a: 5_000, b: 5_000 },
      ),
    );
    const a = result.legs.find((l) => l.poolAddress === "a")!;
    expect(a.actualBps).toBe(7_500);
    expect(a.targetBps).toBe(5_000);
    expect(a.driftBps).toBe(2_500);
  });

  it("names the leg that has drifted furthest, in either direction", () => {
    // a: 150/300 = 50.00% against a 34% target, +1600 bps.
    // b:  50/300 = 16.67% against a 33% target, -1633 bps.
    // The furthest is b, and it drifted downwards: a drift view that only
    // looked at overweight legs would point at the wrong one.
    const result = analyseBasket(
      basket(
        [
          position("a", { valueUsd: 150 }),
          position("b", { valueUsd: 50 }),
          position("c", { valueUsd: 100 }),
        ],
        { a: 3_400, b: 3_300, c: 3_300 },
      ),
    );
    expect(result.largestDrift?.poolAddress).toBe("b");
    expect(result.largestDrift?.driftBps).toBeLessThan(0);
  });

  it("reports no drift for a basket holding nothing", () => {
    const result = analyseBasket(
      basket([position("a", { valueUsd: 0 })], { a: 10_000 }),
    );
    expect(result.legs[0]!.actualBps).toBe(0);
    expect(result.largestDrift).toBeNull();
  });

  it("marks the figures unreliable when a cost basis is incomplete", () => {
    // The indexer says so itself. A performance number built on a partial
    // cost basis is worse than no number, because it looks precise.
    const result = analyseBasket(
      basket(
        [position("a"), position("b", { coverage: "partial" })],
        { a: 5_000, b: 5_000 },
      ),
    );
    expect(result.reliable).toBe(false);
    expect(result.unreliableReason).toMatch(/cost basis/i);
  });

  it("is reliable when every position is fully accounted for", () => {
    const result = analyseBasket(
      basket([position("a"), position("b")], { a: 5_000, b: 5_000 }),
    );
    expect(result.reliable).toBe(true);
    expect(result.unreliableReason).toBeNull();
  });

  it("counts capital that cannot be moved", () => {
    // Locked value still shows in the total, but it cannot be rebalanced, so
    // a drift figure that ignores it would suggest an impossible correction.
    const result = analyseBasket(
      basket(
        [
          position("a", { valueUsd: 100 }),
          position("b", { valueUsd: 100, permanentlyLocked: true }),
        ],
        { a: 5_000, b: 5_000 },
      ),
    );
    expect(result.lockedValueUsd).toBe(100);
    expect(result.lockedPct).toBe(50);
  });

  it("reports the age of the oldest position", () => {
    const now = 1_700_000_000_000;
    const result = analyseBasket(
      basket(
        [
          position("a", { createdAt: 1_699_000_000 }),
          position("b", { createdAt: 1_699_500_000 }),
        ],
        { a: 5_000, b: 5_000 },
      ),
      now,
    );
    expect(result.ageDays).toBeGreaterThan(0);
  });

  it("states fees earned without projecting a rate from them", () => {
    const result = analyseBasket(
      basket([position("a", { depositedUsd: 100, claimedFeesUsd: 5 })], {
        a: 10_000,
      }),
    );
    // Fees against what was deposited, to date. Not annualised: this product
    // does not project returns.
    expect(result.feesOverDepositPct).toBeCloseTo(5, 5);
    expect(result).not.toHaveProperty("apr");
    expect(result).not.toHaveProperty("apy");
  });
});
