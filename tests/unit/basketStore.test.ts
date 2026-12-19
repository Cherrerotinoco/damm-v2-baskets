import { beforeEach, describe, expect, it } from "vitest";
import { createLocalBasketStore, STORAGE_KEY } from "@/lib/storage/localBasketStore";
import type { BasketStore } from "@/lib/storage/basketStore";
import type { StoredBasket } from "@/lib/positions";

const OWNER = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const OTHER = "3mpTM845pEnwcwz9J79BphZAxv12xAsSgAe4QfBZosmz";

/** Minimal in-memory stand-in for the Storage interface. */
function fakeStorage(): Storage {
  const map = new Map<string, string>();
  return {
    get length() {
      return map.size;
    },
    clear: () => map.clear(),
    getItem: (k) => map.get(k) ?? null,
    key: (i) => [...map.keys()][i] ?? null,
    removeItem: (k) => void map.delete(k),
    setItem: (k, v) => void map.set(k, v),
  };
}

function basket(id: string, name = `Basket ${id}`): StoredBasket {
  return {
    id,
    name,
    quoteMint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
    quoteSymbol: "WBTC",
    createdAt: 1_700_000_000_000,
    legs: [
      {
        tokenAddress: "AAA",
        symbol: "ETCHY",
        poolAddress: "GXDY5bnnkzWsNrQX15faXe1pGDuxp5bGRU4fXKoNfPiQ",
        weightBps: 10_000,
      },
    ],
  };
}

describe("localBasketStore", () => {
  let storage: Storage;
  let store: BasketStore;

  beforeEach(() => {
    storage = fakeStorage();
    store = createLocalBasketStore(storage);
  });

  it("returns nothing for a wallet that has saved nothing", async () => {
    expect(await store.list(OWNER)).toEqual([]);
  });

  it("round-trips a basket", async () => {
    await store.save(OWNER, basket("b1"));
    expect(await store.list(OWNER)).toEqual([basket("b1")]);
  });

  it("keeps each wallet's baskets to itself", async () => {
    await store.save(OWNER, basket("b1"));
    await store.save(OTHER, basket("b2"));
    expect((await store.list(OWNER)).map((b) => b.id)).toEqual(["b1"]);
    expect((await store.list(OTHER)).map((b) => b.id)).toEqual(["b2"]);
  });

  it("replaces a basket saved again under the same id", async () => {
    await store.save(OWNER, basket("b1", "First"));
    await store.save(OWNER, basket("b1", "Renamed"));
    const all = await store.list(OWNER);
    expect(all).toHaveLength(1);
    expect(all[0]!.name).toBe("Renamed");
  });

  it("removes a basket", async () => {
    await store.save(OWNER, basket("b1"));
    await store.save(OWNER, basket("b2"));
    await store.remove(OWNER, "b1");
    expect((await store.list(OWNER)).map((b) => b.id)).toEqual(["b2"]);
  });

  it("ignores removing something that is not there", async () => {
    await expect(store.remove(OWNER, "ghost")).resolves.toBeUndefined();
  });

  it("reads one basket by id", async () => {
    await store.save(OWNER, basket("b1"));
    expect((await store.get(OWNER, "b1"))?.name).toBe("Basket b1");
    expect(await store.get(OWNER, "nope")).toBeNull();
  });
});

describe("localBasketStore resilience", () => {
  // localStorage is writable by anything running on the origin, and survives
  // deploys. Whatever comes back out has to be treated as untrusted input.
  let storage: Storage;
  let store: BasketStore;

  beforeEach(() => {
    storage = fakeStorage();
    store = createLocalBasketStore(storage);
  });

  it("survives contents that are not JSON", async () => {
    storage.setItem(STORAGE_KEY, "{not json");
    expect(await store.list(OWNER)).toEqual([]);
  });

  it("survives JSON of the wrong shape", async () => {
    storage.setItem(STORAGE_KEY, JSON.stringify({ version: 1, owners: "nope" }));
    expect(await store.list(OWNER)).toEqual([]);
  });

  it("drops individual entries that are malformed, keeping the good ones", async () => {
    storage.setItem(
      STORAGE_KEY,
      JSON.stringify({
        version: 1,
        owners: {
          [OWNER]: [basket("good"), { id: "bad" }, null, 42],
        },
      }),
    );
    const all = await store.list(OWNER);
    expect(all.map((b) => b.id)).toEqual(["good"]);
  });

  it("does not throw when storage refuses to write", async () => {
    // Safari in private mode, or a full quota.
    const failing: Storage = {
      ...fakeStorage(),
      setItem: () => {
        throw new DOMException("QuotaExceededError");
      },
    };
    const brittle = createLocalBasketStore(failing);
    await expect(brittle.save(OWNER, basket("b1"))).rejects.toThrow(
      /could not be saved/i,
    );
  });

  it("writes a version, so stored data can be migrated later", async () => {
    await store.save(OWNER, basket("b1"));
    const raw = JSON.parse(storage.getItem(STORAGE_KEY)!);
    expect(raw.version).toBe(1);
  });
});
