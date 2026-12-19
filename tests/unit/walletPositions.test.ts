import { describe, expect, it } from "vitest";
import {
  summarise,
  toWalletPositions,
  usdOf,
  type AmountTotals,
  type ApiOpenPosition,
  type ApiOpenPositionsResponse,
} from "@/lib/walletPositions";

/**
 * These fixtures mirror a real response from
 * GET /wallets/{wallet}/open_positions, captured live. An invented shape here
 * tests nothing: the first version of this file assumed a scalar
 * `current_position.balances` that the API does not have, and every test
 * passed against the fiction.
 */
function amounts(xUsd: number, yUsd: number): AmountTotals {
  return {
    amount_x: 0,
    amount_y: 0,
    amount_x_usd: xUsd,
    amount_y_usd: yUsd,
    amount_x_sol: 0,
    amount_y_sol: 0,
  };
}

function apiPosition(overrides: Partial<ApiOpenPosition> = {}): ApiOpenPosition {
  return {
    position_address: "7MPJGTr8wAWZceUcYoXo8MszH6V8X6GFp3GJzXL2qFAx",
    pool_address: "69W17XBYfL4PBsgeu7uy8PDpQSCLEoe5H5gYEuV2ikCH",
    pool_name: "URMOM-SOL",
    token_x: { address: "43VfLarnC5dTSt6ubyeZCmS8YGKYLP4RxyBzd26y4zn2", symbol: "URMOM", decimals: 6 },
    token_y: { address: "So11111111111111111111111111111111111111112", symbol: "SOL", decimals: 9 },
    created_at: 1_759_314_963,
    current_position: {
      current_deposits: amounts(0, 8.077746426195734),
      unclaimed_fees: amounts(0, 0),
    },
    total_deposits: amounts(0, 0),
    total_claimed_fees: amounts(0, 0.001423807900963755),
    unrealized_pnl: 8.0756058755859,
    unrealized_pnl_change_pct: 0,
    fee_per_tvl_24h: 0,
    ...overrides,
  };
}

function response(positions: ApiOpenPosition[]): ApiOpenPositionsResponse {
  return {
    total_positions: positions.length,
    total: {
      balances: 14.130304572102556,
      unclaimed_fees: 0.000048267724683948535,
      unclaimed_rewards: 0,
      total_deposits: 81.31817798545063,
      pnl: -61.15955493718375,
      pnl_pct_change: -75.21018848716255,
    },
    sol_price: 60.29,
    data: positions,
    limit: 50,
    next_cursor: null,
  };
}

describe("usdOf", () => {
  it("adds both sides of an amount", () => {
    expect(usdOf(amounts(2.5, 7.5))).toBe(10);
  });

  it("is zero when the field is absent", () => {
    expect(usdOf(undefined)).toBe(0);
  });
});

describe("toWalletPositions", () => {
  it("maps the API shape onto the one reconcile expects", () => {
    const [position] = toWalletPositions(response([apiPosition()]));
    expect(position).toMatchObject({
      address: "7MPJGTr8wAWZceUcYoXo8MszH6V8X6GFp3GJzXL2qFAx",
      pool: "69W17XBYfL4PBsgeu7uy8PDpQSCLEoe5H5gYEuV2ikCH",
      poolName: "URMOM-SOL",
    });
  });

  it("values a position as both sides of its current deposits", () => {
    const [position] = toWalletPositions(
      response([
        apiPosition({
          current_position: {
            current_deposits: amounts(3, 5),
            unclaimed_fees: amounts(0, 0),
          },
        }),
      ]),
    );
    expect(position!.valueUsd).toBe(8);
  });

  it("treats a position with nothing in it as empty", () => {
    const [position] = toWalletPositions(
      response([
        apiPosition({
          current_position: {
            current_deposits: amounts(0, 0),
            unclaimed_fees: amounts(0, 0),
          },
        }),
      ]),
    );
    expect(position!.unlockedLiquidity).toBe(0n);
  });

  it("counts unclaimed fees as something worth keeping", () => {
    // An emptied position with fees still owed must not be filed as a
    // closeable leftover, or the fees get written off.
    const [position] = toWalletPositions(
      response([
        apiPosition({
          current_position: {
            current_deposits: amounts(0, 0),
            unclaimed_fees: amounts(0, 1.5),
          },
        }),
      ]),
    );
    expect(position!.unlockedLiquidity).toBe(1n);
    expect(position!.unclaimedFeesUsd).toBe(1.5);
  });

  it("is fully withdrawable when nothing is locked", () => {
    const [position] = toWalletPositions(response([apiPosition()]));
    expect(position!.withdrawablePct).toBe(100);
    expect(position!.permanentlyLocked).toBe(false);
  });

  it("flags a position that can never be withdrawn", () => {
    // Real case, found live: a position holding value and earning fees that
    // is 100% permanently locked. It cannot be rebalanced or exited, so it is
    // not capital a basket can move.
    const [position] = toWalletPositions(
      response([
        apiPosition({
          current_position: {
            current_deposits: amounts(0, 8.07),
            unclaimed_fees: amounts(0, 0),
            locked_liquidity: {
              has_locked_liquidity: true,
              unlocked_pct: 0,
              vesting_pct: 0,
              permanent_locked_pct: 100,
            },
          },
        }),
      ]),
    );
    expect(position!.permanentlyLocked).toBe(true);
    expect(position!.withdrawablePct).toBe(0);
    // Still held and still worth something — locked is not the same as empty.
    expect(position!.unlockedLiquidity).toBe(1n);
    expect(position!.valueUsd).toBeCloseTo(8.07, 2);
  });

  it("reports a partial lock as the share that is actually free", () => {
    const [position] = toWalletPositions(
      response([
        apiPosition({
          current_position: {
            current_deposits: amounts(0, 10),
            unclaimed_fees: amounts(0, 0),
            locked_liquidity: {
              has_locked_liquidity: true,
              unlocked_pct: 40,
              vesting_pct: 60,
              permanent_locked_pct: 0,
            },
          },
        }),
      ]),
    );
    expect(position!.withdrawablePct).toBe(40);
    expect(position!.permanentlyLocked).toBe(false);
  });

  it("keeps the figures the panel needs", () => {
    const [position] = toWalletPositions(response([apiPosition()]));
    expect(position!.claimedFeesUsd).toBeCloseTo(0.0014238, 7);
    expect(position!.pnlUsd).toBeCloseTo(8.0756, 4);
    expect(position!.createdAt).toBe(1_759_314_963);
  });

  it("returns nothing for a wallet with no positions", () => {
    expect(toWalletPositions(response([]))).toEqual([]);
  });
});

describe("summarise", () => {
  it("reports the wallet totals the indexer already computed", () => {
    const summary = summarise(response([apiPosition(), apiPosition()]));
    expect(summary.positions).toBe(2);
    expect(summary.valueUsd).toBeCloseTo(14.1303, 4);
    expect(summary.depositedUsd).toBeCloseTo(81.3182, 4);
    expect(summary.pnlPct).toBeCloseTo(-75.2102, 4);
  });
});
