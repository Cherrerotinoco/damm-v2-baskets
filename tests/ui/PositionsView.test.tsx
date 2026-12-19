import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectNoAxeViolations } from "./axe";
import type { BasketStore } from "@/lib/storage/basketStore";
import type { StoredBasket } from "@/lib/positions";

const PUBKEY = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";
const useWallet = vi.fn();

vi.mock("@jup-ag/wallet-adapter", () => ({
  useWallet: () => useWallet(),
  useUnifiedWalletContext: () => ({ setShowModal: vi.fn() }),
}));

import { PositionsView } from "@/components/PositionsView";

const SOL = { address: "So11111111111111111111111111111111111111112", symbol: "SOL", decimals: 9 };
const URMOM = { address: "43VfLarnC5dTSt6ubyeZCmS8YGKYLP4RxyBzd26y4zn2", symbol: "URMOM", decimals: 6 };
const EAR = { address: "EARxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxxx", symbol: "EAR", decimals: 6 };

function apiPosition(over: Record<string, unknown> = {}) {
  return {
    address: "pos-1",
    pool: "pool-urmom",
    nftMint: "",
    poolName: "URMOM-SOL",
    tokenX: URMOM,
    tokenY: SOL,
    valueUsd: 8.08,
    unclaimedFeesUsd: 0,
    depositedUsd: 10,
    claimedFeesUsd: 0,
    pnlUsd: -1.92,
    pnlPct: -19.2,
    createdAt: 1_759_314_963,
    withdrawablePct: 100,
    permanentlyLocked: false,
    coverage: "complete",
    held: true,
    ...over,
  };
}

function mockPositions(positions: Record<string, unknown>[]) {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      new Response(
        JSON.stringify({
          wallet: PUBKEY,
          summary: {
            positions: positions.length,
            valueUsd: 14.13,
            unclaimedFeesUsd: 0.00005,
            depositedUsd: 81.32,
            pnlUsd: -61.16,
            pnlPct: -75.21,
          },
          positions,
        }),
        { status: 200, headers: { "content-type": "application/json" } },
      ),
    ),
  );
}

function fakeStore(initial: StoredBasket[] = []): BasketStore & { saved: StoredBasket[] } {
  const saved = [...initial];
  return {
    saved,
    async list() {
      // A copy, like the real store: returning the internal array would let
      // a mutation go unnoticed by React.
      return [...saved];
    },
    async get(_owner, id) {
      return saved.find((b) => b.id === id) ?? null;
    },
    async save(_owner, basket) {
      const i = saved.findIndex((b) => b.id === basket.id);
      if (i === -1) saved.push(basket);
      else saved[i] = basket;
    },
    async remove(_owner, id) {
      const i = saved.findIndex((b) => b.id === id);
      if (i !== -1) saved.splice(i, 1);
    },
  };
}

beforeEach(() => {
  useWallet.mockReset();
  useWallet.mockReturnValue({
    connected: true,
    publicKey: { toBase58: () => PUBKEY },
  });
});

describe("PositionsView without a wallet", () => {
  it("asks for a wallet instead of showing an empty list", async () => {
    useWallet.mockReturnValue({ connected: false, publicKey: null });
    render(<PositionsView store={fakeStore()} />);
    expect(
      await screen.findByText(/connect a wallet to see your positions/i),
    ).toBeInTheDocument();
  });
});

describe("PositionsView", () => {
  it("summarises the wallet", async () => {
    mockPositions([apiPosition()]);
    render(<PositionsView store={fakeStore()} />);
    expect(await screen.findByText("$14")).toBeInTheDocument();
    expect(screen.getByText(/-75\.2%/)).toBeInTheDocument();
  });

  it("lists a position no basket claims as uncatalogued", async () => {
    mockPositions([apiPosition()]);
    render(<PositionsView store={fakeStore()} />);
    const section = await screen.findByRole("region", { name: /not in a basket/i });
    expect(within(section).getByText("URMOM-SOL")).toBeInTheDocument();
  });

  it("files a position under the basket that claims its pool", async () => {
    mockPositions([apiPosition()]);
    const store = fakeStore([
      {
        id: "b1",
        name: "My BTC basket",
        quoteMint: SOL.address,
        quoteSymbol: "SOL",
        createdAt: 1,
        legs: [
          { tokenAddress: URMOM.address, symbol: "URMOM", poolAddress: "pool-urmom", weightBps: 10_000 },
        ],
      },
    ]);
    render(<PositionsView store={store} />);
    const section = await screen.findByRole("region", { name: /My BTC basket/i });
    expect(within(section).getByText("URMOM-SOL")).toBeInTheDocument();
    expect(screen.queryByRole("region", { name: /not in a basket/i })).toBeNull();
  });

  it("says when a basket leg has no position behind it", async () => {
    mockPositions([apiPosition()]);
    const store = fakeStore([
      {
        id: "b1",
        name: "Half built",
        quoteMint: SOL.address,
        quoteSymbol: "SOL",
        createdAt: 1,
        legs: [
          { tokenAddress: URMOM.address, symbol: "URMOM", poolAddress: "pool-urmom", weightBps: 5_000 },
          { tokenAddress: EAR.address, symbol: "EAR", poolAddress: "pool-ear", weightBps: 5_000 },
        ],
      },
    ]);
    render(<PositionsView store={store} />);
    const section = await screen.findByRole("region", { name: /Half built/i });
    expect(within(section).getByText(/EAR/)).toBeInTheDocument();
    expect(within(section).getByText(/not opened/i)).toBeInTheDocument();
  });

  it("marks a position that cannot be withdrawn", async () => {
    mockPositions([
      apiPosition({ permanentlyLocked: true, withdrawablePct: 0 }),
    ]);
    render(<PositionsView store={fakeStore()} />);
    expect(await screen.findByText(/permanently locked/i)).toBeInTheDocument();
  });

  it("builds a basket from the positions you pick", async () => {
    const user = userEvent.setup();
    mockPositions([
      apiPosition(),
      apiPosition({ address: "pos-2", pool: "pool-ear", poolName: "EAR-SOL", tokenX: EAR }),
    ]);
    const store = fakeStore();
    render(<PositionsView store={store} />);

    await screen.findByRole("region", { name: /not in a basket/i });
    await user.click(screen.getByRole("checkbox", { name: /URMOM-SOL/ }));
    await user.click(screen.getByRole("checkbox", { name: /EAR-SOL/ }));
    await user.click(screen.getByRole("button", { name: /create a basket/i }));

    await waitFor(() => expect(store.saved).toHaveLength(1));
    expect(store.saved[0]!.legs.map((l) => l.symbol)).toEqual(["URMOM", "EAR"]);
    expect(store.saved[0]!.quoteSymbol).toBe("SOL");
  });

  it("will not build a basket from positions that share no asset", async () => {
    const user = userEvent.setup();
    mockPositions([
      apiPosition(),
      apiPosition({
        address: "pos-2",
        pool: "pool-x",
        poolName: "EAR-WBTC",
        tokenX: EAR,
        tokenY: { address: "3NZ9JMVBmGAqocybic2c7LQCJScmgsAZ6vQqTDzcqmJh", symbol: "WBTC", decimals: 8 },
      }),
    ]);
    const store = fakeStore();
    render(<PositionsView store={store} />);

    await screen.findByRole("region", { name: /not in a basket/i });
    await user.click(screen.getByRole("checkbox", { name: /URMOM-SOL/ }));
    await user.click(screen.getByRole("checkbox", { name: /EAR-WBTC/ }));

    expect(screen.getByRole("button", { name: /create a basket/i })).toBeDisabled();
    expect(screen.getByText(/share no common asset/i)).toBeInTheDocument();
    expect(store.saved).toHaveLength(0);
  });

  it("surfaces a failed load instead of showing nothing", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () =>
        new Response(JSON.stringify({ error: "indexer down" }), { status: 502 }),
      ),
    );
    render(<PositionsView store={fakeStore()} />);
    expect(await screen.findByRole("alert")).toHaveTextContent(/indexer down/i);
  });

  it("has no axe violations", async () => {
    mockPositions([apiPosition()]);
    const { container } = render(<PositionsView store={fakeStore()} />);
    await screen.findByRole("region", { name: /not in a basket/i });
    await expectNoAxeViolations(container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });
});


describe("managing a saved basket", () => {
  const BASKET: StoredBasket = {
    id: "b1",
    name: "My SOL basket",
    quoteMint: SOL.address,
    quoteSymbol: "SOL",
    createdAt: 1,
    legs: [
      { tokenAddress: URMOM.address, symbol: "URMOM", poolAddress: "pool-urmom", weightBps: 10_000 },
    ],
  };

  it("links to the builder to edit it", async () => {
    mockPositions([apiPosition()]);
    render(<PositionsView store={fakeStore([BASKET])} />);
    const section = await screen.findByRole("region", { name: /My SOL basket/i });
    expect(within(section).getByRole("link", { name: /edit/i })).toHaveAttribute(
      "href",
      "/?basket=b1",
    );
  });

  it("deletes it once, after asking", async () => {
    const user = userEvent.setup();
    mockPositions([apiPosition()]);
    const store = fakeStore([BASKET]);
    render(<PositionsView store={store} />);

    const section = await screen.findByRole("region", { name: /My SOL basket/i });
    await user.click(within(section).getByRole("button", { name: /delete/i }));
    // Deleting a grouping is cheap to redo but still a loss; it asks first.
    await user.click(screen.getByRole("button", { name: /confirm delete/i }));

    await waitFor(() => expect(store.saved).toHaveLength(0));
  });

  it("can be backed out of", async () => {
    const user = userEvent.setup();
    mockPositions([apiPosition()]);
    const store = fakeStore([BASKET]);
    render(<PositionsView store={store} />);

    const section = await screen.findByRole("region", { name: /My SOL basket/i });
    await user.click(within(section).getByRole("button", { name: /delete/i }));
    await user.click(screen.getByRole("button", { name: /keep it/i }));

    expect(store.saved).toHaveLength(1);
    expect(screen.queryByRole("button", { name: /confirm delete/i })).toBeNull();
  });

  it("returns the positions to uncatalogued after deleting", async () => {
    const user = userEvent.setup();
    mockPositions([apiPosition()]);
    const store = fakeStore([BASKET]);
    render(<PositionsView store={store} />);

    const section = await screen.findByRole("region", { name: /My SOL basket/i });
    await user.click(within(section).getByRole("button", { name: /delete/i }));
    await user.click(screen.getByRole("button", { name: /confirm delete/i }));

    expect(
      await screen.findByRole("region", { name: /not in a basket/i }),
    ).toBeInTheDocument();
  });
});


describe("basket performance", () => {
  const BASKET: StoredBasket = {
    id: "b1",
    name: "Perf basket",
    quoteMint: SOL.address,
    quoteSymbol: "SOL",
    createdAt: 1,
    legs: [
      { tokenAddress: URMOM.address, symbol: "URMOM", poolAddress: "pool-urmom", weightBps: 5_000 },
      { tokenAddress: EAR.address, symbol: "EAR", poolAddress: "pool-ear", weightBps: 5_000 },
    ],
  };

  function twoLegs() {
    return [
      apiPosition({ depositedUsd: 100, valueUsd: 150, claimedFeesUsd: 4, unclaimedFeesUsd: 1 }),
      apiPosition({
        address: "pos-2",
        pool: "pool-ear",
        poolName: "EAR-SOL",
        tokenX: EAR,
        depositedUsd: 100,
        valueUsd: 50,
        claimedFeesUsd: 2,
        unclaimedFeesUsd: 0,
      }),
    ];
  }

  it("shows what went in against what is there now", async () => {
    // Deposited 100+100, worth 150+70 now, so the two figures must differ or
    // the assertion proves nothing.
    mockPositions([
      apiPosition({ depositedUsd: 100, valueUsd: 150 }),
      apiPosition({
        address: "pos-2",
        pool: "pool-ear",
        poolName: "EAR-SOL",
        tokenX: EAR,
        depositedUsd: 100,
        valueUsd: 70,
      }),
    ]);
    render(<PositionsView store={fakeStore([BASKET])} />);
    const section = await screen.findByRole("region", { name: /Perf basket/i });
    expect(within(section).getByText("$200")).toBeInTheDocument();
    expect(within(section).getByText("$220")).toBeInTheDocument();
    expect(within(section).getByText(/\+\$20 \(10\.0%\)/)).toBeInTheDocument();
  });

  it("separates fees taken from fees still owed", async () => {
    mockPositions(twoLegs());
    render(<PositionsView store={fakeStore([BASKET])} />);
    const section = await screen.findByRole("region", { name: /Perf basket/i });
    expect(within(section).getByText(/\$6 claimed/i)).toBeInTheDocument();
    expect(within(section).getByText(/\$1 unclaimed/i)).toBeInTheDocument();
  });

  it("shows how far each leg has drifted from its target", async () => {
    mockPositions(twoLegs());
    render(<PositionsView store={fakeStore([BASKET])} />);
    const section = await screen.findByRole("region", { name: /Perf basket/i });
    // 150 of 200 is 75% against a 50% target.
    expect(within(section).getByText(/75% now, 50% target/i)).toBeInTheDocument();
    expect(within(section).getByText(/25% now, 50% target/i)).toBeInTheDocument();
  });

  it("never advertises a rate of return", async () => {
    mockPositions(twoLegs());
    const { container } = render(<PositionsView store={fakeStore([BASKET])} />);
    await screen.findByRole("region", { name: /Perf basket/i });
    expect(container.textContent?.toLowerCase()).not.toMatch(/\bapr\b|\bapy\b|annualis|annualiz/);
  });

  it("warns when the cost basis is incomplete", async () => {
    mockPositions([
      apiPosition({ coverage: "partial" }),
      apiPosition({ address: "pos-2", pool: "pool-ear", poolName: "EAR-SOL", tokenX: EAR }),
    ]);
    render(<PositionsView store={fakeStore([BASKET])} />);
    const section = await screen.findByRole("region", { name: /Perf basket/i });
    expect(within(section).getByText(/cost basis/i)).toBeInTheDocument();
  });

  it("says how much of the basket cannot be moved", async () => {
    mockPositions([
      apiPosition({ valueUsd: 100 }),
      apiPosition({
        address: "pos-2",
        pool: "pool-ear",
        poolName: "EAR-SOL",
        tokenX: EAR,
        valueUsd: 100,
        permanentlyLocked: true,
      }),
    ]);
    render(<PositionsView store={fakeStore([BASKET])} />);
    const section = await screen.findByRole("region", { name: /Perf basket/i });
    expect(within(section).getByText(/50% of this basket cannot be withdrawn/i))
      .toBeInTheDocument();
  });
});


describe("per-position chart", () => {
  it("is not fetched until asked for", async () => {
    mockPositions([apiPosition()]);
    render(<PositionsView store={fakeStore()} />);
    await screen.findByRole("region", { name: /not in a basket/i });
    const calls = (globalThis.fetch as ReturnType<typeof vi.fn>).mock.calls;
    expect(calls.some(([url]) => String(url).includes("/api/ohlcv"))).toBe(false);
  });

  it("loads the pool's price history on request", async () => {
    const user = userEvent.setup();
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: RequestInfo | URL) => {
        if (String(url).includes("/api/ohlcv")) {
          return new Response(
            JSON.stringify({
              pool: "pool-urmom",
              timeframe: "24h",
              reachesOpening: true,
              candles: [
                { t: 1_797_000_000, close: 1, volume: 0 },
                { t: 1_797_086_400, close: 2, volume: 0 },
              ],
            }),
            { status: 200, headers: { "content-type": "application/json" } },
          );
        }
        return new Response(
          JSON.stringify({
            wallet: PUBKEY,
            summary: {
              positions: 1,
              valueUsd: 8,
              unclaimedFeesUsd: 0,
              depositedUsd: 10,
              pnlUsd: -2,
              pnlPct: -20,
            },
            positions: [apiPosition()],
          }),
          { status: 200, headers: { "content-type": "application/json" } },
        );
      }),
    );

    render(<PositionsView store={fakeStore()} />);
    await screen.findByRole("region", { name: /not in a basket/i });
    await user.click(screen.getByRole("button", { name: /chart for URMOM-SOL/i }));

    expect(await screen.findByText(/URMOM-SOL price/i)).toBeInTheDocument();
  });
});
