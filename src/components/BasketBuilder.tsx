"use client";

import { useEffect, useMemo, useState } from "react";
import { QUOTE_ASSETS, type QuoteAsset } from "@/lib/quoteAssets";
import { equalWeights } from "@/lib/basket";
import { usd, pct } from "@/lib/format";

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

export function BasketBuilder() {
  const [quote, setQuote] = useState<QuoteAsset>(QUOTE_ASSETS[0]!);
  const [candidates, setCandidates] = useState<ApiCandidate[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [legs, setLegs] = useState<Leg[]>([]);
  const [deposit, setDeposit] = useState(5_000);
  const [hideRisky, setHideRisky] = useState(true);

  useEffect(() => {
    let cancelled = false;
    setLoading(true);
    setError(null);
    setLegs([]);
    fetch(`/api/pools?quote=${quote.mint}`)
      .then(async (res) => {
        const body = await res.json();
        if (!res.ok) throw new Error(body.error ?? `HTTP ${res.status}`);
        return body as { candidates: ApiCandidate[] };
      })
      .then((body) => {
        if (!cancelled) setCandidates(body.candidates);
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
      .filter((c) => !hideRisky || c.tvl >= 10_000)
      .filter(
        (c) =>
          term.length === 0 ||
          c.token.symbol.toLowerCase().includes(term) ||
          c.token.name.toLowerCase().includes(term) ||
          c.token.address.toLowerCase() === term,
      )
      .slice(0, 60);
  }, [candidates, search, hideRisky]);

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

  return (
    <div className="grid gap-8 md:grid-cols-[1.3fr_1fr]">
      <section className="space-y-4">
        <div className="space-y-2">
          <div
            id="quote-label"
            className="text-xs uppercase tracking-wide text-white/40"
          >
            Denominated in
          </div>
          <div
            role="radiogroup"
            aria-labelledby="quote-label"
            className="flex flex-wrap gap-2"
          >
            {QUOTE_ASSETS.map((asset) => {
              const checked = asset.mint === quote.mint;
              return (
                <button
                  key={asset.mint}
                  type="button"
                  role="radio"
                  aria-checked={checked}
                  onClick={() => setQuote(asset)}
                  className={`min-h-11 rounded-lg border px-4 py-2 text-sm transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                    checked
                      ? "border-sky-400/60 bg-sky-400/10 text-sky-200"
                      : "border-white/10 text-white/70 hover:border-white/25"
                  }`}
                >
                  {asset.symbol}
                </button>
              );
            })}
          </div>
          {quote.note && (
            <p className="text-xs leading-relaxed text-white/40">{quote.note}</p>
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
            className="min-h-11 w-full min-w-[12rem] flex-1 rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-base outline-none placeholder:text-white/45 focus:border-sky-400/50"
          />
          <label className="flex min-h-11 shrink-0 cursor-pointer items-center gap-2 py-2 text-xs text-white/60">
            <input
              type="checkbox"
              checked={hideRisky}
              onChange={(e) => setHideRisky(e.target.checked)}
              className="h-6 w-6 accent-sky-400"
            />
            Hide pools under $10k
          </label>
        </div>

        {loading && (
          <p role="status" aria-live="polite" className="text-sm text-white/60">
            Loading pools…
          </p>
        )}
        {error && (
          <p className="rounded-lg border border-red-400/30 bg-red-400/10 px-3 py-2 text-sm text-red-200">
            {error}
          </p>
        )}
        {!loading && !error && (
          <p role="status" aria-live="polite" className="text-xs text-white/60">
            {candidates.length} tokens have a DAMM v2 pool against {quote.symbol}
            {` · showing ${visible.length}`}
            {hideRisky && " above $10k"}
            {search.trim() && ` matching "${search.trim()}"`}
          </p>
        )}

        <ul className="divide-y divide-white/5 overflow-hidden rounded-xl border border-white/10">
          {visible.map((c) => {
            const selected = legs.some((l) => l.tokenAddress === c.token.address);
            return (
              <li
                key={c.token.address}
                className={`flex items-center gap-3 px-4 py-3 text-sm ${
                  selected ? "bg-sky-400/5" : ""
                }`}
              >
                <button
                  type="button"
                  role="checkbox"
                  aria-checked={selected}
                  aria-label={`${c.token.symbol} — ${c.poolName}`}
                  onClick={() => toggle(c.token.address)}
                  className={`flex h-11 w-11 shrink-0 items-center justify-center rounded border text-xs focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-400 ${
                    selected
                      ? "border-sky-400 bg-sky-400/20 text-sky-200"
                      : "border-white/20"
                  }`}
                >
                  <span aria-hidden="true">{selected ? "✓" : ""}</span>
                </button>
                <div className="min-w-0 flex-1">
                  <div className="flex min-w-0 items-baseline gap-2">
                    <span className="truncate font-medium">{c.token.symbol}</span>
                    {!c.token.is_verified && (
                      <span className="shrink-0 rounded bg-amber-400/15 px-1.5 py-0.5 text-[10px] text-amber-200">
                        unverified
                      </span>
                    )}
                  </div>
                  <div className="truncate text-xs text-white/40">
                    {c.poolName}
                    {c.alternativeCount > 1 && ` · ${c.alternativeCount} pools`}
                  </div>
                </div>
                <div className="shrink-0 text-right">
                  <div className="text-xs text-white/70">{usd(c.tvl)} TVL</div>
                  <div className="text-xs text-white/35">
                    {usd(c.volume24h)} 24h vol
                  </div>
                </div>
              </li>
            );
          })}
          {!loading && visible.length === 0 && (
            <li className="px-4 py-6 text-center text-sm text-white/40">
              No tokens match.
            </li>
          )}
        </ul>
      </section>

      <aside className="space-y-4">
        <div className="rounded-xl border border-white/10 p-4">
          <h2 className="text-sm font-semibold">Your basket</h2>
          {legs.length === 0 && (
            <p className="mt-2 text-sm text-white/40">
              Add tokens to see what you would be exposed to.
            </p>
          )}

          {legs.length > 0 && (
            <>
              <label
                htmlFor="deposit"
                className="mt-4 block text-xs uppercase tracking-wide text-white/60"
              >
                Deposit ({quote.symbol}, USD value)
              </label>
              <input
                id="deposit"
                type="number"
                min={0}
                value={deposit}
                onChange={(e) => setDeposit(Number(e.target.value) || 0)}
                className="mt-1 min-h-11 w-full rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-base outline-none focus:border-sky-400/50"
              />

              <ul className="mt-4 space-y-3">
                {exposure.map(({ leg, candidate, allocated, shareBps }) => (
                  <li key={leg.tokenAddress} className="space-y-1">
                    <div className="flex items-baseline justify-between text-sm">
                      <span className="font-medium">
                        {candidate?.token.symbol ?? "unknown"}
                      </span>
                      <span className="text-white/50">{usd(allocated)}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <input
                        type="range"
                        aria-label={`${candidate?.token.symbol ?? "unknown"} weight`}
                        min={0}
                        max={10_000}
                        step={100}
                        value={leg.weightBps}
                        onChange={(e) =>
                          setWeight(leg.tokenAddress, Number(e.target.value))
                        }
                        className="h-11 flex-1"
                      />
                      <span className="w-12 shrink-0 text-right text-xs tabular-nums text-white/60">
                        {pct(leg.weightBps)}
                      </span>
                    </div>
                    <div
                      className={`text-[11px] ${
                        shareBps >= 2_000 ? "text-amber-300" : "text-white/35"
                      }`}
                    >
                      {pct(shareBps)} of the {candidate?.poolName} pool
                    </div>
                  </li>
                ))}
              </ul>

              <div
                className={`mt-4 border-t border-white/10 pt-3 text-sm ${
                  totalBps === 10_000 ? "text-white/60" : "text-amber-300"
                }`}
              >
                Weights total {pct(totalBps)}
              </div>
            </>
          )}
        </div>

        {legs.length > 0 && (
          <div className="rounded-xl border border-white/10 p-4 text-sm">
            <h2 className="text-sm font-semibold">What this means</h2>
            <p className="mt-2 leading-relaxed text-white/55">
              In-range DAMM v2 liquidity holds both sides of each pair, so
              roughly half of every allocation is converted into the paired
              token when you enter. You end up holding about{" "}
              <span className="text-white/80">{usd(deposit / 2)}</span> of{" "}
              {quote.symbol} and about{" "}
              <span className="text-white/80">{usd(deposit / 2)}</span> spread
              across the tokens above, plus the trading fees those pools earn.
            </p>
            <p className="mt-2 leading-relaxed text-white/55">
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
            role="alert"
            className="rounded-xl border border-amber-400/25 bg-amber-400/5 p-4"
          >
            <h2 className="sr-only">Risk warnings</h2>
            <ul className="space-y-2 text-xs leading-relaxed text-amber-100/90">
              {warnings.map((w) => (
                <li key={w}>{w}</li>
              ))}
            </ul>
          </div>
        )}
      </aside>
    </div>
  );
}
