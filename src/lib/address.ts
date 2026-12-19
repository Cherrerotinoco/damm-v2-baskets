/**
 * Shortens a base58 address for display, keeping both ends.
 *
 * The ends are what people actually compare when checking they are on the
 * right wallet, so never truncate one side only. The full address still goes
 * to assistive technology — see ConnectWallet.
 */
export function shortenAddress(
  address: string | null | undefined,
  chars = 4,
): string {
  if (!address) return "";
  if (address.length <= chars * 2) return address;
  return `${address.slice(0, chars)}…${address.slice(-chars)}`;
}
