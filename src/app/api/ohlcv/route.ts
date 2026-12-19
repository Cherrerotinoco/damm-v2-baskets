import { NextResponse } from "next/server";
import { isBase58Address } from "@/lib/solanaAddress";
import { chartWindow } from "@/lib/chartWindow";

const BASE = "https://damm-v2.datapi.meteora.ag";

type Candle = {
  timestamp: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
};

/**
 * GET /api/ohlcv?pool=<address>&openedAt=<unix seconds>
 *
 * Price history for one pool, over a window chosen to fit the endpoint's
 * 100-candle limit. See lib/chartWindow: asking for more returns nothing at
 * all, so the interval is picked from the span rather than the other way
 * round.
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

  const openedAt = Number(params.get("openedAt") ?? 0);
  const now = Math.floor(Date.now() / 1000);
  const window = chartWindow(Number.isFinite(openedAt) ? openedAt : 0, now);

  const url = new URL(`${BASE}/pools/${pool}/ohlcv`);
  url.searchParams.set("timeframe", window.timeframe);
  url.searchParams.set("start_time", String(window.startTime));
  url.searchParams.set("end_time", String(window.endTime));

  try {
    const res = await fetch(url, { next: { revalidate: 120 } });
    if (!res.ok) {
      throw new Error(`Meteora OHLCV ${res.status}`);
    }
    const body = (await res.json()) as { data?: Candle[] };
    return NextResponse.json({
      pool,
      timeframe: window.timeframe,
      reachesOpening: window.reachesOpening,
      candles: (body.data ?? []).map((c) => ({
        t: c.timestamp,
        close: c.close,
        volume: c.volume,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
