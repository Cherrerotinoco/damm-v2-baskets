import { beforeEach, describe, expect, it, vi } from "vitest";
import { fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectNoAxeViolations } from "./axe";
import { mockPoolsFetch } from "./fixtures";
import type { BasketStore } from "@/lib/storage/basketStore";
import type { StoredBasket } from "@/lib/positions";

const PUBKEY = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const useWallet = vi.fn();

vi.mock("@jup-ag/wallet-adapter", () => ({
  useWallet: () => useWallet(),
  useUnifiedWalletContext: () => ({ setShowModal: vi.fn() }),
}));

import { BasketBuilder } from "@/components/BasketBuilder";

function fakeStore(): BasketStore & { saved: StoredBasket[] } {
  const saved: StoredBasket[] = [];
  return {
    saved,
    async list() {
      // A copy, like the real store: returning the internal array would let
      // a mutation go unnoticed by React.
      return [...saved];
    },
    async get(_o, id) {
      return saved.find((b) => b.id === id) ?? null;
    },
    async save(_o, basket) {
      const i = saved.findIndex((b) => b.id === basket.id);
      if (i === -1) saved.push(basket);
      else saved[i] = basket;
    },
    async remove(_o, id) {
      const i = saved.findIndex((b) => b.id === id);
      if (i !== -1) saved.splice(i, 1);
    },
  };
}

beforeEach(() => {
  vi.stubGlobal("fetch", vi.fn(mockPoolsFetch()));
  useWallet.mockReset();
  useWallet.mockReturnValue({
    connected: true,
    publicKey: { toBase58: () => PUBKEY },
  });
});

async function renderLoaded(store?: BasketStore, basketId?: string) {
  const result = render(<BasketBuilder store={store} basketId={basketId} />);
  await screen.findByText(/tokens have a DAMM v2 pool/i);
  return result;
}

const SAVED: StoredBasket = {
  id: "saved-1",
  name: "Sats meta",
  quoteMint: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh",
  quoteSymbol: "WBTC",
  createdAt: 1_700_000_000_000,
  legs: [
    {
      tokenAddress: "AAA111",
      symbol: "ETCHY",
      poolAddress: "GXDY5bnnkzWsNrQX15faXe1pGDuxp5bGRU4fXKoNfPiQ",
      weightBps: 7_000,
    },
    {
      tokenAddress: "BBB222",
      symbol: "BCAT",
      poolAddress: "AmwBErg7v39CRnwYirbG5Ssy7Ps3qHo6nA9ttmsZmfDm",
      weightBps: 3_000,
    },
  ],
};

describe("BasketBuilder accessibility", () => {
  it("has no axe violations when loaded", async () => {
    const { container } = await renderLoaded();
    // jsdom has no layout, so geometry rules cannot run here; a real browser
    // covers them in scripts/audit.mjs.
    await expectNoAxeViolations(container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });

  it("has no axe violations once tokens are selected", async () => {
    const user = userEvent.setup();
    const { container } = await renderLoaded();
    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    await user.click(screen.getByRole("checkbox", { name: /BCAT/ }));
    await expectNoAxeViolations(container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });

  it("exposes each token toggle as a checkbox named after its token", async () => {
    await renderLoaded();
    const etchy = screen.getByRole("checkbox", { name: /ETCHY/ });
    expect(etchy).toHaveAttribute("aria-checked", "false");
  });

  it("reflects selection state on the toggle, not only in colour", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const etchy = screen.getByRole("checkbox", { name: /ETCHY/ });
    await user.click(etchy);
    expect(etchy).toHaveAttribute("aria-checked", "true");
  });

  it("groups the quote assets as a named radio group", async () => {
    await renderLoaded();
    const group = screen.getByRole("radiogroup", { name: /denominated in/i });
    expect(within(group).getAllByRole("radio")).toHaveLength(4);
    expect(within(group).getByRole("radio", { name: "WBTC" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("gives every weight slider a name that says which token it controls", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    expect(screen.getByRole("slider", { name: /ETCHY weight/i })).toBeInTheDocument();
  });

  it("labels the contribution field with the asset being contributed", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    expect(
      screen.getByRole("textbox", { name: /amount of WBTC to contribute/i }),
    ).toBeInTheDocument();
  });

  it("labels the token search field", async () => {
    await renderLoaded();
    expect(screen.getByRole("searchbox", { name: /search tokens/i })).toBeInTheDocument();
  });

  it("announces the result count to screen readers", async () => {
    await renderLoaded();
    const status = screen.getByRole("status");
    expect(status).toHaveTextContent(/2 tokens have a DAMM v2 pool/i);
  });

  it("announces risk warnings politely as they appear", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await user.click(screen.getByRole("checkbox", { name: /BCAT/ }));

    // Deliberately polite, not assertive. The warnings recompute on every
    // slider movement and every keystroke in the deposit field; role="alert"
    // would interrupt a screen-reader user continuously while they drag.
    const regions = await screen.findAllByRole("status");
    const warnings = regions.find((r) => /no 24h volume/i.test(r.textContent ?? ""));
    expect(warnings).toBeDefined();
    expect(warnings).toHaveAttribute("aria-live", "polite");
  });

  it("announces a failed load assertively", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: "upstream exploded" }), { status: 502 }),
      ),
    );
    render(<BasketBuilder />);
    // A failure the user cannot otherwise detect does warrant interrupting.
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent(/upstream exploded/i);
  });
});

describe("BasketBuilder behaviour", () => {
  it("starts with an empty basket", async () => {
    await renderLoaded();
    expect(screen.getByText(/add tokens to see what you would be exposed to/i))
      .toBeInTheDocument();
  });

  it("splits weights evenly and keeps them at 100%", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    await user.click(screen.getByRole("checkbox", { name: /BCAT/ }));
    expect(screen.getByText(/weights total 100%/i)).toBeInTheDocument();
  });

  it("removes a token when its toggle is clicked again", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    const etchy = screen.getByRole("checkbox", { name: /ETCHY/ });
    await user.click(etchy);
    await user.click(etchy);
    expect(screen.getByText(/add tokens to see what you would be exposed to/i))
      .toBeInTheDocument();
  });

  it("warns when the allocation is a large share of the pool", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await user.click(screen.getByRole("checkbox", { name: /BCAT/ }));
    // BCAT's pool holds $23,737. At $100k per unit, 0.1 is $10,000 — over 20%.
    await user.type(
      screen.getByRole("textbox", { name: /amount of WBTC to contribute/i }),
      "0.1",
    );
    expect(await screen.findByText(/you are the market/i)).toBeInTheDocument();
  });
});

describe("verifiability on Meteora", () => {
  it("links every listed token to its pool on Meteora", async () => {
    await renderLoaded();
    const link = screen.getByRole("link", { name: /ETCHY-WBTC on Meteora/i });
    expect(link).toHaveAttribute(
      "href",
      "https://app.meteora.ag/dammv2/GXDY5bnnkzWsNrQX15faXe1pGDuxp5bGRU4fXKoNfPiQ",
    );
    expect(link).toHaveAttribute("target", "_blank");
    expect(link).toHaveAttribute("rel", expect.stringContaining("noopener"));
  });

  it("explains that positions live in the user's own wallet", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    expect(screen.getByText(/your own wallet/i)).toBeInTheDocument();
  });
});

describe("TVL floor", () => {
  it("offers a labelled minimum-depth control", async () => {
    await renderLoaded();
    expect(
      screen.getByRole("combobox", { name: /minimum pool depth/i }),
    ).toBeInTheDocument();
  });

  it("starts at $10k and says so in the results line", async () => {
    await renderLoaded();
    const status = screen.getByText(/tokens have a DAMM v2 pool/i);
    expect(status).toHaveTextContent(/\$10k/);
  });

  it("hides pools below the chosen floor", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    // BCAT's pool holds $23,737, ETCHY's $195,758.
    expect(screen.getByRole("checkbox", { name: /BCAT/ })).toBeInTheDocument();
    await user.selectOptions(
      screen.getByRole("combobox", { name: /minimum pool depth/i }),
      "50000",
    );
    expect(screen.queryByRole("checkbox", { name: /BCAT/ })).toBeNull();
    expect(screen.getByRole("checkbox", { name: /ETCHY/ })).toBeInTheDocument();
  });

  it("shows everything when the floor is removed", async () => {
    const user = userEvent.setup();
    await renderLoaded();
    await user.selectOptions(
      screen.getByRole("combobox", { name: /minimum pool depth/i }),
      "0",
    );
    expect(screen.getByRole("checkbox", { name: /BCAT/ })).toBeInTheDocument();
  });
});


describe("saving a basket", () => {
  it("offers nothing to save until tokens are picked", async () => {
    await renderLoaded();
    expect(screen.queryByRole("button", { name: /save basket/i })).toBeNull();
  });

  it("saves the configured basket against the connected wallet", async () => {
    const user = userEvent.setup();
    const store = fakeStore();
    await renderLoaded(store);

    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    await user.click(screen.getByRole("checkbox", { name: /BCAT/ }));
    await user.type(screen.getByRole("textbox", { name: /basket name/i }), "Sats meta");
    await user.click(screen.getByRole("button", { name: /save basket/i }));

    await waitFor(() => expect(store.saved).toHaveLength(1));
    const saved = store.saved[0]!;
    expect(saved.name).toBe("Sats meta");
    expect(saved.quoteSymbol).toBe("WBTC");
    expect(saved.legs.map((l) => l.symbol)).toEqual(["ETCHY", "BCAT"]);
    expect(saved.legs.map((l) => l.poolAddress)).toEqual([
      "GXDY5bnnkzWsNrQX15faXe1pGDuxp5bGRU4fXKoNfPiQ",
      "AmwBErg7v39CRnwYirbG5Ssy7Ps3qHo6nA9ttmsZmfDm",
    ]);
  });

  it("keeps the weights the user set", async () => {
    const user = userEvent.setup();
    const store = fakeStore();
    await renderLoaded(store);

    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    await user.type(screen.getByRole("textbox", { name: /basket name/i }), "One leg");
    await user.click(screen.getByRole("button", { name: /save basket/i }));

    await waitFor(() => expect(store.saved).toHaveLength(1));
    expect(store.saved[0]!.legs[0]!.weightBps).toBe(10_000);
  });

  it("will not save weights that do not add up", async () => {
    const user = userEvent.setup();
    const store = fakeStore();
    await renderLoaded(store);

    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    await user.type(screen.getByRole("textbox", { name: /basket name/i }), "Broken");

    // A basket whose legs sum to 60% describes something that cannot be
    // deployed as written. Driven with fireEvent because jsdom does not
    // implement selection on a range input, which user-event's keyboard
    // handling relies on.
    fireEvent.change(screen.getByRole("slider", { name: /ETCHY weight/i }), {
      target: { value: "6000" },
    });

    expect(screen.getByRole("button", { name: /save basket/i })).toBeDisabled();
    expect(store.saved).toHaveLength(0);
  });

  it("asks for a wallet instead of saving nowhere", async () => {
    const user = userEvent.setup();
    useWallet.mockReturnValue({ connected: false, publicKey: null });
    const store = fakeStore();
    await renderLoaded(store);

    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    expect(screen.getByRole("button", { name: /save basket/i })).toBeDisabled();
    expect(screen.getByText(/connect a wallet to save/i)).toBeInTheDocument();
  });

  it("confirms the save and points at the positions page", async () => {
    const user = userEvent.setup();
    const store = fakeStore();
    await renderLoaded(store);

    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    await user.type(screen.getByRole("textbox", { name: /basket name/i }), "Saved one");
    await user.click(screen.getByRole("button", { name: /save basket/i }));

    const status = await screen.findByText(/saved/i);
    expect(status).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /your positions/i })).toHaveAttribute(
      "href",
      "/positions",
    );
  });

  it("says so when storage refuses the write", async () => {
    const user = userEvent.setup();
    const store = fakeStore();
    store.save = async () => {
      throw new Error("Your basket could not be saved. Browser storage is full.");
    };
    await renderLoaded(store);

    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    await user.type(screen.getByRole("textbox", { name: /basket name/i }), "Doomed");
    await user.click(screen.getByRole("button", { name: /save basket/i }));

    expect(await screen.findByRole("alert")).toHaveTextContent(/could not be saved/i);
  });
});


describe("editing a saved basket", () => {
  function storeWith(basket: StoredBasket) {
    const store = fakeStore();
    store.saved.push(basket);
    return store;
  }

  it("loads the saved legs and their weights", async () => {
    const store = storeWith(SAVED);
    await renderLoaded(store, "saved-1");

    await waitFor(() =>
      expect(screen.getByRole("slider", { name: /ETCHY weight/i })).toHaveValue(
        "7000",
      ),
    );
    expect(screen.getByRole("slider", { name: /BCAT weight/i })).toHaveValue("3000");
    expect(screen.getByRole("checkbox", { name: /ETCHY/ })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("prefills the name and says it is editing", async () => {
    const store = storeWith(SAVED);
    await renderLoaded(store, "saved-1");

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /basket name/i })).toHaveValue(
        "Sats meta",
      ),
    );
    expect(
      screen.getByRole("button", { name: /update basket/i }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: /^save basket$/i })).toBeNull();
  });

  it("replaces the basket instead of saving a second copy", async () => {
    const user = userEvent.setup();
    const store = storeWith(SAVED);
    await renderLoaded(store, "saved-1");

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /basket name/i })).toHaveValue(
        "Sats meta",
      ),
    );
    await user.clear(screen.getByRole("textbox", { name: /basket name/i }));
    await user.type(screen.getByRole("textbox", { name: /basket name/i }), "Renamed");
    await user.click(screen.getByRole("button", { name: /update basket/i }));

    await waitFor(() => expect(store.saved[0]!.name).toBe("Renamed"));
    expect(store.saved).toHaveLength(1);
    expect(store.saved[0]!.id).toBe("saved-1");
  });

  it("keeps the original creation time", async () => {
    const user = userEvent.setup();
    const store = storeWith(SAVED);
    await renderLoaded(store, "saved-1");

    await waitFor(() =>
      expect(screen.getByRole("textbox", { name: /basket name/i })).toHaveValue(
        "Sats meta",
      ),
    );
    await user.click(screen.getByRole("button", { name: /update basket/i }));

    await waitFor(() => expect(store.saved).toHaveLength(1));
    expect(store.saved[0]!.createdAt).toBe(1_700_000_000_000);
  });

  it("selects the asset the basket is denominated in", async () => {
    const store = storeWith({ ...SAVED, quoteMint: "So11111111111111111111111111111111111111112", quoteSymbol: "SOL" });
    await renderLoaded(store, "saved-1");

    await waitFor(() =>
      expect(screen.getByRole("radio", { name: "SOL" })).toHaveAttribute(
        "aria-checked",
        "true",
      ),
    );
  });

  it("falls back to a new basket when the id is unknown", async () => {
    const user = userEvent.setup();
    const store = storeWith(SAVED);
    await renderLoaded(store, "does-not-exist");
    // The save panel only exists once something is in the basket.
    await user.click(screen.getByRole("checkbox", { name: /ETCHY/ }));
    expect(
      screen.getByRole("button", { name: /^save basket$/i }),
    ).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: /basket name/i })).toHaveValue("");
  });
});
