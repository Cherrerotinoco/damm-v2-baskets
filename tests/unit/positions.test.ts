import { describe, expect, it } from "vitest";
import { reconcile, type StoredBasket, type WalletPosition } from "@/lib/positions";

function position(
  pool: string,
  overrides: Partial<WalletPosition> = {},
): WalletPosition {
  return {
    address: `pos-${pool}`,
    pool,
    nftMint: `nft-${pool}`,
    unlockedLiquidity: 1_000n,
    ...overrides,
  };
}

function basket(id: string, pools: string[]): StoredBasket {
  return {
    id,
    name: `Basket ${id}`,
    quoteMint: "QUOTE",
    quoteSymbol: "WBTC",
    createdAt: 0,
    legs: pools.map((pool, i) => ({
      tokenAddress: `token-${pool}`,
      symbol: `T${i}`,
      poolAddress: pool,
      weightBps: Math.floor(10_000 / pools.length),
    })),
  };
}

describe("reconcile", () => {
  it("files each position under the basket that claims its pool", () => {
    const result = reconcile(
      [position("poolA"), position("poolB")],
      [basket("b1", ["poolA", "poolB"])],
    );
    expect(result.baskets).toHaveLength(1);
    expect(result.baskets[0]!.positions.map((p) => p.pool)).toEqual([
      "poolA",
      "poolB",
    ]);
    expect(result.uncatalogued).toEqual([]);
  });

  it("surfaces positions no basket claims", () => {
    const result = reconcile(
      [position("poolA"), position("poolZ")],
      [basket("b1", ["poolA"])],
    );
    expect(result.uncatalogued.map((p) => p.pool)).toEqual(["poolZ"]);
  });

  it("treats every position as uncatalogued when there are no baskets", () => {
    const result = reconcile([position("poolA"), position("poolB")], []);
    expect(result.uncatalogued).toHaveLength(2);
    expect(result.baskets).toEqual([]);
  });

  it("reports a basket leg the wallet has no position for", () => {
    // Either it was never opened or it was closed on Meteora directly. Both
    // matter: the basket is not actually deployed as configured.
    const result = reconcile([position("poolA")], [basket("b1", ["poolA", "poolB"])]);
    expect(result.baskets[0]!.missingLegs.map((l) => l.poolAddress)).toEqual([
      "poolB",
    ]);
  });

  it("files a position into every basket that lists its pool", () => {
    // Two baskets can legitimately use the same pool; the position is shown
    // in both rather than silently assigned to the first.
    const result = reconcile(
      [position("poolA")],
      [basket("b1", ["poolA"]), basket("b2", ["poolA"])],
    );
    expect(result.baskets[0]!.positions).toHaveLength(1);
    expect(result.baskets[1]!.positions).toHaveLength(1);
    expect(result.uncatalogued).toEqual([]);
  });

  it("keeps several positions in the same pool together", () => {
    const result = reconcile(
      [position("poolA"), position("poolA", { address: "pos-2", nftMint: "nft-2" })],
      [basket("b1", ["poolA"])],
    );
    expect(result.baskets[0]!.positions).toHaveLength(2);
  });

  it("ignores empty positions, which are leftovers not holdings", () => {
    const result = reconcile(
      [position("poolA", { unlockedLiquidity: 0n })],
      [],
    );
    expect(result.uncatalogued).toEqual([]);
    expect(result.empty).toHaveLength(1);
  });

  it("counts what it found, so the UI does not have to", () => {
    const result = reconcile(
      [position("poolA"), position("poolZ")],
      [basket("b1", ["poolA"])],
    );
    expect(result.totals).toEqual({
      positions: 2,
      catalogued: 1,
      uncatalogued: 1,
      empty: 0,
    });
  });
});
