import type { ApiPool, ApiToken } from "./meteora";

/** A token the user can add to a basket, plus the pool it would be deployed through. */
export type Candidate = {
  token: ApiToken;
  /** Best pool (by TVL) pairing this token against the basket's quote asset. */
  pool: ApiPool;
  /** Every pool for this pair, best first. */
  alternatives: ApiPool[];
  tvl: number;
  volume24h: number;
  feeTvlRatio24h: number;
  /** Reasons to be careful. Shown in the UI, never hidden. */
  flags: string[];
};

function firstNumber(
  bag: Record<string, number> | null,
  keys: string[],
): number {
  if (!bag) return 0;
  for (const key of keys) {
    const value = bag[key];
    if (typeof value === "number") return value;
  }
  return 0;
}

const VOLUME_24H_KEYS = ["hour_24", "h24", "24h", "day_1"];
const FEE_RATIO_24H_KEYS = ["hour_24", "h24", "24h", "day_1"];

/**
 * Turns the pools that pair against a quote asset into the token universe the
 * basket builder offers.
 */
export function buildCandidates(
  pools: ApiPool[],
  quoteMint: string,
): Candidate[] {
  const byToken = new Map<string, ApiPool[]>();

  for (const pool of pools) {
    if (pool.is_blacklisted) continue;
    const isXQuote = pool.token_x.address === quoteMint;
    const isYQuote = pool.token_y.address === quoteMint;
    if (!isXQuote && !isYQuote) continue;

    const other = isXQuote ? pool.token_y : pool.token_x;
    if (other.address === quoteMint) continue; // same-asset pool

    const list = byToken.get(other.address) ?? [];
    list.push(pool);
    byToken.set(other.address, list);
  }

  const candidates: Candidate[] = [];

  for (const [address, poolList] of byToken) {
    poolList.sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0));
    const best = poolList[0];
    if (!best) continue;

    const token =
      best.token_x.address === address ? best.token_x : best.token_y;

    const tvl = best.tvl ?? 0;
    const volume24h = firstNumber(best.volume, VOLUME_24H_KEYS);
    const feeTvlRatio24h = firstNumber(best.fee_tvl_ratio, FEE_RATIO_24H_KEYS);

    const flags: string[] = [];
    if (!token.is_verified) flags.push("unverified token");
    if (!token.freeze_authority_disabled) flags.push("freeze authority active");
    if (tvl < 10_000) flags.push("thin pool (<$10k)");
    if (volume24h === 0) flags.push("no 24h volume");
    if ((token.holders ?? 0) < 500) flags.push("few holders");

    candidates.push({
      token,
      pool: best,
      alternatives: poolList,
      tvl,
      volume24h,
      feeTvlRatio24h,
      flags,
    });
  }

  return candidates.sort((a, b) => b.tvl - a.tvl);
}

export type BasketLeg = {
  tokenAddress: string;
  symbol: string;
  poolAddress: string;
  weightBps: number;
};

export type Basket = {
  id: string;
  name: string;
  quoteMint: string;
  quoteSymbol: string;
  legs: BasketLeg[];
  createdAt: number;
};

/** Spreads 10000 bps over n legs, giving the remainder to the first. */
export function equalWeights(n: number): number[] {
  if (n === 0) return [];
  const base = Math.floor(10_000 / n);
  const weights = Array.from({ length: n }, () => base);
  weights[0] = base + (10_000 - base * n);
  return weights;
}

export type ExposureRow = {
  leg: BasketLeg;
  candidate: Candidate | undefined;
  /** Quote-asset units this leg would receive. */
  quoteAllocated: number;
  /**
   * Share of the pool's TVL this allocation represents, in basis points.
   * This is the number that decides whether a basket is deployable at all.
   */
  poolShareBps: number;
};

export type Exposure = {
  rows: ExposureRow[];
  totalWeightBps: number;
  /** Half of every allocation ends up in the volatile token when in range. */
  quoteKeptApprox: number;
  volatileApprox: number;
  warnings: string[];
};

/**
 * What the user is actually exposed to, given a deposit size.
 *
 * `depositQuoteUsd` is in the quote asset's USD value so pool share is
 * comparable with the API's TVL figures.
 */
export function computeExposure(
  basket: Basket,
  candidates: Map<string, Candidate>,
  depositQuoteUsd: number,
): Exposure {
  const rows: ExposureRow[] = [];
  const warnings: string[] = [];
  let totalWeightBps = 0;

  for (const leg of basket.legs) {
    totalWeightBps += leg.weightBps;
    const candidate = candidates.get(leg.tokenAddress);
    const quoteAllocated = (depositQuoteUsd * leg.weightBps) / 10_000;
    const tvl = candidate?.tvl ?? 0;
    const poolShareBps =
      tvl > 0 ? Math.round((quoteAllocated / tvl) * 10_000) : 10_000;

    if (poolShareBps >= 2_000) {
      warnings.push(
        `${leg.symbol}: this allocation is ${(poolShareBps / 100).toFixed(1)}% of the pool. ` +
          `At that size you are the market: entering moves the price and exiting pays for it.`,
      );
    }
    if (candidate && candidate.volume24h === 0) {
      warnings.push(
        `${leg.symbol}: no trading volume in 24h, so this leg earns no fees right now.`,
      );
    }

    rows.push({ leg, candidate, quoteAllocated, poolShareBps });
  }

  if (totalWeightBps !== 10_000 && basket.legs.length > 0) {
    warnings.push(
      `Weights add up to ${(totalWeightBps / 100).toFixed(2)}%, not 100%.`,
    );
  }

  // In-range DAMM v2 liquidity holds both sides, so roughly half of each
  // allocation is converted into the volatile token on entry.
  return {
    rows,
    totalWeightBps,
    quoteKeptApprox: depositQuoteUsd / 2,
    volatileApprox: depositQuoteUsd / 2,
    warnings,
  };
}
