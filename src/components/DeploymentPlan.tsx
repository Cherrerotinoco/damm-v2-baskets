"use client";

import { allocate, type AllocationLeg } from "@/lib/allocate";
import { formatAmount } from "@/lib/amount";

export type DeploymentPlanProps = {
  quoteSymbol: string;
  quoteDecimals: number;
  /** Base units of the quote asset to deploy. */
  deposit: bigint;
  legs: AllocationLeg[];
};

/**
 * What would happen if this basket were deployed.
 *
 * Shown before anything is signed, and it says so. Half of every allocation
 * stops being the quote asset the moment the first swap lands, which is the
 * single fact a depositor most needs to see in advance.
 */
export function DeploymentPlan({
  quoteSymbol,
  quoteDecimals,
  deposit,
  legs,
}: DeploymentPlanProps) {
  if (deposit <= 0n || legs.length === 0) return null;

  const plan = allocate(deposit, legs, quoteDecimals);
  const amount = (value: bigint) =>
    `${formatAmount(value, quoteDecimals, 6)} ${quoteSymbol}`;

  return (
    <div className="rounded-card border border-line bg-surface p-5">
      <h2 className="text-sm font-semibold text-ink">If you deployed this</h2>

      {plan.problems.length > 0 && (
        <div role="alert" className="mt-3 space-y-2">
          {plan.problems.map((problem) => (
            <p key={problem.kind} className="text-xs leading-relaxed text-negative">
              {problem.message}
            </p>
          ))}
        </div>
      )}

      {plan.executable && (
        <>
          <ul className="mt-3 space-y-3">
            {plan.legs.map((leg) => (
              <li key={leg.poolAddress} className="text-sm">
                <div className="flex items-baseline justify-between gap-2">
                  <span className="font-medium text-ink">{leg.symbol}</span>
                  <span className="text-muted">{amount(leg.quoteAmount)}</span>
                </div>
                <p className="mt-0.5 text-xs leading-relaxed text-muted">
                  Swap {amount(leg.swapAmount)} into {leg.symbol}, then deposit
                  it alongside the remaining {amount(leg.keepAmount)}.
                </p>
              </li>
            ))}
          </ul>

          <p className="mt-4 border-t border-line pt-3 text-xs leading-relaxed text-muted">
            {plan.transactionCount} transactions, one swap and one deposit per
            market. After the swaps, about half of your {quoteSymbol} is no
            longer {quoteSymbol}.
          </p>
        </>
      )}

      <p className="mt-3 text-xs leading-relaxed text-caution">
        Nothing has been signed. Executing a plan is not implemented yet: it
        needs each pool&apos;s on-chain state, which the indexer does not
        expose.
      </p>
    </div>
  );
}
