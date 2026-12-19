import { describe, expect, it } from "vitest";
import { isBase58Address, sumTokenAccounts } from "@/lib/solanaAddress";

const VALID = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

describe("isBase58Address", () => {
  it("accepts a real address", () => {
    expect(isBase58Address(VALID)).toBe(true);
    expect(isBase58Address("So11111111111111111111111111111111111111112")).toBe(
      true,
    );
  });

  it("rejects the base58 characters Solana never uses", () => {
    // 0, O, I and l are excluded from the alphabet precisely because they are
    // easy to confuse with one another.
    expect(isBase58Address("0".repeat(43))).toBe(false);
    expect(isBase58Address("O".repeat(43))).toBe(false);
    expect(isBase58Address("I".repeat(43))).toBe(false);
    expect(isBase58Address("l".repeat(43))).toBe(false);
  });

  it("rejects anything the wrong length", () => {
    expect(isBase58Address("")).toBe(false);
    expect(isBase58Address("abc")).toBe(false);
    expect(isBase58Address("1".repeat(45))).toBe(false);
  });

  it("rejects attempts to smuggle something else through", () => {
    expect(isBase58Address("../../etc/passwd")).toBe(false);
    expect(isBase58Address("https://evil.example")).toBe(false);
    expect(isBase58Address(`${VALID}?x=1`)).toBe(false);
    expect(isBase58Address(`${VALID}\n`)).toBe(false);
  });
});

describe("sumTokenAccounts", () => {
  function account(amount: string) {
    return { account: { data: { parsed: { info: { tokenAmount: { amount } } } } } };
  }

  it("adds every account the wallet holds for one mint", () => {
    // A wallet can hold more than the associated account for a given mint;
    // the balance is all of them.
    expect(sumTokenAccounts([account("100"), account("250")])).toBe(350n);
  });

  it("is zero when there are no accounts", () => {
    expect(sumTokenAccounts([])).toBe(0n);
  });

  it("skips entries missing the amount rather than throwing", () => {
    expect(sumTokenAccounts([account("100"), { account: { data: {} } }])).toBe(
      100n,
    );
  });

  it("keeps full precision on amounts beyond what a double can hold", () => {
    expect(sumTokenAccounts([account("18446744073709551615")])).toBe(
      18_446_744_073_709_551_615n,
    );
  });
});
