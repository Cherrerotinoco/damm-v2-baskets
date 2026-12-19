import { NextResponse } from "next/server";
import { Connection, PublicKey } from "@solana/web3.js";
import { isBase58Address, sumTokenAccounts } from "@/lib/solanaAddress";

/** Wrapped SOL is the native balance, not an SPL token account. */
const WRAPPED_SOL = "So11111111111111111111111111111111111111112";

/**
 * GET /api/balance?owner=<address>&mint=<address>
 *
 * Reads a wallet's balance of one mint, server side.
 *
 * The RPC URL lives here and not in a NEXT_PUBLIC_ variable on purpose:
 * anything prefixed NEXT_PUBLIC_ is compiled into the browser bundle, so a
 * provider API key in one is public to anyone who opens devtools. Keeping the
 * call on the server keeps the key on the server.
 */
export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const owner = params.get("owner");
  const mint = params.get("mint");

  if (!isBase58Address(owner) || !isBase58Address(mint)) {
    return NextResponse.json(
      { error: "owner and mint must be base58 addresses" },
      { status: 400 },
    );
  }

  const rpcUrl = process.env.RPC_URL;
  if (!rpcUrl) {
    return NextResponse.json(
      { error: "RPC_URL is not configured on the server" },
      { status: 503 },
    );
  }

  try {
    const connection = new Connection(rpcUrl, "confirmed");
    const ownerKey = new PublicKey(owner);

    const amount =
      mint === WRAPPED_SOL
        ? BigInt(await connection.getBalance(ownerKey))
        : sumTokenAccounts(
            (
              await connection.getParsedTokenAccountsByOwner(ownerKey, {
                mint: new PublicKey(mint),
              })
            ).value,
          );

    // A u64 does not survive JSON's number type, so it travels as a string.
    return NextResponse.json({ owner, mint, amount: amount.toString() });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
