"use client";

import { formatAmount, fractionOf, parseAmount, toUsd } from "@/lib/amount";

export type AmountInputProps = {
  symbol: string;
  decimals: number;
  /** Base units held by the connected wallet, or null if not known yet. */
  balance: bigint | null;
  value: string;
  onChange: (value: string) => void;
  unitPrice?: number | null;
};

const SHORTCUTS = [25, 50, 100] as const;

/**
 * Amount field denominated in the asset being contributed.
 *
 * Deliberately a text field rather than type=number: a number input silently
 * accepts exponent notation and locale separators, and its spinner is useless
 * at eight decimal places. Validation is ours, in base units.
 */
export function AmountInput({
  symbol,
  decimals,
  balance,
  value,
  onChange,
  unitPrice,
}: AmountInputProps) {
  const parsed = value.trim() === "" ? null : parseAmount(value, decimals);
  const invalid = value.trim() !== "" && parsed === null;
  const overBalance =
    parsed !== null && balance !== null && parsed > balance;

  const error = invalid
    ? `"${value.trim()}" is not a valid amount.`
    : overBalance
      ? `That is more than your balance of ${formatAmount(balance!, decimals, 6)} ${symbol}.`
      : null;

  const usd = parsed !== null ? toUsd(parsed, decimals, unitPrice) : 0;

  return (
    <div className="space-y-2">
      <div className="flex items-baseline justify-between gap-2">
        <label
          htmlFor="contribute-amount"
          className="text-xs font-medium uppercase tracking-wide text-muted"
        >
          Amount of {symbol} to contribute
        </label>
        <span className="text-xs text-muted">
          {balance === null ? (
            "Connect a wallet to see your balance"
          ) : (
            <>
              Balance{" "}
              <span className="font-medium text-ink">
                {formatAmount(balance, decimals, 6)} {symbol}
              </span>
            </>
          )}
        </span>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <input
          id="contribute-amount"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          value={value}
          onChange={(e) => onChange(e.target.value)}
          placeholder="0.0"
          aria-invalid={error !== null}
          aria-describedby={error ? "contribute-error" : undefined}
          className={`min-h-11 w-full flex-none rounded-md border bg-surface px-3 py-2 text-base text-ink placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:w-auto sm:flex-1 ${
            error ? "border-negative" : "border-line"
          }`}
        />
        <div className="flex gap-1">
          {SHORTCUTS.map((percent) => (
            <button
              key={percent}
              type="button"
              disabled={balance === null || balance === 0n}
              onClick={() =>
                onChange(formatAmount(fractionOf(balance!, percent), decimals))
              }
              className="min-h-11 rounded-md border border-line px-3 py-2 text-xs font-medium text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
            >
              {percent === 100 ? "Max" : `${percent}%`}
            </button>
          ))}
        </div>
      </div>

      {error ? (
        <p id="contribute-error" role="alert" className="text-xs text-negative">
          {error}
        </p>
      ) : (
        usd > 0 && (
          <p className="text-xs text-muted">
            ≈{" "}
            {usd.toLocaleString("en-US", {
              style: "currency",
              currency: "USD",
              maximumFractionDigits: 0,
            })}
          </p>
        )
      )}
    </div>
  );
}
