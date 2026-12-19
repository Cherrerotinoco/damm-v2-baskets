import BN from "bn.js";

/**
 * Position valuation, ported 1:1 from the on-chain math in
 * `damm-v2/programs/cp-amm/src/liquidity_handler/concentrated_liquidity.rs`.
 *
 * Prices are Q64.64 square roots.
 *
 *   Δa = L * (√P_upper - √P_lower) / (√P_upper * √P_lower)
 *   Δb = L * (√P_upper - √P_lower) / 2^128
 *
 * Rounding is DOWN everywhere, matching `Rounding::Down` on the withdraw path.
 * Never round up in a valuation: an over-stated amount is an over-stated NAV.
 */

const Q128 = new BN(1).shln(128);

export function deltaAmountA(
  sqrtLower: BN,
  sqrtUpper: BN,
  liquidity: BN,
): BN {
  if (sqrtUpper.lte(sqrtLower) || liquidity.isZero()) return new BN(0);
  const numerator = liquidity.mul(sqrtUpper.sub(sqrtLower));
  const denominator = sqrtLower.mul(sqrtUpper);
  if (denominator.isZero()) return new BN(0);
  return numerator.div(denominator);
}

export function deltaAmountB(
  sqrtLower: BN,
  sqrtUpper: BN,
  liquidity: BN,
): BN {
  if (sqrtUpper.lte(sqrtLower) || liquidity.isZero()) return new BN(0);
  return liquidity.mul(sqrtUpper.sub(sqrtLower)).div(Q128);
}

export type PositionAmounts = {
  /** Token A currently held by the position, in raw units. */
  amountA: BN;
  /** Token B currently held by the position, in raw units. */
  amountB: BN;
  /** Unclaimed token A fees, read straight from Position.fee_a_pending. */
  feeA: BN;
  /** Unclaimed token B fees, read straight from Position.fee_b_pending. */
  feeB: BN;
  /** Liquidity used for the computation. */
  liquidity: BN;
};

export type PositionValuationInput = {
  sqrtPrice: BN;
  sqrtMinPrice: BN;
  sqrtMaxPrice: BN;
  unlockedLiquidity: BN;
  vestedLiquidity: BN;
  permanentLockedLiquidity: BN;
  feeAPending: BN;
  feeBPending: BN;
  /**
   * `false` values only the liquidity you could actually withdraw right now.
   * `true` values everything the position is economically exposed to.
   * The panel should show both: they differ whenever liquidity is locked.
   */
  includeLocked: boolean;
};

export function valuePosition(input: PositionValuationInput): PositionAmounts {
  const liquidity = input.includeLocked
    ? input.unlockedLiquidity
        .add(input.vestedLiquidity)
        .add(input.permanentLockedLiquidity)
    : input.unlockedLiquidity;

  // Clamp the spot price into the pool's own bounds before splitting the
  // position across the two sides.
  let sqrtPrice = input.sqrtPrice;
  if (sqrtPrice.lt(input.sqrtMinPrice)) sqrtPrice = input.sqrtMinPrice;
  if (sqrtPrice.gt(input.sqrtMaxPrice)) sqrtPrice = input.sqrtMaxPrice;

  return {
    amountA: deltaAmountA(sqrtPrice, input.sqrtMaxPrice, liquidity),
    amountB: deltaAmountB(input.sqrtMinPrice, sqrtPrice, liquidity),
    feeA: input.feeAPending,
    feeB: input.feeBPending,
    liquidity,
  };
}

/**
 * Converts a sqrt price in Q64.64 to a float price of token A denominated in
 * token B, adjusted for decimals. Display only -- never size a trade or mint a
 * share from this. On a $20k-$200k pool the spot price is the pool's own
 * reflection, not a market price.
 */
export function sqrtPriceToPrice(
  sqrtPrice: BN,
  decimalsA: number,
  decimalsB: number,
): number {
  const q64 = 2 ** 64;
  const sqrt = Number(sqrtPrice.toString()) / q64;
  return sqrt * sqrt * 10 ** (decimalsA - decimalsB);
}
