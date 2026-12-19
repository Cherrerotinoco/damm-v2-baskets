import type { Candle } from "@/components/PoolPriceChart";

/**
 * GeckoTerminal's free OHLCV, used in preference to Meteora's for charts.
 *
 * Two reasons, both verified against the live APIs:
 *
 * 1. **It prices in dollars.** Meteora's candles are in the pool's quote
 *    asset, so a WBTC-quoted token's history is entangled with what BTC did.
 *    `currency=usd` removes that.
 * 2. **It returns the whole history.** Meteora caps at 100 candles and
 *    returns an empty array past it; this returns up to 1000 and gives
 *    whatever exists below that.
 *
 * The cost is a tighter rate limit — measured at roughly 30 requests a
 * minute before 429 — so every call is cached server-side and nothing fans
 * out from the browser.
 */
const BASE = "https://api.geckoterminal.com/api/v2";

/** Rows are positional: [timestamp, open, high, low, close, volume]. */
export type GeckoOhlcvResponse = {
  data?: { attributes?: { ohlcv_list?: number[][] } };
};

export const MAX_LIMIT = 1_000;

const TIMEFRAMES = [
  { timeframe: "minute", seconds: 60 },
  { timeframe: "hour", seconds: 3_600 },
  { timeframe: "day", seconds: 86_400 },
] as const;

export type GeckoTimeframe = (typeof TIMEFRAMES)[number]["timeframe"];

export type TimeframeChoice = {
  timeframe: GeckoTimeframe;
  seconds: number;
  limit: number;
  /** False when even 1000 daily candles cannot reach the opening. */
  coversSpan: boolean;
};

/**
 * The coarsest interval that still covers the span within the limit.
 *
 * Coarsest rather than finest: a year of minute candles is 525,600 points,
 * and the chart only has a few hundred pixels to draw them in.
 */
export function pickTimeframe(openedAt: number, now: number): TimeframeChoice {
  const hasOpening = openedAt > 0 && openedAt < now;
  // A tenth of breathing room before the opening, so its marker is not on
  // the chart's edge; a week of context when there is no opening.
  const span = hasOpening ? Math.ceil((now - openedAt) * 1.1) : 7 * 86_400;

  const chosen =
    TIMEFRAMES.find((tf) => span / tf.seconds <= MAX_LIMIT) ??
    TIMEFRAMES[TIMEFRAMES.length - 1]!;

  const needed = Math.ceil(span / chosen.seconds);
  return {
    timeframe: chosen.timeframe,
    seconds: chosen.seconds,
    limit: Math.max(1, Math.min(needed, MAX_LIMIT)),
    coversSpan: needed <= MAX_LIMIT,
  };
}

/**
 * Positional rows to named candles, oldest first.
 *
 * GeckoTerminal returns newest first; a chart drawn in that order runs
 * backwards. Rows missing a usable close are dropped rather than plotted as
 * NaN, which renders as a silent gap.
 */
export function toCandles(response: GeckoOhlcvResponse): Candle[] {
  const rows = response.data?.attributes?.ohlcv_list ?? [];
  return rows
    .filter(
      (row) =>
        Array.isArray(row) &&
        row.length >= 5 &&
        typeof row[0] === "number" &&
        typeof row[4] === "number" &&
        Number.isFinite(row[4]),
    )
    .map((row) => ({
      t: row[0]!,
      close: row[4]!,
      volume: typeof row[5] === "number" ? row[5] : 0,
    }))
    .sort((a, b) => a.t - b.t);
}

export type GeckoPool = {
  name: string | null;
  baseTokenPriceUsd: number | null;
  marketCapUsd: number | null;
  fdvUsd: number | null;
};

/** Current pool state, including the market cap the terminal reports. */
export async function fetchPool(address: string): Promise<GeckoPool | null> {
  const res = await fetch(`${BASE}/networks/solana/pools/${address}`, {
    headers: { Accept: "application/json" },
    next: { revalidate: 300 },
  });
  if (!res.ok) return null;

  const body = (await res.json()) as {
    data?: { attributes?: Record<string, string | null> };
  };
  const a = body.data?.attributes;
  if (!a) return null;

  const num = (v: string | null | undefined) =>
    v === null || v === undefined || v === "" ? null : Number(v);

  return {
    name: a.name ?? null,
    baseTokenPriceUsd: num(a.base_token_price_usd),
    // A token with no circulating figure reports market_cap_usd as null;
    // fdv is the fallback, and the two differ for anything vesting.
    marketCapUsd: num(a.market_cap_usd),
    fdvUsd: num(a.fdv_usd),
  };
}

/** Dollar-denominated candles for a pool. */
export async function fetchUsdCandles(
  address: string,
  choice: TimeframeChoice,
): Promise<Candle[]> {
  const url = new URL(
    `${BASE}/networks/solana/pools/${address}/ohlcv/${choice.timeframe}`,
  );
  url.searchParams.set("aggregate", "1");
  url.searchParams.set("limit", String(choice.limit));
  url.searchParams.set("currency", "usd");

  const res = await fetch(url, {
    headers: { Accept: "application/json" },
    next: { revalidate: 120 },
  });
  if (!res.ok) {
    throw new Error(
      res.status === 429
        ? "GeckoTerminal is rate limiting this app; try again shortly."
        : `GeckoTerminal ${res.status}`,
    );
  }
  return toCandles((await res.json()) as GeckoOhlcvResponse);
}
