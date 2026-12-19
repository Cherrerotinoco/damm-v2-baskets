"use client";

import { useUnifiedWalletContext, useWallet } from "@jup-ag/wallet-adapter";
import { shortenAddress } from "@/lib/address";

/**
 * Wallet connection control.
 *
 * Jupiter's Unified Wallet Kit owns the chooser modal; this component owns the
 * trigger and the connected state, so it stays in the app's own design system
 * rather than the kit's.
 */
export function ConnectWallet() {
  const { connected, connecting, publicKey, disconnect } = useWallet();
  const { setShowModal } = useUnifiedWalletContext();

  const base =
    "inline-flex min-h-11 items-center gap-2 rounded-md px-4 py-2 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

  if (connecting) {
    return (
      <button type="button" disabled className={`${base} border border-line text-muted`}>
        Connecting…
      </button>
    );
  }

  if (!connected || !publicKey) {
    return (
      <button
        type="button"
        onClick={() => setShowModal(true)}
        className={`${base} bg-brand text-white hover:opacity-90`}
      >
        Connect wallet
      </button>
    );
  }

  const address = publicKey.toBase58();

  return (
    <div className="flex items-center gap-2">
      <button
        type="button"
        onClick={() => setShowModal(true)}
        // The visible text is truncated; the accessible name is not, so a
        // screen-reader user can verify the whole address.
        aria-label={`Connected wallet ${address}. Change wallet.`}
        className={`${base} border border-line text-ink`}
      >
        <span
          aria-hidden="true"
          className="inline-block h-2 w-2 rounded-full bg-positive"
        />
        <span className="font-mono text-xs">{shortenAddress(address)}</span>
      </button>
      <button
        type="button"
        onClick={() => void disconnect()}
        className={`${base} border border-line text-muted hover:text-ink`}
      >
        Disconnect
      </button>
    </div>
  );
}
