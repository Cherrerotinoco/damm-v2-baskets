import { NextResponse } from "next/server";
import { isBase58Address } from "@/lib/solanaAddress";
import {
  fetchOpenPositions,
  summarise,
  toWalletPositions,
} from "@/lib/walletPositions";

/**
 * GET /api/positions?wallet=<address>
 *
 * The wallet's open DAMM v2 positions, from Meteora's indexer. No RPC and no
 * key involved: this is public data about public accounts.
 */
export async function GET(request: Request) {
  const wallet = new URL(request.url).searchParams.get("wallet");
  if (!isBase58Address(wallet)) {
    return NextResponse.json(
      { error: "wallet must be a base58 address" },
      { status: 400 },
    );
  }

  try {
    const response = await fetchOpenPositions(wallet);
    return NextResponse.json({
      wallet,
      summary: summarise(response),
      positions: toWalletPositions(response).map((p) => ({
        ...p,
        // bigint does not survive JSON; the view only needs the flag.
        unlockedLiquidity: undefined,
        held: p.unlockedLiquidity > 0n,
      })),
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
