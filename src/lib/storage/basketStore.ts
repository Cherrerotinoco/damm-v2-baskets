import type { StoredBasket } from "../positions";

/**
 * Where a wallet's baskets live.
 *
 * Deliberately asynchronous even though the only implementation today is
 * localStorage, which is synchronous. A database or an API sits behind a
 * network call; if this interface were synchronous now, swapping in that
 * implementation later would mean changing every caller instead of one line
 * of wiring.
 *
 * Every method is scoped by `owner`, the wallet's base58 address, for the
 * same reason: a server implementation will key rows by owner and authorise
 * against it, so callers should already be passing it.
 */
export interface BasketStore {
  list(owner: string): Promise<StoredBasket[]>;
  get(owner: string, id: string): Promise<StoredBasket | null>;
  /** Inserts, or replaces the basket with the same id. */
  save(owner: string, basket: StoredBasket): Promise<void>;
  remove(owner: string, id: string): Promise<void>;
}

/**
 * Validates anything claiming to be a stored basket.
 *
 * Needed for localStorage, which any script on the origin can write and which
 * outlives every deploy. A server implementation will need the same check on
 * the way in, so it lives with the interface rather than with one backend.
 */
export function isStoredBasket(value: unknown): value is StoredBasket {
  if (typeof value !== "object" || value === null) return false;
  const b = value as Record<string, unknown>;
  return (
    typeof b.id === "string" &&
    typeof b.name === "string" &&
    typeof b.quoteMint === "string" &&
    typeof b.quoteSymbol === "string" &&
    typeof b.createdAt === "number" &&
    Array.isArray(b.legs) &&
    b.legs.every((leg) => {
      if (typeof leg !== "object" || leg === null) return false;
      const l = leg as Record<string, unknown>;
      return (
        typeof l.tokenAddress === "string" &&
        typeof l.symbol === "string" &&
        typeof l.poolAddress === "string" &&
        typeof l.weightBps === "number"
      );
    })
  );
}
