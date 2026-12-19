"use client";

import { useMemo, useState } from "react";
import type { Candle } from "@/components/PoolPriceChart";
import { indexSeries, sharedDomain } from "@/lib/indexSeries";
import { marketCapSeries, quoteIsDollar } from "@/lib/marketCap";

export type BasketChartLeg = {
  poolName: string;
  symbol: string;
  quoteSymbol: string;
  candles: Candle[];
  openedAt: number;
  reachesOpening: boolean;
  /** The paired token's market cap now, as the indexer reports it. */
  marketCap: number | null;
};

export type ChartMode = "price" | "marketCap";

const W = 260;
const H = 84;
const PAD = 8;
const SERIES = "#257de0";

function money(value: number): string {
  if (value >= 1_000_000) return `$${(value / 1_000_000).toFixed(2)}M`;
  if (value >= 1_000) return `$${(value / 1_000).toFixed(1)}k`;
  return `$${value.toFixed(0)}`;
}

function price(value: number): string {
  const digits = Math.abs(value) < 0.01 ? 8 : Math.abs(value) < 1 ? 6 : 4;
  return value.toFixed(digits).replace(/0+$/, "").replace(/\.$/, "");
}

/**
 * A basket's markets, side by side.
 *
 * Small multiples rather than one chart with every line on it. Four lines
 * need a four-slot categorical palette, and the validated fourth slot puts
 * yellow next to orange: under the all-pairs check they sit at ΔE 12.4,
 * below the floor where full-colour readers can still tell them apart. On a
 * shared chart every pair is adjacent, so all-pairs is the standard that
 * applies, and the guidance is to facet rather than cut series.
 *
 * Every panel shares one y-scale, indexed to 100 at the window's start.
 * Prices in different quote assets are not comparable; relative movement is.
 */
export function BasketChart({ legs }: { legs: BasketChartLeg[] }) {
  const [mode, setMode] = useState<ChartMode>("price");

  const panels = useMemo(() => {
    return legs.map((leg) => {
      const indexed = indexSeries(leg.candles);
      return { leg, indexed, cap: marketCapSeries(indexed, leg.marketCap) };
    });
  }, [legs]);

  const domain = useMemo(
    () => sharedDomain(panels.map((p) => p.indexed)),
    [panels],
  );

  const plotted = panels.filter((p) => p.indexed.points.length > 0);
  if (plotted.length === 0) {
    return (
      <p className="text-xs text-muted">
        No price history for this basket&apos;s markets in the available window.
      </p>
    );
  }

  const capUnavailable =
    mode === "marketCap" && plotted.some((p) => p.cap.points.length === 0);
  const nonDollarQuotes = [
    ...new Set(
      plotted
        .filter((p) => !quoteIsDollar(p.leg.quoteSymbol))
        .map((p) => p.leg.quoteSymbol),
    ),
  ];

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div
          role="radiogroup"
          aria-label="Chart measure"
          className="flex gap-1"
        >
          {(
            [
              ["price", "Price"],
              ["marketCap", "Market cap"],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="radio"
              aria-checked={mode === id}
              onClick={() => setMode(id)}
              className={`min-h-11 rounded-md border px-3 py-2 text-xs font-medium focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand ${
                mode === id
                  ? "border-brand bg-brand-soft text-brand"
                  : "border-line text-muted hover:text-ink"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <p className="text-xs text-muted">
          All panels share one scale, indexed to 100 at the start.
        </p>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        {plotted.map(({ leg, indexed, cap }) => {
          const first = indexed.points[0]!;
          const last = indexed.points[indexed.points.length - 1]!;
          const span = last.t - first.t || 1;
          const x = (t: number) => PAD + ((t - first.t) / span) * (W - PAD * 2);
          const y = (v: number) =>
            PAD +
            (1 - (v - domain.min) / (domain.max - domain.min || 1)) * (H - PAD * 2);

          const d = indexed.points
            .map((p, i) => `${i === 0 ? "M" : "L"}${x(p.t).toFixed(1)},${y(p.value).toFixed(1)}`)
            .join(" ");

          const capLast = cap.points[cap.points.length - 1];
          const headline =
            mode === "marketCap"
              ? capLast
                ? money(capLast.value)
                : "no market cap"
              : `${price(last.raw)} ${leg.quoteSymbol}`;

          return (
            <figure key={leg.poolName} className="m-0">
              <figcaption className="flex items-baseline justify-between gap-2">
                <span className="truncate text-xs font-medium text-ink">
                  {leg.poolName}
                </span>
                <span
                  className={`text-xs tabular-nums ${
                    indexed.changePct < 0 ? "text-negative" : "text-positive"
                  }`}
                >
                  {indexed.changePct >= 0 ? "+" : ""}
                  {indexed.changePct.toFixed(1)}%
                </span>
              </figcaption>
              <svg
                role="img"
                aria-label={`${leg.poolName}, ${indexed.changePct >= 0 ? "up" : "down"} ${Math.abs(indexed.changePct).toFixed(1)} percent over ${indexed.points.length} points, now ${headline}`}
                viewBox={`0 0 ${W} ${H}`}
                className="mt-1 w-full"
              >
                <line
                  x1={PAD}
                  x2={W - PAD}
                  y1={y(100)}
                  y2={y(100)}
                  stroke="var(--color-line)"
                  strokeWidth={1}
                  strokeDasharray="2 3"
                />
                {leg.reachesOpening && (
                  <line
                    data-marker="opened"
                    x1={x(leg.openedAt)}
                    x2={x(leg.openedAt)}
                    y1={PAD}
                    y2={H - PAD}
                    stroke="var(--color-muted)"
                    strokeWidth={1}
                    strokeDasharray="3 3"
                  />
                )}
                <path d={d} fill="none" stroke={SERIES} strokeWidth={2} strokeLinejoin="round" />
              </svg>
              <p className="mt-0.5 text-[11px] text-muted">{headline}</p>
            </figure>
          );
        })}
      </div>

      {mode === "marketCap" && (
        <div className="space-y-1 text-[11px] leading-relaxed text-caution">
          <p>
            Market cap is today&apos;s reported figure scaled by the price
            change, so it assumes the supply did not move. The curve has the
            same shape as the price one; only the units differ.
          </p>
          {nonDollarQuotes.length > 0 && (
            <p>
              These pairs are priced in {nonDollarQuotes.join(", ")}, not
              dollars, so the earlier figures also assume{" "}
              {nonDollarQuotes.join(" and ")} held {nonDollarQuotes.length > 1 ? "their" : "its"}{" "}
              dollar value over the window.
            </p>
          )}
          {capUnavailable && (
            <p>Some markets report no market cap, so those panels show none.</p>
          )}
        </div>
      )}
    </div>
  );
}
