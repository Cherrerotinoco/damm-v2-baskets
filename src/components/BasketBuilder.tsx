"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useWallet } from "@jup-ag/wallet-adapter";
import { QUOTE_ASSETS, type QuoteAsset } from "@/lib/quoteAssets";
import { equalWeights } from "@/lib/basket";
import { usd, pct } from "@/lib/format";
import { portfolioUrl, safePoolUrl } from "@/lib/meteoraLinks";
import { TVL_FLOORS, defaultTvlFloor, formatTvlFloor } from "@/lib/tvlFilter";
import { AmountInput } from "@/components/AmountInput";
import { useTokenBalance } from "@/lib/useTokenBalance";
import { parseAmount, toUsd } from "@/lib/amount";
import type { BasketStore } from "@/lib/storage/basketStore";
import { createLocalBasketStore } from "@/lib/storage/localBasketStore";
import type { StoredBasket } from "@/lib/positions";
import { DeploymentPlan } from "@/components/DeploymentPlan";

type ApiCandidate = {
  token: {
    address: string;
    symbol: string;
    name: string;
    decimals: number;
    is_verified: boolean;
    holders: number;
    price: number;
  };
  poolAddress: string;
  poolName: string;
  alternativeCount: number;
  tvl: number;
  volume24h: number;
  feeTvlRatio24h: number;
  flags: string[];
};

type Leg = { tokenAddress: string; weightBps: number };

function StatTile({
  label,
  value,
  detail,
  tone = "neutral",
}: {
  label: string;
  value: string;
  detail?: string;
  tone?: "neutral" | "caution";
}) {
  return (
    <div className="rounded-card border border-line bg-surface p-4">
      <p className="text-xs font-medium uppercase tracking-wide text-muted">
        {label}
      </p>
      <p
        className={`mt-2 text-2xl font-semibold ${
          tone === "caution" ? "text-caution" : "text-ink"
        }`}
      >
        {value}
      </p>
      {detail && <p className="mt-1 text-xs text-muted">{detail}</p>}
    </div>
  );
}

export function BasketBuilder({
  store,
  basketId,
}: { store?: BasketStore; basketId?: string } = {}) {
  const [quote, setQuote] = useState<QuoteAsset>(QUOTE_ASSETS[0]!);
  const [candidates, setCandidates] = useState<ApiCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [legs, setLegs] = useState<Leg[]>([]);
  const [amount, setAmount] = useState("");
  const [basketName, setBasketName] = useState("");
  /** The basket being edited, once loaded. Null means this is a new one. */
  const [editing, setEditing] = useState<StoredBasket | null>(null);
  /** Legs waiting for their pools to load, when editing. */
  const [pendingLegs, setPendingLegs] = useState<StoredBasket["legs"] | null>(null);
  const [saveState, setSaveState] = useState<
    { kind: "idle" } | { kind: "saved"; name: string } | { kind: "error"; message: string }
  >({ kind: "idle" });
  const [quotePrice, setQuotePrice] = useState<number | null>(null);
  const [minTvl, setMinTvl] = useState(defaultTvlFloor());
  const quoteRefs = useRef<(HTMLButtonElement | null)[]>([]);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLegs([]);
    setSaveState({ kind: "idle" });
    fetch(`/api/pools?quote=${quote.mint}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        return body as { candidates: ApiCandidate[]; quotePrice: number | null };
      })
      .then((body) => {
        if (cancelled) return;
        setCandidates(body.candidates);
        setQuotePrice(body.quotePrice);
      })
      .catch((err: unknown) => {
        if (!cancelled) setError(err instanceof Error ? err.message : String(err));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [quote.mint]);

  const byAddress = useMemo(
    () => new Map(candidates.map((c) => [c.token.address, c])),
    [candidates],
  );

  const visible = useMemo(() => {
    const term = search.trim().toLowerCase();
    return candidates
      .filter((c) => c.tvl >= minTvl)
      .filter(
        (c) =>
          term.length === 0 ||
          c.token.symbol.toLowerCase().includes(term) ||
          c.token.name.toLowerCase().includes(term) ||
          c.token.address.toLowerCase() === term,
      )
      .slice(0, 60);
  }, [candidates, search, minTvl]);

  function toggle(address: string) {
    setLegs((current) => {
      const next = current.some((l) => l.tokenAddress === address)
        ? current.filter((l) => l.tokenAddress !== address)
        : [...current, { tokenAddress: address, weightBps: 0 }];
      const weights = equalWeights(next.length);
      return next.map((leg, i) => ({ ...leg, weightBps: weights[i] ?? 0 }));
    });
  }

  function setWeight(address: string, bps: number) {
    setLegs((current) =>
      current.map((l) =>
        l.tokenAddress === address ? { ...l, weightBps: bps } : l,
      ),
    );
  }

  const quoteIndex = QUOTE_ASSETS.findIndex((a) => a.mint === quote.mint);

  /** APG radio-group keys: arrows move and select, Home/End jump to the ends. */
  const onQuoteKeyDown = useCallback(
    (event: React.KeyboardEvent) => {
      const last = QUOTE_ASSETS.length - 1;
      let next: number | null = null;
      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        next = quoteIndex === last ? 0 : quoteIndex + 1;
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        next = quoteIndex === 0 ? last : quoteIndex - 1;
      } else if (event.key === "Home") {
        next = 0;
      } else if (event.key === "End") {
        next = last;
      }
      if (next === null) return;
      event.preventDefault();
      setQuote(QUOTE_ASSETS[next]!);
      quoteRefs.current[next]?.focus();
    },
    [quoteIndex],
  );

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

  useEffect(() => {
    if (!basketId || !owner) return;
    let cancelled = false;
    void resolvedStore.get(owner, basketId).then((found) => {
      if (cancelled || !found) return;
      setEditing(found);
      setBasketName(found.name);
      const asset = QUOTE_ASSETS.find((a) => a.mint === found.quoteMint);
      if (asset) setQuote(asset);
      // Legs cannot be applied yet: the pool list for this quote asset has
      // not loaded, and the weights belong to tokens that are not on screen.
      setPendingLegs(found.legs);
    });
    return () => {
      cancelled = true;
    };
  }, [basketId, owner, resolvedStore]);

  useEffect(() => {
    if (!pendingLegs || candidates.length === 0) return;
    setLegs(
      pendingLegs.map((leg) => ({
        tokenAddress: leg.tokenAddress,
        weightBps: leg.weightBps,
      })),
    );
    setPendingLegs(null);
  }, [pendingLegs, candidates]);

  const { amount: balance } = useTokenBalance(quote.mint);
  const parsedAmount = parseAmount(amount, quote.decimals);
  const deposit = parsedAmount === null ? 0 : toUsd(parsedAmount, quote.decimals, quotePrice);

  const totalBps = legs.reduce((sum, l) => sum + l.weightBps, 0);

  const exposure = legs.map((leg) => {
    const candidate = byAddress.get(leg.tokenAddress);
    const allocated = (deposit * leg.weightBps) / 10_000;
    const tvl = candidate?.tvl ?? 0;
    const shareBps = tvl > 0 ? Math.round((allocated / tvl) * 10_000) : 10_000;
    return { leg, candidate, allocated, shareBps };
  });

  const warnings = exposure.flatMap(({ leg, candidate, shareBps }) => {
    const symbol = candidate?.token.symbol ?? leg.tokenAddress.slice(0, 6);
    const out: string[] = [];
    if (shareBps >= 2_000)
      out.push(
        `${symbol}: your allocation is ${pct(shareBps)} of the pool. At that size you are the market — entering moves the price and exiting pays for it.`,
      );
    if (candidate?.volume24h === 0)
      out.push(`${symbol}: no 24h volume, so this leg earns no fees right now.`);
    return out;
  });

  const canSave = owner !== null && legs.length > 0 && totalBps === 10_000;

  async function saveBasket() {
    if (!owner) return;
    const name = basketName.trim() || `${quote.symbol} basket`;
    const basket: StoredBasket = {
      // Editing keeps the identity and the creation time: this is the same
      // basket, not a copy of it.
      id:
        editing?.id ??
        globalThis.crypto?.randomUUID?.() ??
        `basket-${Date.now()}-${Math.random().toString(36).slice(2)}`,
      name,
      quoteMint: quote.mint,
      quoteSymbol: quote.symbol,
      createdAt: editing?.createdAt ?? Date.now(),
      legs: legs.map((leg) => {
        const candidate = byAddress.get(leg.tokenAddress);
        return {
          tokenAddress: leg.tokenAddress,
          symbol: candidate?.token.symbol ?? leg.tokenAddress.slice(0, 6),
          poolAddress: candidate?.poolAddress ?? "",
          weightBps: leg.weightBps,
        };
      }),
    };
    try {
      await resolvedStore.save(owner, basket);
      setSaveState({ kind: "saved", name });
      setEditing(basket);
    } catch (err) {
      setSaveState({
        kind: "error",
        message: err instanceof Error ? err.message : String(err),
      });
    }
  }

  const largestShareBps = exposure.reduce(
    (max, row) => Math.max(max, row.shareBps),
    0,
  );

  const inputClass =
    "min-h-11 rounded-md border border-line bg-surface px-3 py-2 text-base text-ink placeholder:text-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand";

  return (
    <div className="space-y-6">
      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
        <StatTile
          label={`Tokens paired with ${quote.symbol}`}
          value={loading ? "—" : String(candidates.length)}
          detail="With a live DAMM v2 pool"
        />
        <StatTile
          label="In your basket"
          value={String(legs.length)}
          detail={legs.length === 0 ? "Nothing selected yet" : `Weights ${pct(totalBps)}`}
        />
        <StatTile label="Deposit" value={usd(deposit)} detail={quote.symbol} />
        <StatTile
          label="Largest pool share"
          value={legs.length === 0 ? "—" : pct(largestShareBps)}
          detail={
            largestShareBps >= 2_000
              ? "You would be the market"
              : "Of the deepest leg's pool"
          }
          tone={largestShareBps >= 2_000 ? "caution" : "neutral"}
        />
      </div>

      <div
        data-testid="builder-grid"
        className="grid gap-6 md:grid-cols-[1.3fr_1fr]"
      >
        <section className="min-w-0 rounded-card border border-line bg-surface">
          <div className="space-y-4 border-b border-line p-5">
            <div className="space-y-2">
              <div
                id="quote-label"
                className="text-xs font-medium uppercase tracking-wide text-muted"
              >
                Denominated in
              </div>
              <div
                role="radiogroup"
                aria-labelledby="quote-label"
                onKeyDown={onQuoteKeyDown}
                className="flex flex-wrap gap-2"
              >
                {QUOTE_ASSETS.map((asset, index) => {
                  const checked = asset.mint === quote.mint;
                  return (
                    <button
                      key={asset.mint}
                      ref={(el) => {
                        quoteRefs.current[index] = el;
                      }}
                      type="button"
                      role="radio"
                      aria-checked={checked}
                      tabIndex={checked ? 0 : -1}
                      onClick={() => setQuote(asset)}
                      className={`min-h-11 rounded-md border px-4 py-2 text-sm font-medium transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                        checked
                          ? "border-brand bg-brand-soft text-brand"
                          : "border-line text-muted hover:border-brand/40 hover:text-ink"
                      }`}
                    >
                      {asset.symbol}
                    </button>
                  );
                })}
              </div>
              {quote.note && (
                <p className="text-xs leading-relaxed text-muted">{quote.note}</p>
              )}
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <label htmlFor="token-search" className="sr-only">
                Search tokens with a {quote.symbol} pool
              </label>
              <input
                id="token-search"
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder={`Search tokens with a ${quote.symbol} pool…`}
                className={`${inputClass} w-full flex-none sm:w-auto sm:min-w-[12rem] sm:flex-1`}
              />
              <div className="flex shrink-0 items-center gap-2">
                <label
                  htmlFor="min-tvl"
                  className="text-xs font-medium text-muted"
                >
                  Minimum pool depth
                </label>
                <select
                  id="min-tvl"
                  value={minTvl}
                  onChange={(e) => setMinTvl(Number(e.target.value))}
                  className="min-h-11 rounded-md border border-line bg-surface px-2 py-2 text-base text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  {TVL_FLOORS.map((floor) => (
                    <option key={floor.value} value={floor.value}>
                      {floor.label}
                    </option>
                  ))}
                </select>
              </div>
            </div>

            {loading && (
              <p role="status" aria-live="polite" className="text-sm text-muted">
                Loading pools…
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
            {!loading && !error && (
              <p role="status" aria-live="polite" className="text-xs text-muted">
                {candidates.length} tokens have a DAMM v2 pool against{" "}
                {quote.symbol}
                {` · showing ${visible.length}`}
                {minTvl > 0 && ` above ${formatTvlFloor(minTvl)}`}
                {search.trim() && ` matching "${search.trim()}"`}
              </p>
            )}
          </div>

          <ul
            data-testid="token-list"
            aria-label={`Tokens with a ${quote.symbol} pool`}
            className="divide-y divide-line"
          >
            {visible.map((c) => {
              const selected = legs.some((l) => l.tokenAddress === c.token.address);
              const poolHref = safePoolUrl(c.poolAddress);
              return (
                <li
                  key={c.token.address}
                  data-testid="token-row"
                  className={`flex items-center gap-3 px-5 py-3 text-sm ${
                    selected ? "bg-brand-soft" : ""
                  }`}
                >
                  <button
                    type="button"
                    role="checkbox"
                    aria-checked={selected}
                    aria-label={`${c.token.symbol} — ${c.poolName}`}
                    onClick={() => toggle(c.token.address)}
                    className={`flex h-11 w-11 shrink-0 items-center justify-center rounded-md border text-sm focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                      selected
                        ? "border-brand bg-brand text-white"
                        : "border-line text-muted"
                    }`}
                  >
                    <span aria-hidden="true">{selected ? "✓" : "+"}</span>
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex min-w-0 items-baseline gap-2">
                      <span className="truncate font-medium text-ink">
                        {c.token.symbol}
                      </span>
                      {!c.token.is_verified && (
                        <span
                          data-testid="token-badge"
                          className="shrink-0 rounded bg-caution-soft px-1.5 py-0.5 text-[10px] font-medium text-caution"
                        >
                          unverified
                        </span>
                      )}
                    </div>
                    <div className="truncate text-xs text-muted">
                      {poolHref ? (
                        <a
                          href={poolHref}
                          target="_blank"
                          rel="noopener noreferrer"
                          aria-label={`${c.poolName} on Meteora`}
                          className="underline decoration-dotted underline-offset-2 hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                        >
                          {c.poolName}
                        </a>
                      ) : (
                        c.poolName
                      )}
                      {c.alternativeCount > 1 && ` · ${c.alternativeCount} pools`}
                    </div>
                  </div>
                  <div data-testid="token-metrics" className="shrink-0 text-right">
                    <div className="text-xs font-medium text-ink">
                      {usd(c.tvl)} TVL
                    </div>
                    <div className="text-xs text-muted">
                      {usd(c.volume24h)} 24h vol
                    </div>
                  </div>
                </li>
              );
            })}
            {!loading && visible.length === 0 && (
              <li className="px-5 py-8 text-center text-sm text-muted">
                No tokens match.
              </li>
            )}
          </ul>
        </section>

        <aside
          data-testid="basket-panel"
          aria-label="Your basket"
          className="min-w-0 space-y-4"
        >
          <div className="rounded-card border border-line bg-surface p-5">
            <h2 className="text-sm font-semibold text-ink">Your basket</h2>
            {legs.length === 0 && (
              <p className="mt-2 text-sm text-muted">
                Add tokens to see what you would be exposed to.
              </p>
            )}

            {legs.length > 0 && (
              <>
                <div className="mt-4">
                  <AmountInput
                    symbol={quote.symbol}
                    decimals={quote.decimals}
                    balance={balance}
                    value={amount}
                    onChange={setAmount}
                    unitPrice={quotePrice}
                  />
                </div>

                <ul aria-label="Basket legs" className="mt-4 space-y-4">
                  {exposure.map(({ leg, candidate, allocated, shareBps }) => {
                    const symbol = candidate?.token.symbol ?? "unknown";
                    const shareId = `share-${leg.tokenAddress}`;
                    return (
                      <li key={leg.tokenAddress} className="space-y-1">
                        <div className="flex items-baseline justify-between text-sm">
                          <span className="font-medium text-ink">{symbol}</span>
                          <span className="text-muted">{usd(allocated)}</span>
                        </div>
                        <div className="flex items-center gap-2">
                          <input
                            type="range"
                            aria-label={`${symbol} weight`}
                            aria-valuetext={pct(leg.weightBps)}
                            aria-describedby={shareId}
                            min={0}
                            max={10_000}
                            step={100}
                            value={leg.weightBps}
                            onChange={(e) =>
                              setWeight(leg.tokenAddress, Number(e.target.value))
                            }
                            className="h-11 flex-1"
                          />
                          <span className="w-12 shrink-0 text-right text-xs tabular-nums text-muted">
                            {pct(leg.weightBps)}
                          </span>
                        </div>
                        <div
                          id={shareId}
                          className={`text-[11px] ${
                            shareBps >= 2_000 ? "text-caution" : "text-muted"
                          }`}
                        >
                          {pct(shareBps)} of the {candidate?.poolName} pool
                        </div>
                      </li>
                    );
                  })}
                </ul>

                <div
                  role="status"
                  aria-live="polite"
                  className={`mt-4 border-t border-line pt-3 text-sm ${
                    totalBps === 10_000 ? "text-muted" : "text-caution"
                  }`}
                >
                  Weights total {pct(totalBps)}
                </div>

                <div className="mt-4 space-y-2 border-t border-line pt-4">
                  <label
                    htmlFor="basket-name"
                    className="block text-xs font-medium uppercase tracking-wide text-muted"
                  >
                    Basket name
                  </label>
                  <input
                    id="basket-name"
                    type="text"
                    value={basketName}
                    onChange={(e) => setBasketName(e.target.value)}
                    placeholder={`${quote.symbol} basket`}
                    className={`${inputClass} w-full`}
                  />
                  <button
                    type="button"
                    disabled={!canSave}
                    onClick={() => void saveBasket()}
                    className="min-h-11 w-full rounded-md bg-brand px-4 py-2 text-sm font-medium text-white hover:opacity-90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand disabled:opacity-50"
                  >
                    {editing ? "Update basket" : "Save basket"}
                  </button>

                  {!owner && (
                    <p className="text-xs text-muted">
                      Connect a wallet to save. Baskets are kept per wallet, in
                      this browser.
                    </p>
                  )}
                  {owner && totalBps !== 10_000 && (
                    <p className="text-xs text-caution">
                      Weights must total 100% before this can be saved.
                    </p>
                  )}
                  {saveState.kind === "saved" && (
                    <p role="status" aria-live="polite" className="text-xs text-positive">
                      Saved “{saveState.name}”. See it under{" "}
                      <Link
                        href="/positions"
                        className="underline decoration-dotted underline-offset-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                      >
                        your positions
                      </Link>
                      .
                    </p>
                  )}
                  {saveState.kind === "error" && (
                    <p role="alert" className="text-xs text-negative">
                      {saveState.message}
                    </p>
                  )}
                </div>
              </>
            )}
          </div>

          {legs.length > 0 && parsedAmount !== null && parsedAmount > 0n && (
            <DeploymentPlan
              quoteSymbol={quote.symbol}
              quoteDecimals={quote.decimals}
              deposit={parsedAmount}
              legs={legs.map((leg) => {
                const candidate = byAddress.get(leg.tokenAddress);
                return {
                  poolAddress: candidate?.poolAddress ?? leg.tokenAddress,
                  symbol: candidate?.token.symbol ?? "unknown",
                  weightBps: leg.weightBps,
                };
              })}
            />
          )}

          {legs.length > 0 && (
            <div className="rounded-card border border-line bg-surface p-5 text-sm">
              <h2 className="text-sm font-semibold text-ink">What this means</h2>
              <p className="mt-2 leading-relaxed text-muted">
                In-range DAMM v2 liquidity holds both sides of each pair, so
                roughly half of every allocation is converted into the paired
                token when you enter. You end up holding about{" "}
                <span className="font-medium text-ink">{usd(deposit / 2)}</span>{" "}
                of {quote.symbol} and about{" "}
                <span className="font-medium text-ink">{usd(deposit / 2)}</span>{" "}
                spread across the tokens above, plus the trading fees those
                pools earn.
              </p>
              <p className="mt-2 leading-relaxed text-muted">
                Each leg is a position in a pool that already exists, opened
                from your own wallet. Nothing is held here: the positions are
                yours and show up on{" "}
                <a
                  href={portfolioUrl()}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="underline decoration-dotted underline-offset-2 hover:text-brand focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
                >
                  Meteora
                </a>{" "}
                like any other.
              </p>
              <p className="mt-2 leading-relaxed text-muted">
                You never pick a price range. In DAMM v2 the range is a property
                of the pool, not of your position, so there is nothing to
                configure and nothing to misconfigure. A pool can still have
                bounds of its own that the price could leave, which is why each
                pool needs a full-range check before it is offered.
              </p>
            </div>
          )}

          {warnings.length > 0 && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-card border border-caution/30 bg-caution-soft p-5"
            >
              <h2 className="sr-only">Risk warnings</h2>
              <ul className="space-y-2 text-xs leading-relaxed text-caution">
                {warnings.map((w) => (
                  <li key={w}>{w}</li>
                ))}
              </ul>
            </div>
          )}
        </aside>
      </div>
    </div>
  );
}
