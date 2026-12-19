import { describe, expect, it } from "vitest";
import { basketFromPositions, inferQuote } from "@/lib/basketFromPositions";
import type { EnrichedPosition } from "@/lib/walletPositions";

const SOL = { address: "So11111111111111111111111111111111111111112", symbol: "SOL", decimals: 9 };
const WBTC = { address: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", symbol: "WBTC", decimals: 8 };
const URMOM = { address: "43VfLarnC5dTSt6ubyeZCmS8YGKYLP4RxyBzd26y4zn2", symbol: "URMOM", decimals: 6 };
const EAR = { address: "EARxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", symbol: "EAR", decimals: 6 };

function position(
  pool: string,
  tokenX: typeof SOL,
  tokenY: typeof SOL,
  overrides: Partial<EnrichedPosition> = {},
): EnrichedPosition {
  return {
    address: `pos-${pool}`,
    pool,
    nftMint: "",
    unlockedLiquidity: 1n,
    poolName: `${tokenX.symbol}-${tokenY.symbol}`,
    tokenX,
    tokenY,
    valueUsd: 100,
    unclaimedFeesUsd: 0,
    depositedUsd: 100,
    claimedFeesUsd: 0,
    pnlUsd: 0,
    pnlPct: 0,
    createdAt: 0,
    withdrawablePct: 100,
    permanentlyLocked: false,
    coverage: "complete",
    ...overrides,
  };
}

describe("inferQuote", () => {
  it("finds the asset every position has in common", () => {
    const quote = inferQuote([
      position("p1", URMOM, SOL),
      position("p2", EAR, SOL),
    ]);
    expect(quote?.symbol).toBe("SOL");
  });

  it("finds it whichever side it sits on", () => {
    const quote = inferQuote([
      position("p1", SOL, URMOM),
      position("p2", EAR, SOL),
    ]);
    expect(quote?.symbol).toBe("SOL");
  });

  it("returns null when the positions share nothing", () => {
    // Two positions with no common asset cannot form one denominated basket.
    expect(inferQuote([position("p1", URMOM, SOL), position("p2", EAR, WBTC)])).toBeNull();
  });

  it("uses a single position's own pair, preferring the known quote asset", () => {
    // URMOM-SOL alone: SOL is the sensible denomination, not the memecoin.
    expect(inferQuote([position("p1", URMOM, SOL)])?.symbol).toBe("SOL");
  });

  it("returns null for no positions at all", () => {
    expect(inferQuote([])).toBeNull();
  });

  it("picks the known quote asset when both sides are shared", () => {
    // A WBTC-SOL position: both are plausible, so prefer the one the app
    // already denominates baskets in, in its configured order.
    expect(inferQuote([position("p1", WBTC, SOL)])?.symbol).toBe("WBTC");
  });
});

describe("basketFromPositions", () => {
  const positions = [position("p1", URMOM, SOL), position("p2", EAR, SOL)];

  it("builds one leg per position, against the paired token", () => {
    const basket = basketFromPositions(positions, "My basket");
    expect(basket).not.toBeNull();
    expect(basket!.legs.map((l) => l.symbol)).toEqual(["URMOM", "EAR"]);
    expect(basket!.legs.map((l) => l.poolAddress)).toEqual(["p1", "p2"]);
  });

  it("denominates the basket in the shared asset", () => {
    const basket = basketFromPositions(positions, "My basket");
    expect(basket!.quoteSymbol).toBe("SOL");
    expect(basket!.quoteMint).toBe(SOL.address);
  });

  it("weights the legs by what each position is actually worth", () => {
    // Equal weights would misdescribe a basket the user already holds.
    const basket = basketFromPositions(
      [
        position("p1", URMOM, SOL, { valueUsd: 75 }),
        position("p2", EAR, SOL, { valueUsd: 25 }),
      ],
      "My basket",
    );
    expect(basket!.legs.map((l) => l.weightBps)).toEqual([7500, 2500]);
  });

  it("always totals exactly 100%", () => {
    const basket = basketFromPositions(
      [
        position("p1", URMOM, SOL, { valueUsd: 1 }),
        position("p2", EAR, SOL, { valueUsd: 1 }),
        position("p3", URMOM, SOL, { valueUsd: 1 }),
      ],
      "Thirds",
    );
    expect(basket!.legs.reduce((s, l) => s + l.weightBps, 0)).toBe(10_000);
  });

  it("falls back to equal weights when nothing has value yet", () => {
    const basket = basketFromPositions(
      [
        position("p1", URMOM, SOL, { valueUsd: 0 }),
        position("p2", EAR, SOL, { valueUsd: 0 }),
      ],
      "Empty",
    );
    expect(basket!.legs.map((l) => l.weightBps)).toEqual([5000, 5000]);
  });

  it("refuses to build from positions that share no asset", () => {
    expect(
      basketFromPositions([position("p1", URMOM, SOL), position("p2", EAR, WBTC)], "Mixed"),
    ).toBeNull();
  });

  it("refuses to build from nothing", () => {
    expect(basketFromPositions([], "Empty")).toBeNull();
  });

  it("gives the basket an id and a creation time", () => {
    const basket = basketFromPositions(positions, "My basket");
    expect(basket!.id).toMatch(/\S/);
    expect(basket!.createdAt).toBeGreaterThan(0);
    expect(basket!.name).toBe("My basket");
  });
});
