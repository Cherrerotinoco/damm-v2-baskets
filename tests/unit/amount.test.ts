import { describe, expect, it } from "vitest";
import {
  formatAmount,
  fractionOf,
  parseAmount,
  toUsd,
} from "@/lib/amount";

/**
 * Token amounts are integers in base units. Never floats: 0.1 + 0.2 is not 0.3
 * in binary, and a rounding error here is a rounding error in someone's money.
 */
describe("parseAmount", () => {
  it("reads a whole number at the token's decimals", () => {
    expect(parseAmount("1", 8)).toBe(100_000_000n);
    expect(parseAmount("12", 6)).toBe(12_000_000n);
  });

  it("reads a fraction without losing precision", () => {
    expect(parseAmount("0.00868", 9)).toBe(8_680_000n);
    expect(parseAmount("0.00000001", 8)).toBe(1n);
  });

  it("truncates below the token's precision rather than rounding up", () => {
    // Rounding up would let someone try to spend more than they hold.
    expect(parseAmount("0.123456789", 6)).toBe(123_456n);
  });

  it("accepts the forms people actually type", () => {
    expect(parseAmount(".5", 2)).toBe(50n);
    expect(parseAmount("5.", 2)).toBe(500n);
    expect(parseAmount("  1.25  ", 2)).toBe(125n);
  });

  it("rejects anything that is not a plain positive number", () => {
    for (const bad of ["", "abc", "-1", "1e5", "1,5", "1.2.3", "Infinity"]) {
      expect(parseAmount(bad, 6), bad).toBeNull();
    }
  });
});

describe("formatAmount", () => {
  it("renders base units back as a decimal string", () => {
    expect(formatAmount(100_000_000n, 8)).toBe("1");
    expect(formatAmount(8_680_000n, 9)).toBe("0.00868");
  });

  it("drops trailing zeros but keeps significant ones", () => {
    expect(formatAmount(1_500_000n, 6)).toBe("1.5");
    expect(formatAmount(1_000_000n, 6)).toBe("1");
    expect(formatAmount(1_050_000n, 6)).toBe("1.05");
  });

  it("shows zero as zero, not as an empty string", () => {
    expect(formatAmount(0n, 9)).toBe("0");
  });

  it("caps the fraction for display without changing the value", () => {
    expect(formatAmount(123_456_789n, 9, 4)).toBe("0.1234");
  });

  it("round-trips through parseAmount", () => {
    for (const raw of [1n, 999n, 8_680_000n, 123_456_789_012n]) {
      expect(parseAmount(formatAmount(raw, 9), 9)).toBe(raw);
    }
  });
});

describe("fractionOf", () => {
  it("takes a percentage of a balance in base units", () => {
    expect(fractionOf(1_000_000n, 25)).toBe(250_000n);
    expect(fractionOf(1_000_000n, 50)).toBe(500_000n);
    expect(fractionOf(1_000_000n, 100)).toBe(1_000_000n);
  });

  it("rounds down, so a percentage can never exceed the balance", () => {
    expect(fractionOf(7n, 50)).toBe(3n);
    expect(fractionOf(1n, 25)).toBe(0n);
  });

  it("handles a zero balance", () => {
    expect(fractionOf(0n, 50)).toBe(0n);
  });
});

describe("toUsd", () => {
  it("converts base units to a dollar figure at a unit price", () => {
    // 0.05 WBTC at $47,228.79
    expect(toUsd(5_000_000n, 8, 47_228.79)).toBeCloseTo(2361.44, 2);
  });

  it("is zero when the price is unknown", () => {
    expect(toUsd(5_000_000n, 8, 0)).toBe(0);
    expect(toUsd(5_000_000n, 8, null)).toBe(0);
  });

  it("is zero for a zero amount", () => {
    expect(toUsd(0n, 8, 47_228.79)).toBe(0);
  });
});
