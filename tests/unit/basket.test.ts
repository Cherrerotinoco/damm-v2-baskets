import { describe, expect, it } from "vitest";
import {
  buildCandidates,
  computeExposure,
  equalWeights,
  type Basket,
  type Candidate,
} from "@/lib/basket";
import type { ApiPool, ApiToken } from "@/lib/meteora";

const QUOTE = "QuoteMint1111111111111111111111111111111111";

function token(address: string, overrides: Partial<ApiToken> = {}): ApiToken {
  return {
    address,
    name: address,
    symbol: address.slice(0, 4).toUpperCase(),
    decimals: 6,
    is_verified: true,
    holders: 10_000,
    freeze_authority_disabled: true,
    total_supply: 1_000_000,
    price: 1,
    market_cap: 1_000_000,
    ...overrides,
  };
}

function pool(
  address: string,
  x: ApiToken,
  y: ApiToken,
  overrides: Partial<ApiPool> = {},
): ApiPool {
  return {
    address,
    name: `${x.symbol}-${y.symbol}`,
    token_x: x,
    token_y: y,
    token_x_amount: 1,
    token_y_amount: 1,
    tvl: 100_000,
    current_price: 1,
    created_at: 0,
    is_blacklisted: false,
    tags: null,
    has_farm: false,
    volume: { hour_24: 50_000 },
    fees: null,
    fee_tvl_ratio: { hour_24: 0.01 },
    vault_x: "vx",
    vault_y: "vy",
    pool_config: null,
    permanent_lock_liquidity: 0,
    ...overrides,
  };
}

describe("equalWeights", () => {
  it("returns nothing for an empty basket", () => {
    expect(equalWeights(0)).toEqual([]);
  });

  it("always sums to exactly 10000 bps", () => {
    for (let n = 1; n <= 17; n++) {
      const weights = equalWeights(n);
      expect(weights).toHaveLength(n);
      expect(weights.reduce((a, b) => a + b, 0)).toBe(10_000);
    }
  });

  it("gives the rounding remainder to the first leg", () => {
    // 3 legs: 3333 each leaves 1 bps over.
    expect(equalWeights(3)).toEqual([3334, 3333, 3333]);
  });
});

describe("buildCandidates", () => {
  const quote = token(QUOTE, { symbol: "QUOTE" });

  it("finds the paired token whichever side the quote asset sits on", () => {
    const a = token("AAA");
    const b = token("BBB");
    const candidates = buildCandidates(
      [pool("p1", quote, a), pool("p2", b, quote)],
      QUOTE,
    );
    expect(candidates.map((c) => c.token.address).sort()).toEqual(["AAA", "BBB"]);
  });

  it("keeps the deepest pool and counts the rest as alternatives", () => {
    const a = token("AAA");
    const candidates = buildCandidates(
      [
        pool("shallow", quote, a, { tvl: 1_000 }),
        pool("deep", quote, a, { tvl: 900_000 }),
      ],
      QUOTE,
    );
    expect(candidates).toHaveLength(1);
    expect(candidates[0]!.pool.address).toBe("deep");
    expect(candidates[0]!.alternatives).toHaveLength(2);
  });

  it("drops blacklisted pools and pools without the quote asset", () => {
    const a = token("AAA");
    const c = token("CCC");
    const d = token("DDD");
    const candidates = buildCandidates(
      [
        pool("bad", quote, a, { is_blacklisted: true }),
        pool("unrelated", c, d),
      ],
      QUOTE,
    );
    expect(candidates).toHaveLength(0);
  });

  it("flags every risk signal it can see", () => {
    const risky = token("RSK", {
      is_verified: false,
      freeze_authority_disabled: false,
      holders: 12,
    });
    const [candidate] = buildCandidates(
      [pool("p", quote, risky, { tvl: 500, volume: { hour_24: 0 } })],
      QUOTE,
    );
    expect(candidate!.flags).toEqual(
      expect.arrayContaining([
        "unverified token",
        "freeze authority active",
        "thin pool (<$10k)",
        "no 24h volume",
        "few holders",
      ]),
    );
  });

  it("sorts by depth, deepest first", () => {
    const candidates = buildCandidates(
      [
        pool("p1", quote, token("AAA"), { tvl: 10 }),
        pool("p2", quote, token("BBB"), { tvl: 10_000 }),
        pool("p3", quote, token("CCC"), { tvl: 1_000 }),
      ],
      QUOTE,
    );
    expect(candidates.map((c) => c.tvl)).toEqual([10_000, 1_000, 10]);
  });
});

describe("computeExposure", () => {
  const quote = token(QUOTE, { symbol: "QUOTE" });

  function basketWith(legs: Basket["legs"]): Basket {
    return {
      id: "b1",
      name: "test",
      quoteMint: QUOTE,
      quoteSymbol: "QUOTE",
      legs,
      createdAt: 0,
    };
  }

  function candidateMap(tvl: number, volume24h = 50_000): Map<string, Candidate> {
    const [candidate] = buildCandidates(
      [pool("p", quote, token("AAA"), { tvl, volume: { hour_24: volume24h } })],
      QUOTE,
    );
    return new Map([["AAA", candidate!]]);
  }

  it("splits the deposit by weight", () => {
    const exposure = computeExposure(
      basketWith([
        { tokenAddress: "AAA", symbol: "AAA", poolAddress: "p", weightBps: 2_500 },
      ]),
      candidateMap(100_000),
      10_000,
    );
    expect(exposure.rows[0]!.quoteAllocated).toBe(2_500);
  });

  it("warns when the allocation is a fifth of the pool or more", () => {
    const exposure = computeExposure(
      basketWith([
        { tokenAddress: "AAA", symbol: "AAA", poolAddress: "p", weightBps: 10_000 },
      ]),
      candidateMap(10_000),
      2_000,
    );
    expect(exposure.rows[0]!.poolShareBps).toBe(2_000);
    expect(exposure.warnings.join(" ")).toContain("you are the market");
  });

  it("does not warn at a small share of a deep pool", () => {
    const exposure = computeExposure(
      basketWith([
        { tokenAddress: "AAA", symbol: "AAA", poolAddress: "p", weightBps: 10_000 },
      ]),
      candidateMap(1_000_000),
      1_000,
    );
    expect(exposure.warnings).toEqual([]);
  });

  it("warns when a leg earns no fees", () => {
    const exposure = computeExposure(
      basketWith([
        { tokenAddress: "AAA", symbol: "AAA", poolAddress: "p", weightBps: 10_000 },
      ]),
      candidateMap(1_000_000, 0),
      1_000,
    );
    expect(exposure.warnings.join(" ")).toContain("no trading volume");
  });

  it("treats a missing candidate as the whole pool, not as zero risk", () => {
    const exposure = computeExposure(
      basketWith([
        { tokenAddress: "GONE", symbol: "GONE", poolAddress: "p", weightBps: 10_000 },
      ]),
      new Map(),
      1_000,
    );
    expect(exposure.rows[0]!.poolShareBps).toBe(10_000);
  });

  it("warns when the weights do not add up", () => {
    const exposure = computeExposure(
      basketWith([
        { tokenAddress: "AAA", symbol: "AAA", poolAddress: "p", weightBps: 9_000 },
      ]),
      candidateMap(1_000_000),
      1_000,
    );
    expect(exposure.warnings.join(" ")).toContain("not 100%");
  });
});
