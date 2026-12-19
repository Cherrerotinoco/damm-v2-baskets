"use client";

import { useMemo } from "react";
import type { Cluster } from "@solana/web3.js";
import { UnifiedWalletProvider } from "@jup-ag/wallet-adapter";

/**
 * Jupiter's Unified Wallet Kit.
 *
 * It wraps @solana/wallet-adapter and auto-detects every Wallet Standard
 * wallet the browser exposes, so no adapter list is hardcoded: a wallet the
 * user has installed shows up without a release from us.
 *
 * This component is deliberately thin. It is not unit tested, because the only
 * thing it does is configure a third-party provider; what we own is
 * ConnectWallet, which is tested.
 */
export function WalletProvider({ children }: { children: React.ReactNode }) {
  // The config type is not re-exported from the package index, so it is
  // inferred here; `iconUrls` must stay a mutable array for the provider.
  const config = useMemo(
    () => ({
      autoConnect: true,
      env: "mainnet-beta" as Cluster,
      metadata: {
        name: "DAMM v2 Baskets",
        description:
          "Build multi-pool liquidity baskets on Meteora DAMM v2. " +
          "Your positions stay in your own wallet.",
        url: process.env.NEXT_PUBLIC_SITE_URL ?? "http://localhost:3000",
        iconUrls: [] as string[],
      },
      theme: "light" as const,
    }),
    [],
  );

  return (
    <UnifiedWalletProvider wallets={[]} config={config}>
      {children}
    </UnifiedWalletProvider>
  );
}
