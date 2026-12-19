/**
 * Token amount arithmetic.
 *
 * Amounts are bigint base units throughout — never floats. A token with 9
 * decimals cannot be represented exactly in a double, and a rounding error in
 * a deposit is a rounding error in someone's money. Floats appear only at the
 * very edge, for a USD figure shown on screen.
 */

const PLAIN_DECIMAL = /^(\d+(\.\d*)?|\.\d+)$/;

/**
 * Parses what a person typed into base units.
 *
 * Returns null for anything that is not a plain positive decimal: no
 * exponents, no thousands separators, no negatives. Digits below the token's
 * precision are truncated, never rounded up, so a parsed amount can never
 * exceed what was typed.
 */
export function parseAmount(input: string, decimals: number): bigint | null {
  const text = input.trim();
  if (!PLAIN_DECIMAL.test(text)) return null;

  const [whole = "", fraction = ""] = text.split(".");
  const padded = fraction.padEnd(decimals, "0").slice(0, decimals);
  return BigInt(`${whole || "0"}${padded || ""}`.replace(/^$/, "0"));
}

/**
 * Renders base units as a decimal string, with trailing zeros removed.
 * `maxFractionDigits` shortens the display only; it does not change a value.
 */
export function formatAmount(
  amount: bigint,
  decimals: number,
  maxFractionDigits = decimals,
): string {
  const negative = amount < 0n;
  const digits = (negative ? -amount : amount).toString().padStart(decimals + 1, "0");
  const whole = digits.slice(0, digits.length - decimals);
  const fraction = digits
    .slice(digits.length - decimals)
    .slice(0, maxFractionDigits)
    .replace(/0+$/, "");
  return `${negative ? "-" : ""}${whole}${fraction ? `.${fraction}` : ""}`;
}

/**
 * A percentage of a balance, rounded down.
 *
 * Down matters: a "50%" button that rounds up would propose spending more
 * than the wallet holds, and the transaction would fail at signing.
 */
export function fractionOf(balance: bigint, percent: number): bigint {
  if (balance <= 0n) return 0n;
  return (balance * BigInt(Math.round(percent))) / 100n;
}

/** Dollar value of an amount. Display only. */
export function toUsd(
  amount: bigint,
  decimals: number,
  unitPrice: number | null | undefined,
): number {
  if (!unitPrice || amount === 0n) return 0;
  return Number(formatAmount(amount, decimals)) * unitPrice;
}
