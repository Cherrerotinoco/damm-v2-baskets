/**
 * Splitting a deposit across a basket's legs.
 *
 * This is the arithmetic that decides how much of someone's money goes where,
 * so it is pure, integer-only and tested on its own, well away from wallets
 * and transactions. Every amount is base units.
 *
 * It deliberately stops short of producing transactions. Building those needs
 * each pool's on-chain state — sqrt price, bounds, liquidity — which the
 * indexer does not expose.
 */

export type AllocationLeg = {
  poolAddress: string;
  symbol: string;
  weightBps: number;
};

export type AllocatedLeg = AllocationLeg & {
  /** Quote asset assigned to this leg. */
  quoteAmount: bigint;
  /** The part to swap into the paired token. */
  swapAmount: bigint;
  /** The part that stays as the quote asset. */
  keepAmount: bigint;
};

export type AllocationProblem = {
  kind: "empty" | "weights" | "dust";
  message: string;
};

export type Allocation = {
  legs: AllocatedLeg[];
  problems: AllocationProblem[];
  executable: boolean;
  /** One swap and one deposit per leg. */
  transactionCount: number;
};

export function allocate(
  deposit: bigint,
  legs: AllocationLeg[],
  _decimals: number,
): Allocation {
  const problems: AllocationProblem[] = [];

  if (legs.length === 0 || deposit <= 0n) {
    problems.push({
      kind: "empty",
      message:
        "There is nothing to allocate: a basket needs at least one market and a deposit above zero.",
    });
    return { legs: [], problems, executable: false, transactionCount: 0 };
  }

  const totalBps = legs.reduce((sum, l) => sum + l.weightBps, 0);
  if (totalBps !== 10_000) {
    problems.push({
      kind: "weights",
      message: `The weights add up to ${(totalBps / 100).toFixed(2)}% rather than 100%, so the deposit cannot be split as configured.`,
    });
  }

  // Floor every share, then hand the remainder to the largest leg. Dust on a
  // 1% leg is proportionally large; on the biggest leg it is noise.
  const amounts = legs.map((leg) => (deposit * BigInt(leg.weightBps)) / 10_000n);
  const assigned = amounts.reduce((sum, a) => sum + a, 0n);
  const remainder = deposit - assigned;

  if (remainder > 0n) {
    let largest = 0;
    for (let i = 1; i < legs.length; i++) {
      if (legs[i]!.weightBps > legs[largest]!.weightBps) largest = i;
    }
    amounts[largest] = amounts[largest]! + remainder;
  }

  const allocated: AllocatedLeg[] = legs.map((leg, i) => {
    const quoteAmount = amounts[i]!;
    // Round the swap down so the kept side is never short of its half.
    const swapAmount = quoteAmount / 2n;
    return {
      ...leg,
      quoteAmount,
      swapAmount,
      keepAmount: quoteAmount - swapAmount,
    };
  });

  const dusty = allocated.filter((l) => l.swapAmount <= 0n);
  if (dusty.length > 0) {
    problems.push({
      kind: "dust",
      message: `This deposit is too small to split: ${dusty
        .map((l) => l.symbol)
        .join(", ")} would receive less than the smallest unit the token supports.`,
    });
  }

  return {
    legs: allocated,
    problems,
    executable: problems.length === 0,
    transactionCount: legs.length * 2,
  };
}
