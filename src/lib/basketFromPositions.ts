import type { StoredBasket } from "./positions";
import type { ApiPositionToken, EnrichedPosition } from "./walletPositions";
import { QUOTE_ASSETS } from "./quoteAssets";

/**
 * Turning positions the wallet already holds into a basket.
 *
 * This is the path for someone who was already providing liquidity before
 * using this tool: the positions exist, and all that is missing is the
 * grouping.
 */

/**
 * The asset every selected position has in common, which the basket will be
 * denominated in.
 *
 * Returns null when they share nothing — two positions with no common asset
 * cannot form one denominated basket, and guessing would misdescribe it.
 * When more than one asset is shared, the one this app already denominates
 * baskets in wins, in its configured order.
 */
export function inferQuote(
  positions: EnrichedPosition[],
): ApiPositionToken | null {
  if (positions.length === 0) return null;

  const first = positions[0]!;
  const candidates = [first.tokenX, first.tokenY].filter((token) =>
    positions.every(
      (p) => p.tokenX.address === token.address || p.tokenY.address === token.address,
    ),
  );
  if (candidates.length === 0) return null;

  for (const known of QUOTE_ASSETS) {
    const match = candidates.find((c) => c.address === known.mint);
    if (match) return match;
  }
  return candidates[0]!;
}

/**
 * Weights legs by what each position is currently worth, in basis points
 * totalling exactly 10000. Equal weights would misdescribe a basket the user
 * already holds; if nothing has value yet, equal is the only honest answer.
 */
function weightsByValue(values: number[]): number[] {
  const total = values.reduce((sum, v) => sum + v, 0);
  const base =
    total > 0
      ? values.map((v) => Math.floor((v / total) * 10_000))
      : values.map(() => Math.floor(10_000 / values.length));

  const remainder = 10_000 - base.reduce((sum, w) => sum + w, 0);
  if (base.length > 0) base[0] = base[0]! + remainder;
  return base;
}

/**
 * Builds a basket describing a set of held positions.
 *
 * Returns null when the positions share no asset, or when there are none.
 */
export function basketFromPositions(
  positions: EnrichedPosition[],
  name: string,
): StoredBasket | null {
  const quote = inferQuote(positions);
  if (!quote) return null;

  const weights = weightsByValue(positions.map((p) => p.valueUsd));

  return {
    id:
      globalThis.crypto?.randomUUID?.() ??
      `basket-${Date.now()}-${Math.random().toString(36).slice(2)}`,
    name,
    quoteMint: quote.address,
    quoteSymbol: quote.symbol,
    createdAt: Date.now(),
    legs: positions.map((position, index) => {
      const paired =
        position.tokenX.address === quote.address
          ? position.tokenY
          : position.tokenX;
      return {
        tokenAddress: paired.address,
        symbol: paired.symbol,
        poolAddress: position.pool,
        weightBps: weights[index] ?? 0,
      };
    }),
  };
}
