import type { StoredBasket } from "../positions";
import { isStoredBasket, type BasketStore } from "./basketStore";

export const STORAGE_KEY = "damm-v2-baskets";

/** Bumped when the stored shape changes, so old data can be migrated. */
const VERSION = 1;

type Envelope = {
  version: number;
  owners: Record<string, StoredBasket[]>;
};

function emptyEnvelope(): Envelope {
  return { version: VERSION, owners: {} };
}

/**
 * Reads and validates the whole envelope.
 *
 * Anything unreadable is treated as absent rather than thrown: a user whose
 * stored data got corrupted should see an empty list and be able to carry on,
 * not a broken page. Individual malformed baskets are dropped and the rest
 * kept, because losing one is better than losing all of them.
 */
function read(storage: Storage): Envelope {
  let raw: string | null;
  try {
    raw = storage.getItem(STORAGE_KEY);
  } catch {
    return emptyEnvelope();
  }
  if (!raw) return emptyEnvelope();

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return emptyEnvelope();
  }

  if (typeof parsed !== "object" || parsed === null) return emptyEnvelope();
  const envelope = parsed as Record<string, unknown>;
  if (typeof envelope.owners !== "object" || envelope.owners === null) {
    return emptyEnvelope();
  }

  const owners: Record<string, StoredBasket[]> = {};
  for (const [owner, value] of Object.entries(
    envelope.owners as Record<string, unknown>,
  )) {
    if (!Array.isArray(value)) continue;
    owners[owner] = value.filter(isStoredBasket);
  }

  return { version: VERSION, owners };
}

function write(storage: Storage, envelope: Envelope): void {
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify(envelope));
  } catch (cause) {
    // Private browsing and a full quota both land here. Surfacing it beats
    // pretending the basket was saved.
    throw new Error(
      "Your basket could not be saved. Browser storage is full or unavailable.",
      { cause },
    );
  }
}

/**
 * Baskets kept in the browser.
 *
 * Positions themselves live on-chain and are unaffected by anything here;
 * what is stored is only the grouping. Losing it loses the labels, not the
 * money — which is why starting here rather than with a database is a
 * reasonable trade.
 */
export function createLocalBasketStore(storage: Storage): BasketStore {
  return {
    async list(owner) {
      return read(storage).owners[owner] ?? [];
    },

    async get(owner, id) {
      const all = read(storage).owners[owner] ?? [];
      return all.find((b) => b.id === id) ?? null;
    },

    async save(owner, basket) {
      const envelope = read(storage);
      const existing = envelope.owners[owner] ?? [];
      const index = existing.findIndex((b) => b.id === basket.id);
      if (index === -1) existing.push(basket);
      else existing[index] = basket;
      envelope.owners[owner] = existing;
      write(storage, envelope);
    },

    async remove(owner, id) {
      const envelope = read(storage);
      const existing = envelope.owners[owner];
      if (!existing) return;
      envelope.owners[owner] = existing.filter((b) => b.id !== id);
      write(storage, envelope);
    },
  };
}
