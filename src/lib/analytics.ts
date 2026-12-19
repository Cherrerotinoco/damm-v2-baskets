import type { ReconciledBasket } from "./positions";
import type { EnrichedPosition } from "./walletPositions";

/**
 * Performance of a basket, from figures the indexer reports.
 *
 * Everything here is backward-looking and stated as such. There is no
 * annualised rate, no APR and no projection: fees earned to date are a fact,
 * a rate extrapolated from them is a forecast, and this product does not make
 * forecasts.
 */

export type LegAnalysis = {
  poolAddress: string;
  symbol: string;
  valueUsd: number;
  /** Share of the basket this leg actually represents now. */
  actualBps: number;
  targetBps: number;
  /** actual − target. Positive means it has grown past its target. */
  driftBps: number;
  permanentlyLocked: boolean;
};

export type BasketAnalysis = {
  depositedUsd: number;
  valueUsd: number;
  feesClaimedUsd: number;
  feesUnclaimedUsd: number;
  feesTotalUsd: number;
  /** Current value minus what was put in. */
  netUsd: number;
  netPct: number;
  /** Fees earned so far against what was deposited. Not a rate. */
  feesOverDepositPct: number;
  legs: LegAnalysis[];
  largestDrift: LegAnalysis | null;
  /** Value that cannot be withdrawn, so cannot be rebalanced either. */
  lockedValueUsd: number;
  lockedPct: number;
  ageDays: number;
  /** False when the indexer could not fully account for a cost basis. */
  reliable: boolean;
  unreliableReason: string | null;
};

/** actual − target, in basis points. */
export function driftOf(actualBps: number, targetBps: number): number {
  return actualBps - targetBps;
}

function sum(values: number[]): number {
  return values.reduce((total, v) => total + v, 0);
}

export function analyseBasket(
  basket: ReconciledBasket,
  now: number = Date.now(),
): BasketAnalysis {
  const positions = basket.positions as EnrichedPosition[];

  const depositedUsd = sum(positions.map((p) => p.depositedUsd));
  const valueUsd = sum(positions.map((p) => p.valueUsd));
  const feesClaimedUsd = sum(positions.map((p) => p.claimedFeesUsd));
  const feesUnclaimedUsd = sum(positions.map((p) => p.unclaimedFeesUsd));

  const targetByPool = new Map(
    basket.legs.map((leg) => [leg.poolAddress, leg.weightBps]),
  );

  const legs: LegAnalysis[] = positions.map((p) => {
    const actualBps = valueUsd > 0 ? Math.round((p.valueUsd / valueUsd) * 10_000) : 0;
    const targetBps = targetByPool.get(p.pool) ?? 0;
    return {
      poolAddress: p.pool,
      symbol: p.tokenX.symbol,
      valueUsd: p.valueUsd,
      actualBps,
      targetBps,
      driftBps: valueUsd > 0 ? driftOf(actualBps, targetBps) : 0,
      permanentlyLocked: p.permanentlyLocked,
    };
  });

  const largestDrift =
    valueUsd > 0 && legs.length > 0
      ? legs.reduce((worst, leg) =>
          Math.abs(leg.driftBps) > Math.abs(worst.driftBps) ? leg : worst,
        )
      : null;

  const lockedValueUsd = sum(
    positions.filter((p) => p.permanentlyLocked).map((p) => p.valueUsd),
  );

  const oldest = positions.reduce(
    (min, p) => (p.createdAt > 0 && p.createdAt < min ? p.createdAt : min),
    Number.POSITIVE_INFINITY,
  );

  // The indexer flags positions whose deposits, withdrawals or splits it
  // could not fully reconstruct. A performance figure built on one of those
  // looks precise and is not.
  const unaccounted = positions.filter(
    (p) => p.coverage && p.coverage !== "complete",
  );

  return {
    depositedUsd,
    valueUsd,
    feesClaimedUsd,
    feesUnclaimedUsd,
    feesTotalUsd: feesClaimedUsd + feesUnclaimedUsd,
    netUsd: valueUsd - depositedUsd,
    netPct: depositedUsd > 0 ? ((valueUsd - depositedUsd) / depositedUsd) * 100 : 0,
    feesOverDepositPct:
      depositedUsd > 0 ? ((feesClaimedUsd + feesUnclaimedUsd) / depositedUsd) * 100 : 0,
    legs,
    largestDrift,
    lockedValueUsd,
    lockedPct: valueUsd > 0 ? (lockedValueUsd / valueUsd) * 100 : 0,
    ageDays:
      Number.isFinite(oldest) && oldest > 0
        ? Math.max(0, (now - oldest * 1000) / 86_400_000)
        : 0,
    reliable: unaccounted.length === 0,
    unreliableReason:
      unaccounted.length === 0
        ? null
        : `Meteora could not fully account for the cost basis of ${unaccounted.length} position${
            unaccounted.length === 1 ? "" : "s"
          }, so these figures understate or overstate the result by an unknown amount.`,
  };
}
