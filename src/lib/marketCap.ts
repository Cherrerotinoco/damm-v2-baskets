import type { IndexedSeries, IndexedPoint } from "./indexSeries";

/**
 * Market capitalisation over time, derived from price.
 *
 * Meteora reports a token's market cap now, and its price per candle. There
 * is no historical supply, so this anchors today's reported cap to the last
 * candle and scales the rest by the price ratio.
 *
 * Two assumptions ride on that, and both belong on screen rather than in a
 * comment:
 *
 * 1. **Supply did not change.** If it did, earlier caps are wrong.
 * 2. **The quote asset held its dollar value.** The candles price the token
 *    in the pool's quote asset, not in dollars. For a USDC pool that is
 *    nearly true; for a WBTC or SOL pool it is not, and the error is
 *    whatever BTC or SOL did over the window.
 *
 * Because supply is held constant, this is the price series times a
 * constant: the shape is identical and only the units change. That is worth
 * having — "$1.5M" reads where "0.0000342 WBTC" does not — but it is not new
 * information, and the UI should not imply otherwise.
 */

const DOLLAR_QUOTES = new Set(["USDC", "USDT", "PYUSD", "USDS", "DAI"]);

export function quoteIsDollar(symbol: string): boolean {
  return DOLLAR_QUOTES.has(symbol.toUpperCase());
}

export function marketCapSeries(
  price: IndexedSeries,
  currentMarketCap: number | null | undefined,
): { points: IndexedPoint[] } {
  const last = price.points[price.points.length - 1];
  if (!currentMarketCap || currentMarketCap <= 0 || !last) return { points: [] };

  return {
    points: price.points.map((p) => ({
      t: p.t,
      value: currentMarketCap * (p.value / last.value),
      raw: p.raw,
    })),
  };
}
