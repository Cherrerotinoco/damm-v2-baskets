import { PublicKey } from "@solana/web3.js";
import BN from "bn.js";
import { CollectFeeMode, PoolStatus } from "../config/constants.js";

/**
 * Which side of a pool holds the basket's quote asset.
 *
 * token_a_mint / token_b_mint are whatever the pool CREATOR passed at
 * creation. The lexicographic sort of the two mints only orders the pool PDA
 * seeds -- it does NOT decide the A/B assignment. Always read the mints from
 * pool state; never infer the side from the mint bytes or from user input.
 */
export type QuoteSide = "A" | "B";

export type PoolStateLike = {
  tokenAMint: PublicKey;
  tokenBMint: PublicKey;
  sqrtMinPrice: BN;
  sqrtMaxPrice: BN;
  sqrtPrice: BN;
  liquidity: BN;
  poolStatus: number;
  collectFeeMode: number;
  tokenAFlag: number;
  tokenBFlag: number;
};

export type MarketValidation = {
  ok: boolean;
  quoteSide: QuoteSide | null;
  volatileMint: PublicKey | null;
  /** Which token the pool actually pays LP fees in, given this quote asset. */
  feesPaidIn: "quote" | "volatile" | "both" | "compounded" | "unknown";
  warnings: string[];
  blockers: string[];
};

/**
 * Validates a candidate market before it can be given a weight in a basket.
 *
 * `blockers` make the pool ineligible. `warnings` must be surfaced in the UI
 * and acknowledged -- they are real properties of the pool, not bugs.
 */
export function validateMarket(
  pool: PoolStateLike,
  quoteMint: PublicKey,
): MarketValidation {
  const warnings: string[] = [];
  const blockers: string[] = [];

  let quoteSide: QuoteSide | null = null;
  let volatileMint: PublicKey | null = null;

  if (pool.tokenAMint.equals(quoteMint)) {
    quoteSide = "A";
    volatileMint = pool.tokenBMint;
  } else if (pool.tokenBMint.equals(quoteMint)) {
    quoteSide = "B";
    volatileMint = pool.tokenAMint;
  } else {
    blockers.push(
      "pool does not contain the basket's quote asset on either side",
    );
  }

  if (pool.poolStatus === PoolStatus.Disable) {
    blockers.push("pool_status is Disable: swaps and liquidity are halted");
  }

  // Which token the fees actually land in. This is the trap: a pool with
  // collect_fee_mode = OnlyB pays every fee in whatever IT calls token B,
  // which may well be the volatile token rather than the quote asset.
  let feesPaidIn: MarketValidation["feesPaidIn"] = "unknown";
  switch (pool.collectFeeMode) {
    case CollectFeeMode.BothToken:
      feesPaidIn = "both";
      break;
    case CollectFeeMode.Compounding:
      feesPaidIn = "compounded";
      warnings.push(
        "collect_fee_mode = Compounding: fees are reinvested into the position, " +
          "there is nothing to harvest and nothing to convert",
      );
      break;
    case CollectFeeMode.OnlyB:
      if (quoteSide === "B") {
        feesPaidIn = "quote";
      } else if (quoteSide === "A") {
        feesPaidIn = "volatile";
        warnings.push(
          "collect_fee_mode = OnlyB and the quote asset is token A: ALL fees are " +
            "paid in the volatile token, not in the quote asset",
        );
      }
      break;
    default:
      warnings.push(`unrecognised collect_fee_mode: ${pool.collectFeeMode}`);
  }

  // Token-2022 flags. DAMM v2 does not forward transfer-hook extra accounts,
  // and a transfer fee silently breaks amount accounting.
  if (pool.tokenAFlag !== 0 || pool.tokenBFlag !== 0) {
    warnings.push(
      `non-zero token flags (A=${pool.tokenAFlag}, B=${pool.tokenBFlag}): ` +
        "verify Token-2022 extensions, transfer fees break amount accounting",
    );
  }

  if (pool.liquidity.isZero()) {
    blockers.push("pool has zero liquidity");
  }

  return { ok: blockers.length === 0, quoteSide, volatileMint, feesPaidIn, warnings, blockers };
}

/**
 * Share of the pool a given allocation would represent, in basis points.
 * On the BTC-quoted pools this product targets ($20k-$200k of liquidity) this
 * is the number that matters most: at 2000+ bps you ARE the market, your entry
 * moves the price and your exit pays for it.
 */
export function poolShareBps(allocationLiquidity: BN, poolLiquidity: BN): number {
  if (poolLiquidity.isZero()) return 10_000;
  return allocationLiquidity.muln(10_000).div(poolLiquidity).toNumber();
}
