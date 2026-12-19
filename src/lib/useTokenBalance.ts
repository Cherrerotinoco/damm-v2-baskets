"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@jup-ag/wallet-adapter";
import { Connection, LAMPORTS_PER_SOL, PublicKey } from "@solana/web3.js";

/**
 * Wrapped SOL is the native balance, not an SPL account, so it is read
 * differently from every other mint.
 */
const WRAPPED_SOL = "So11111111111111111111111111111111111111112";

function rpcUrl(): string {
  // The public endpoint is heavily rate limited and will fail under any real
  // use. Set NEXT_PUBLIC_RPC_URL to your own provider before shipping.
  return process.env.NEXT_PUBLIC_RPC_URL ?? "https://api.mainnet-beta.solana.com";
}

export type TokenBalance = {
  /** Base units held, or null while unknown (no wallet, loading, or failed). */
  amount: bigint | null;
  loading: boolean;
  error: string | null;
};

/**
 * Reads the connected wallet's balance of one mint.
 *
 * Thin by design: it wires a web3.js call to React state and owns no logic
 * worth testing in isolation. The arithmetic it feeds lives in lib/amount.ts,
 * which is covered.
 */
export function useTokenBalance(mint: string, decimals: number): TokenBalance {
  const { publicKey, connected } = useWallet();
  const [state, setState] = useState<TokenBalance>({
    amount: null,
    loading: false,
    error: null,
  });

  useEffect(() => {
    if (!connected || !publicKey) {
      setState({ amount: null, loading: false, error: null });
      return;
    }

    let cancelled = false;
    setState((s) => ({ ...s, loading: true, error: null }));

    const connection = new Connection(rpcUrl(), "confirmed");

    const read = async (): Promise<bigint> => {
      if (mint === WRAPPED_SOL) {
        const lamports = await connection.getBalance(publicKey);
        // Native SOL always has 9 decimals, whatever the caller passed.
        void LAMPORTS_PER_SOL;
        return BigInt(lamports);
      }
      const accounts = await connection.getParsedTokenAccountsByOwner(
        publicKey,
        { mint: new PublicKey(mint) },
      );
      // A wallet can hold several accounts for one mint; the balance is all
      // of them, not just the associated one.
      return accounts.value.reduce((total, { account }) => {
        const raw = account.data.parsed?.info?.tokenAmount?.amount;
        return total + (raw ? BigInt(raw) : 0n);
      }, 0n);
    };

    read()
      .then((amount) => {
        if (!cancelled) setState({ amount, loading: false, error: null });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setState({
          amount: null,
          loading: false,
          error: err instanceof Error ? err.message : String(err),
        });
      });

    return () => {
      cancelled = true;
    };
  }, [connected, publicKey, mint, decimals]);

  return state;
}
