import { NextResponse } from "next/server";
import { poolsAgainstQuote } from "@/lib/meteora";
import { buildCandidates } from "@/lib/basket";

/** GET /api/pools?quote=<mint> -> the token universe for that quote asset. */
export async function GET(request: Request) {
  const quote = new URL(request.url).searchParams.get("quote");
  if (!quote) {
    return NextResponse.json({ error: "missing ?quote=<mint>" }, { status: 400 });
  }

  try {
    const pools = await poolsAgainstQuote(quote);
    const candidates = buildCandidates(pools, quote).map((c) => ({
      token: c.token,
      poolAddress: c.pool.address,
      poolName: c.pool.name,
      alternativeCount: c.alternatives.length,
      tvl: c.tvl,
      volume24h: c.volume24h,
      feeTvlRatio24h: c.feeTvlRatio24h,
      flags: c.flags,
    }));
    // The indexer already prices both sides of every pool, so the quote
    // asset's price comes free with the pools we just fetched. Taking it from
    // the deepest pool avoids reading a price off a near-empty one.
    const deepest = [...pools].sort((a, b) => (b.tvl ?? 0) - (a.tvl ?? 0))[0];
    const quotePrice =
      deepest?.token_x.address === quote
        ? deepest.token_x.price
        : (deepest?.token_y.price ?? null);

    return NextResponse.json({
      quote,
      quotePrice: quotePrice ?? null,
      count: candidates.length,
      candidates,
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
