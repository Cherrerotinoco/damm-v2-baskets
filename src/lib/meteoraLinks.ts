/**
 * Deep links into Meteora's own app.
 *
 * This product is an aggregation layer: the positions it helps open belong to
 * the user's wallet and are visible on Meteora like any other. Linking out is
 * not a courtesy, it is the proof that nothing is held here.
 */
const METEORA = "https://app.meteora.ag";

/** Base58 without the ambiguous characters Solana addresses never use. */
const BASE58 = /^[1-9A-HJ-NP-Za-km-z]{32,44}$/;

/**
 * Link to a DAMM v2 pool page.
 *
 * Addresses come from an external API, so they are validated before being
 * interpolated into a URL rather than trusted.
 */
export function poolUrl(poolAddress: string): string {
  if (!BASE58.test(poolAddress)) {
    throw new Error(`not a valid pool address: ${JSON.stringify(poolAddress)}`);
  }
  return `${METEORA}/dammv2/${poolAddress}`;
}

/** The connected wallet's positions, as Meteora itself reports them. */
export function portfolioUrl(): string {
  return `${METEORA}/portfolio`;
}

/**
 * Same as poolUrl, but returns null instead of throwing.
 *
 * Pool addresses arrive from an external API. One malformed entry should drop
 * a single link, not take the whole token list down with it.
 */
export function safePoolUrl(poolAddress: string): string | null {
  try {
    return poolUrl(poolAddress);
  } catch {
    return null;
  }
}
