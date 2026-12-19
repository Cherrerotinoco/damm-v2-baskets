import { NextResponse } from "next/server";
import { isBase58Address } from "@/lib/solanaAddress";
import { fetchPool, fetchUsdCandles, pickTimeframe } from "@/lib/geckoterminal";

/**
 * GET /api/ohlcv?pool=<address>&openedAt=<unix seconds>
 *
 * Dollar-denominated price history for one pool, plus the market cap the
 * terminal currently reports.
 *
 * GeckoTerminal rather than Meteora's own OHLCV, for two measured reasons:
 * Meteora prices candles in the pool's quote asset, so a WBTC-quoted token's
 * history is tangled up with BTC's; and Meteora caps at 100 candles, past
 * which it returns an empty array rather than a truncated series.
 *
 * GeckoTerminal's limit is roughly 30 requests a minute, so responses are
 * cached and the browser never calls it directly.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const pool = params.get("pool");
  if (!isBase58Address(pool)) {
    return NextResponse.json(
      { error: "pool must be a base58 address" },
      { status: 400 },
    );
  }

  const openedAtRaw = Number(params.get("openedAt") ?? 0);
  const openedAt = Number.isFinite(openedAtRaw) ? openedAtRaw : 0;
  const now = Math.floor(Date.now() / 1000);
  const choice = pickTimeframe(openedAt, now);

  try {
    const [candles, poolInfo] = await Promise.all([
      fetchUsdCandles(pool, choice),
      fetchPool(pool),
    ]);

    const earliest = candles[0]?.t ?? now;
    return NextResponse.json({
      pool,
      currency: "usd",
      timeframe: choice.timeframe,
      // Whether the series actually starts before the position did. The
      // request may cover the span and the pool still be younger than it.
      reachesOpening: openedAt > 0 && openedAt < now && earliest <= openedAt,
      coversSpan: choice.coversSpan,
      marketCapUsd: poolInfo?.marketCapUsd ?? poolInfo?.fdvUsd ?? null,
      marketCapIsFdv:
        poolInfo?.marketCapUsd == null && poolInfo?.fdvUsd != null,
      candles,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
