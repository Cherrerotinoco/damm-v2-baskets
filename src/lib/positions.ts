import type { BasketLeg } from "./basket";

/**
 * Reconciling what the wallet actually holds against what the user configured.
 *
 * The two can disagree, and the disagreement is the interesting part: a leg
 * with no position was never opened or was closed on Meteora directly, and a
 * position no basket claims is one the user opened before using this tool, or
 * elsewhere. Neither is an error, and neither should be hidden.
 */

/** A DAMM v2 position owned by the connected wallet. */
export type WalletPosition = {
  address: string;
  pool: string;
  nftMint: string;
  unlockedLiquidity: bigint;
};

/** A basket as persisted for a wallet. */
export type StoredBasket = {
  id: string;
  name: string;
  quoteMint: string;
  quoteSymbol: string;
  createdAt: number;
  legs: BasketLeg[];
};

export type ReconciledBasket = StoredBasket & {
  positions: WalletPosition[];
  /** Legs the wallet holds no position for. */
  missingLegs: BasketLeg[];
};

export type Reconciliation = {
  baskets: ReconciledBasket[];
  /** Held positions that no basket lists. The ones a basket can be built from. */
  uncatalogued: WalletPosition[];
  /** Positions with no liquidity left: closeable leftovers, not holdings. */
  empty: WalletPosition[];
  totals: {
    positions: number;
    catalogued: number;
    uncatalogued: number;
    empty: number;
  };
};

export function reconcile(
  positions: WalletPosition[],
  baskets: StoredBasket[],
): Reconciliation {
  const empty = positions.filter((p) => p.unlockedLiquidity <= 0n);
  const held = positions.filter((p) => p.unlockedLiquidity > 0n);

  const claimed = new Set<string>();

  const reconciled: ReconciledBasket[] = baskets.map((basket) => {
    const pools = new Set(basket.legs.map((leg) => leg.poolAddress));
    const matching = held.filter((p) => pools.has(p.pool));
    for (const p of matching) claimed.add(p.address);

    const withPosition = new Set(matching.map((p) => p.pool));
    return {
      ...basket,
      positions: matching,
      missingLegs: basket.legs.filter((leg) => !withPosition.has(leg.poolAddress)),
    };
  });

  const uncatalogued = held.filter((p) => !claimed.has(p.address));

  return {
    baskets: reconciled,
    uncatalogued,
    empty,
    totals: {
      positions: positions.length,
      catalogued: held.length - uncatalogued.length,
      uncatalogued: uncatalogued.length,
      empty: empty.length,
    },
  };
}
