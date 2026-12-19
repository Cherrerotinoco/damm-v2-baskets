import type { WalletPosition } from "./positions";

/**
 * A wallet's DAMM v2 positions, from Meteora's own indexer.
 *
 * `GET /wallets/{wallet}/open_positions`. No RPC and no API key: the indexer
 * already knows which pools a wallet is in, and reports deposits, claimed
 * fees, PnL and lock state alongside, which an RPC read would not.
 *
 * The shapes below were taken from the live API and its OpenAPI document at
 * /api-docs/openapi.json, not guessed.
 */
const BASE = "https://damm-v2.datapi.meteora.ag";

/** Every money figure comes as both token amounts and their USD/SOL value. */
export type AmountTotals = {
  amount_x: number;
  amount_y: number;
  amount_x_usd: number;
  amount_y_usd: number;
  amount_x_sol: number;
  amount_y_sol: number;
};

export type ApiPositionToken = {
  address: string;
  symbol: string;
  name?: string;
  decimals: number;
  icon?: string;
};

export type LockedLiquidityInfo = {
  has_locked_liquidity: boolean;
  unlocked_pct: number;
  vesting_pct: number;
  permanent_locked_pct: number;
};

export type AcquisitionCoverage = "complete" | "partial" | "unavailable";

export type ApiOpenPosition = {
  position_address: string;
  pool_address: string;
  pool_name: string;
  token_x: ApiPositionToken;
  token_y: ApiPositionToken;
  created_at: number;
  current_position: {
    current_deposits: AmountTotals;
    unclaimed_fees: AmountTotals;
    locked_liquidity?: LockedLiquidityInfo | null;
  };
  total_deposits: AmountTotals;
  total_claimed_fees: AmountTotals;
  unrealized_pnl: number;
  unrealized_pnl_change_pct: number;
  fee_per_tvl_24h: number;
  acquisition?: { kind: string; coverage: AcquisitionCoverage };
};

export type ApiOpenPositionsResponse = {
  total_positions: number;
  total: {
    balances: number;
    unclaimed_fees: number;
    unclaimed_rewards: number;
    total_deposits: number;
    pnl: number;
    pnl_pct_change: number;
  };
  sol_price: number | null;
  data: ApiOpenPosition[];
  limit: number;
  next_cursor: string | null;
};

/** Both sides of an AmountTotals, in dollars. */
export function usdOf(totals: AmountTotals | undefined): number {
  if (!totals) return 0;
  return (totals.amount_x_usd ?? 0) + (totals.amount_y_usd ?? 0);
}

/** What the positions view shows per row. */
export type EnrichedPosition = WalletPosition & {
  poolName: string;
  tokenX: ApiPositionToken;
  tokenY: ApiPositionToken;
  valueUsd: number;
  unclaimedFeesUsd: number;
  depositedUsd: number;
  claimedFeesUsd: number;
  pnlUsd: number;
  pnlPct: number;
  createdAt: number;
  /** Share of the position that can be withdrawn right now, 0-100. */
  withdrawablePct: number;
  /**
   * How completely the indexer could reconstruct this position's cost basis.
   * Anything but "complete" makes its PnL untrustworthy.
   */
  coverage: AcquisitionCoverage;
  /**
   * True when none of it can ever be withdrawn. Such a position still shows
   * value and still earns fees, but it cannot be rebalanced or exited, so it
   * must never be counted as capital a basket can move.
   */
  permanentlyLocked: boolean;
};

/**
 * Maps the indexer's shape onto the one `reconcile` works with.
 *
 * The indexer reports value, not liquidity, so "is this position still held"
 * is decided here: it counts as held if it holds value OR has fees still
 * owed. Otherwise an emptied position with unclaimed fees would be filed as a
 * closeable leftover and the fees quietly written off.
 */
export function toWalletPositions(
  response: ApiOpenPositionsResponse,
): EnrichedPosition[] {
  return response.data.map((p) => {
    const valueUsd = usdOf(p.current_position.current_deposits);
    const unclaimedFeesUsd = usdOf(p.current_position.unclaimed_fees);
    const lock = p.current_position.locked_liquidity;

    return {
      address: p.position_address,
      pool: p.pool_address,
      // This endpoint does not expose the position NFT mint.
      nftMint: "",
      unlockedLiquidity: valueUsd + unclaimedFeesUsd > 0 ? 1n : 0n,
      poolName: p.pool_name,
      tokenX: p.token_x,
      tokenY: p.token_y,
      valueUsd,
      unclaimedFeesUsd,
      depositedUsd: usdOf(p.total_deposits),
      claimedFeesUsd: usdOf(p.total_claimed_fees),
      pnlUsd: p.unrealized_pnl,
      pnlPct: p.unrealized_pnl_change_pct,
      createdAt: p.created_at,
      withdrawablePct: lock?.has_locked_liquidity ? lock.unlocked_pct : 100,
      coverage: p.acquisition?.coverage ?? "complete",
      permanentlyLocked: (lock?.permanent_locked_pct ?? 0) >= 100,
    };
  });
}

export type WalletSummary = {
  positions: number;
  valueUsd: number;
  unclaimedFeesUsd: number;
  depositedUsd: number;
  pnlUsd: number;
  pnlPct: number;
};

/** Wallet-level totals, as the indexer computed them. */
export function summarise(response: ApiOpenPositionsResponse): WalletSummary {
  return {
    positions: response.total_positions,
    valueUsd: response.total.balances,
    unclaimedFeesUsd: response.total.unclaimed_fees,
    depositedUsd: response.total.total_deposits,
    pnlUsd: response.total.pnl,
    pnlPct: response.total.pnl_pct_change,
  };
}

/** Fetches one page of open positions. Server side, like the pools client. */
export async function fetchOpenPositions(
  wallet: string,
  limit = 100,
): Promise<ApiOpenPositionsResponse> {
  const url = new URL(`${BASE}/wallets/${wallet}/open_positions`);
  url.searchParams.set("limit", String(limit));

  const res = await fetch(url, { next: { revalidate: 30 } });
  if (!res.ok) {
    throw new Error(`Meteora wallet API ${res.status}: ${await res.text()}`);
  }
  return (await res.json()) as ApiOpenPositionsResponse;
}
