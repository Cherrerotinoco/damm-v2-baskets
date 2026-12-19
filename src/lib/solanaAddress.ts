/**
 * Base58 as Solana uses it: 0, O, I and l are excluded from the alphabet
 * because they are easy to confuse with one another.
 */
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Whether a string could be a Solana address.
 *
 * Used to check values arriving from a query string before they reach an RPC
 * call. It proves the shape, not that the account exists.
 */
export function isBase58Address(value: unknown): value is string {
  return typeof value === "string" && BASE58.test(value);
}

type ParsedTokenAccount = {
  account: {
    data?: {
      parsed?: { info?: { tokenAmount?: { amount?: string } } };
    };
  };
};

/**
 * Total base units across every token account for one mint.
 *
 * A wallet can hold more than the associated token account for a given mint,
 * so the balance is their sum. Amounts stay bigint: a u64 does not fit in a
 * double, and quietly losing precision on someone's balance is not an option.
 */
export function sumTokenAccounts(accounts: ParsedTokenAccount[]): bigint {
  return accounts.reduce((total, { account }) => {
    const raw = account?.data?.parsed?.info?.tokenAmount?.amount;
    return total + (raw ? BigInt(raw) : 0n);
  }, 0n);
}
