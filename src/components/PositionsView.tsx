"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useWallet } from "@jup-ag/wallet-adapter";
import { reconcile, type ReconciledBasket, type StoredBasket } from "@/lib/positions";
import type { EnrichedPosition, WalletSummary } from "@/lib/walletPositions";
import { basketFromPositions, inferQuote } from "@/lib/basketFromPositions";
import type { BasketStore } from "@/lib/storage/basketStore";
import { createLocalBasketStore } from "@/lib/storage/localBasketStore";
import { safePoolUrl } from "@/lib/meteoraLinks";
import { usd, pct } from "@/lib/format";
import { analyseBasket } from "@/lib/analytics";
import { PoolPriceChart, type Candle } from "@/components/PoolPriceChart";
import { BasketChart, type BasketChartLeg } from "@/components/BasketChart";

type ApiRow = Omit<EnrichedPosition, "unlockedLiquidity"> & { held: boolean };

function PositionRow({
  position,
  selectable,
  selected,
  onToggle,
}: {
  position: EnrichedPosition;
  selectable?: boolean;
  selected?: boolean;
  onToggle?: () => void;
}) {
  const href = safePoolUrl(position.pool);
  return (
    <li className="text-sm">
      <div className="flex items-center gap-3 px-5 py-3">
      {selectable && (
        <button
          type="button"
          role="checkbox"
          aria-checked={!!selected}
          aria-label={position.poolName}
          onClick={onToggle}
          className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md border focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
            selected ? "border-brand bg-brand text-white" : "border-line text-muted"
          }`}
        >
          <span aria-hidden="true">{selected ? "✓" : "+"}</span>
        </button>
      )}
      <div className="min-w-0 flex-1">
        <div className="flex min-w-0 items-baseline gap-2">
          <span className="truncate font-medium text-ink">{position.poolName}</span>
          {position.permanentlyLocked && (
            <span className="shrink-0 rounded bg-caution-soft px-1.5 py-0.5 text-[10px] font-medium text-caution">
              permanently locked
            </span>
          )}
          {!position.permanentlyLocked && position.withdrawablePct < 100 && (
            <span className="shrink-0 rounded bg-caution-soft px-1.5 py-0.5 text-[10px] font-medium text-caution">
              {position.withdrawablePct.toFixed(0)}% withdrawable
            </span>
          )}
        </div>
        <div className="truncate text-xs text-muted">
          {href ? (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={`${position.poolName} on Meteora`}
              className="underline decoration-dotted underline-offset-2 hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
            >
              View on Meteora
            </a>
          ) : (
            position.pool
          )}
          {position.unclaimedFeesUsd > 0 &&
            ` · ${usd(position.unclaimedFeesUsd)} fees unclaimed`}
        </div>
      </div>
      <div className="shrink-0 text-right">
        <div className="text-xs font-medium text-ink">{usd(position.valueUsd)}</div>
        <div
          className={`text-xs ${position.pnlUsd < 0 ? "text-negative" : "text-positive"}`}
        >
          {position.pnlPct >= 0 ? "+" : ""}
          {position.pnlPct.toFixed(1)}%
        </div>
      </div>
      </div>
      <PositionChart position={position} />
    </li>
  );
}


/**
 * A position's pool price over time, fetched only when asked for.
 *
 * Ten positions would otherwise mean ten OHLCV requests on page load, against
 * an API limited to ten requests a second.
 */
function PositionChart({ position }: { position: EnrichedPosition }) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<{
    candles: Candle[];
    reachesOpening: boolean;
  } | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next || data) return;
    try {
      const res = await fetch(
        `/api/ohlcv?pool=${position.pool}&openedAt=${position.createdAt}`,
      );
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setData({ candles: body.candles, reachesOpening: body.reachesOpening });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  return (
    <div className="px-5 pb-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => void toggle()}
        className="min-h-11 text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {open ? "Hide" : "Show"} chart for {position.poolName}
      </button>
      {open && error && (
        <p role="alert" className="mt-2 text-xs text-negative">
          {error}
        </p>
      )}
      {open && data && (
        <div className="mt-2">
          <PoolPriceChart
            poolName={position.poolName}
            quoteSymbol={position.tokenY.symbol}
            candles={data.candles}
            openedAt={position.createdAt}
            reachesOpening={data.reachesOpening}
          />
        </div>
      )}
    </div>
  );
}


/**
 * Every market in a basket, side by side. Fetched on request: a basket with
 * five legs is five OHLCV calls, against an API limited to ten a second.
 */
function BasketCharts({ basket }: { basket: ReconciledBasket }) {
  const [open, setOpen] = useState(false);
  const [legs, setLegs] = useState<BasketChartLeg[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function toggle() {
    const next = !open;
    setOpen(next);
    if (!next || legs) return;
    try {
      const loaded = await Promise.all(
        (basket.positions as EnrichedPosition[]).map(async (p) => {
          const res = await fetch(
            `/api/ohlcv?pool=${p.pool}&openedAt=${p.createdAt}`,
          );
          const body = await res.json();
          if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
          const paired =
            p.tokenX.address === basket.quoteMint ? p.tokenY : p.tokenX;
          const quote =
            p.tokenX.address === basket.quoteMint ? p.tokenX : p.tokenY;
          return {
            poolName: p.poolName,
            symbol: paired.symbol,
            quoteSymbol: quote.symbol,
            candles: body.candles as Candle[],
            openedAt: p.createdAt,
            reachesOpening: body.reachesOpening as boolean,
            marketCap: (body.marketCaps?.[paired.address] ?? null) as number | null,
          };
        }),
      );
      setLegs(loaded);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    }
  }

  if (basket.positions.length === 0) return null;

  return (
    <div className="border-b border-line px-5 py-3">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => void toggle()}
        className="min-h-11 text-xs text-muted underline decoration-dotted underline-offset-2 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
      >
        {open ? "Hide" : "Show"} charts for {basket.name}
      </button>
      {open && error && (
        <p role="alert" className="mt-2 text-xs text-negative">
          {error}
        </p>
      )}
      {open && legs && (
        <div className="mt-3">
          <BasketChart legs={legs} />
        </div>
      )}
    </div>
  );
}

function Tile({ label, value, tone }: { label: string; value: string; tone?: "neg" | "pos" }) {
  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">{label}</p>
      <p
        className={`mt-2 text-2xl font-semibold ${
          tone === "neg" ? "text-negative" : tone === "pos" ? "text-positive" : "text-ink"
        }`}
      >
        {value}
      </p>
    </div>
  );
}


function Figure({ label, value, tone }: { label: string; value: string; tone?: "neg" | "pos" }) {
  return (
    <div>
      <dt className="text-xs text-muted">{label}</dt>
      <dd
        className={`text-sm font-medium ${
          tone === "neg" ? "text-negative" : tone === "pos" ? "text-positive" : "text-ink"
        }`}
      >
        {value}
      </dd>
    </div>
  );
}

/**
 * What a basket has actually done.
 *
 * Every figure here is backward-looking. There is no annualised rate: fees
 * earned to date are a fact, a rate extrapolated from them is a forecast.
 */
function BasketPerformance({ basket }: { basket: ReconciledBasket }) {
  if (basket.positions.length === 0) return null;
  const a = analyseBasket(basket);

  return (
    <div className="space-y-3 border-b border-line px-5 py-4">
      <dl className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        <Figure label="Deposited" value={usd(a.depositedUsd)} />
        <Figure label="Value now" value={usd(a.valueUsd)} />
        <Figure
          label="Net"
          value={`${a.netUsd >= 0 ? "+" : ""}${usd(a.netUsd)} (${a.netPct.toFixed(1)}%)`}
          tone={a.netUsd < 0 ? "neg" : "pos"}
        />
        <Figure
          label="Fees earned"
          value={`${usd(a.feesClaimedUsd)} claimed · ${usd(a.feesUnclaimedUsd)} unclaimed`}
        />
      </dl>

      <div>
        <h3 className="text-xs font-medium uppercase tracking-wide text-muted">
          Target against actual
        </h3>
        <ul className="mt-2 space-y-1">
          {a.legs.map((leg) => (
            <li key={leg.poolAddress} className="flex items-baseline justify-between gap-2 text-xs">
              <span className="text-ink">{leg.symbol}</span>
              <span className={Math.abs(leg.driftBps) >= 1_000 ? "text-caution" : "text-muted"}>
                {pct(leg.actualBps)} now, {pct(leg.targetBps)} target
                {leg.driftBps !== 0 &&
                  ` (${leg.driftBps > 0 ? "+" : ""}${(leg.driftBps / 100).toFixed(1)} pts)`}
              </span>
            </li>
          ))}
        </ul>
      </div>

      {a.lockedValueUsd > 0 && (
        <p className="text-xs text-caution">
          {a.lockedPct.toFixed(0)}% of this basket cannot be withdrawn, so that
          part cannot be rebalanced either.
        </p>
      )}

      {!a.reliable && (
        <p className="text-xs text-caution">{a.unreliableReason}</p>
      )}
    </div>
  );
}

export function PositionsView({ store }: { store?: BasketStore }) {
  const { connected, publicKey } = useWallet();
  const owner = connected && publicKey ? publicKey.toBase58() : null;

  const resolvedStore = useMemo(
    () =>
      store ??
      createLocalBasketStore(
        typeof window === "undefined" ? ({} as Storage) : window.localStorage,
      ),
    [store],
  );

  const [positions, setPositions] = useState<EnrichedPosition[]>([]);
  const [summary, setSummary] = useState<WalletSummary | null>(null);
  const [baskets, setBaskets] = useState<StoredBasket[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [name, setName] = useState("");
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!owner) return;
    setLoading(true);
    setError(null);
    try {
      const [res, stored] = await Promise.all([
        fetch(`/api/positions?wallet=${owner}`),
        resolvedStore.list(owner),
      ]);
      const body = await res.json();
      if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
      setPositions(
        (body.positions as ApiRow[]).map((row) => ({
          ...row,
          unlockedLiquidity: row.held ? 1n : 0n,
        })),
      );
      setSummary(body.summary as WalletSummary);
      setBaskets(stored);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  }, [owner, resolvedStore]);

  useEffect(() => {
    void load();
  }, [load]);

  const result = useMemo(() => reconcile(positions, baskets), [positions, baskets]);

  const byAddress = useMemo(
    () => new Map(positions.map((p) => [p.address, p])),
    [positions],
  );
  const chosen = useMemo(
    () => [...selected].map((a) => byAddress.get(a)).filter((p): p is EnrichedPosition => !!p),
    [selected, byAddress],
  );
  const quote = useMemo(() => inferQuote(chosen), [chosen]);
  const canCreate = chosen.length > 0 && quote !== null;

  async function deleteBasket(id: string) {
    if (!owner) return;
    await resolvedStore.remove(owner, id);
    setConfirmingDelete(null);
    setBaskets(await resolvedStore.list(owner));
  }

  async function create() {
    if (!owner) return;
    const basket = basketFromPositions(chosen, name.trim() || `Basket of ${chosen.length}`);
    if (!basket) return;
    await resolvedStore.save(owner, basket);
    setSelected(new Set());
    setName("");
    setBaskets(await resolvedStore.list(owner));
  }

  if (!owner) {
    return (
      <div className="rounded-card border border-line bg-surface p-8 text-center">
        <p className="text-sm text-muted">
          Connect a wallet to see your positions.
        </p>
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {loading && (
        <p role="status" aria-live="polite" className="text-sm text-muted">
          Loading your positions…
        </p>
      )}

      {error && (
        <p
          role="alert"
          className="rounded-md border border-negative/30 bg-negative/5 px-3 py-2 text-sm text-negative"
        >
          {error}
        </p>
      )}

      {summary && (
        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
          <Tile label="Positions" value={String(summary.positions)} />
          <Tile label="Value" value={usd(summary.valueUsd)} />
          <Tile label="Unclaimed fees" value={usd(summary.unclaimedFeesUsd)} />
          <Tile
            label="Unrealised PnL"
            value={`${summary.pnlPct >= 0 ? "+" : ""}${summary.pnlPct.toFixed(1)}%`}
            tone={summary.pnlPct < 0 ? "neg" : "pos"}
          />
        </div>
      )}

      {result.baskets.map((basket) => (
        <section
          key={basket.id}
          aria-label={basket.name}
          className="rounded-card border border-line bg-surface"
        >
          <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-line px-5 py-3">
            <div>
              <h2 className="text-sm font-semibold text-ink">{basket.name}</h2>
              <p className="text-xs text-muted">
                {basket.positions.length} of {basket.legs.length} legs open
              </p>
            </div>
            <div className="flex items-center gap-2">
              <Link
                href={`/?basket=${basket.id}`}
                className="min-h-11 rounded-md border border-line px-3 py-2 text-xs font-medium text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Edit
              </Link>
              <button
                type="button"
                onClick={() => setConfirmingDelete(basket.id)}
                className="min-h-11 rounded-md border border-line px-3 py-2 text-xs font-medium text-muted hover:text-negative focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Delete
              </button>
            </div>
          </div>

          {confirmingDelete === basket.id && (
            <div className="flex flex-wrap items-center gap-3 border-b border-line bg-caution-soft px-5 py-3">
              <p className="flex-1 text-xs text-caution">
                Delete “{basket.name}”? The positions stay open on Meteora;
                only the grouping goes.
              </p>
              <button
                type="button"
                onClick={() => void deleteBasket(basket.id)}
                className="min-h-11 rounded-md bg-negative px-3 py-2 text-xs font-medium text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Confirm delete
              </button>
              <button
                type="button"
                onClick={() => setConfirmingDelete(null)}
                className="min-h-11 rounded-md border border-line px-3 py-2 text-xs font-medium text-muted hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
              >
                Keep it
              </button>
            </div>
          )}
          <BasketPerformance basket={basket} />

          <BasketCharts basket={basket} />

          <ul className="divide-y divide-line">
            {basket.positions.map((p) => (
              <PositionRow key={p.address} position={p as EnrichedPosition} />
            ))}
            {basket.missingLegs.map((leg) => (
              <li
                key={leg.poolAddress}
                className="flex items-center justify-between px-5 py-3 text-sm"
              >
                <span className="text-muted">{leg.symbol}</span>
                <span className="text-xs text-caution">
                  not opened, or closed on Meteora
                </span>
              </li>
            ))}
          </ul>
        </section>
      ))}

      {result.uncatalogued.length > 0 && (
        <section
          aria-label="Positions not in a basket"
          className="rounded-card border border-line bg-surface"
        >
          <div className="border-b border-line px-5 py-3">
            <h2 className="text-sm font-semibold text-ink">Not in a basket</h2>
            <p className="mt-1 text-xs text-muted">
              Positions you opened before or outside this tool. Pick some to
              group them.
            </p>
          </div>
          <ul className="divide-y divide-line">
            {result.uncatalogued.map((p) => (
              <PositionRow
                key={p.address}
                position={p as EnrichedPosition}
                selectable
                selected={selected.has(p.address)}
                onToggle={() =>
                  setSelected((current) => {
                    const next = new Set(current);
                    if (next.has(p.address)) next.delete(p.address);
                    else next.add(p.address);
                    return next;
                  })
                }
              />
            ))}
          </ul>
          <div className="flex flex-wrap items-center gap-3 border-t border-line px-5 py-4">
            <label htmlFor="basket-name" className="sr-only">
              Name for the new basket
            </label>
            <input
              id="basket-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Name this basket"
              className="min-h-11 w-full flex-none rounded-md border border-line bg-surface px-3 py-2 text-base text-ink placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand sm:w-auto sm:flex-1"
            />
            <button
              type="button"
              disabled={!canCreate}
              onClick={() => void create()}
              className="min-h-11 rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
            >
              Create a basket from {chosen.length || "selected"}
            </button>
            {chosen.length > 1 && quote === null && (
              <p className="text-xs text-caution">
                Those positions share no common asset, so they cannot form one
                basket.
              </p>
            )}
          </div>
        </section>
      )}

      {!loading && !error && result.totals.positions === 0 && (
        <div className="rounded-card border border-line bg-surface p-8 text-center text-sm text-muted">
          This wallet holds no open DAMM v2 positions.
        </div>
      )}
    </div>
  );
}
