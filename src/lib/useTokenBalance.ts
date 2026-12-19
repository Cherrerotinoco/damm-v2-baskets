"use client";

import { useEffect, useState } from "react";
import { useWallet } from "@jup-ag/wallet-adapter";

export type TokenBalance = {
  /** Base units held, or null while unknown (no wallet, loading, or failed). */
  amount: bigint | null;
  loading: boolean;
  error: string | null;
};

/**
 * Reads the connected wallet's balance of one mint.
 *
 * Goes through our own /api/balance rather than talking to an RPC from the
 * browser: the provider URL carries an API key, and anything the browser can
 * reach, anyone can read. See src/app/api/balance/route.ts.
 *
 * Thin by design — it wires a fetch to React state and owns no logic worth
 * testing in isolation. The arithmetic it feeds lives in lib/amount.ts and the
 * parsing in lib/solanaAddress.ts, both covered.
 */
export function useTokenBalance(mint: string): TokenBalance {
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

    const owner = publicKey.toBase58();
    const controller = new AbortController();
    setState((s) => ({ ...s, loading: true, error: null }));

    fetch(`/api/balance?owner=${owner}&mint=${mint}`, {
      signal: controller.signal,
    })
      .then(async (res) => {
        const body = (await res.json()) as { amount?: string; error?: string };
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        return BigInt(body.amount ?? "0");
      })
      .then((amount) => setState({ amount, loading: false, error: null }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          amount: null,
          loading: false,
          error: err instanceof Error ? err.message : String(err),
        });
      });

    return () => controller.abort();
  }, [connected, publicKey, mint]);

  return state;
}
