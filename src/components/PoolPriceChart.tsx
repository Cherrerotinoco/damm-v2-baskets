"use client";

import { useId, useMemo, useState } from "react";

export type Candle = { t: number; close: number; volume: number };

export type PoolPriceChartProps = {
  poolName: string;
  quoteSymbol: string;
  candles: Candle[];
  /** Unix seconds the position was opened. */
  openedAt: number;
  /** Whether the data window actually reaches that far back. */
  reachesOpening: boolean;
};

const WIDTH = 640;
const HEIGHT = 180;
const PAD = { top: 12, right: 12, bottom: 20, left: 12 };

/** Series colour, chroma-checked against a white surface. */
const SERIES = "#2563eb";

function formatPrice(value: number): string {
  if (value === 0) return "0";
  const digits = Math.abs(value) < 0.01 ? 8 : Math.abs(value) < 1 ? 6 : 4;
  return value.toFixed(digits).replace(/0+$/, "").replace(/\.$/, "");
}

function formatDate(seconds: number): string {
  return new Date(seconds * 1000).toISOString().slice(0, 10);
}

/**
 * Price of the pool's pair over time, with the position's opening marked.
 *
 * This is the pair's price, not the value of a position in it. An LP's value
 * does not track price one-for-one — that is what divergence loss is — so the
 * chart is labelled "price" and never "performance".
 */
export function PoolPriceChart({
  poolName,
  quoteSymbol,
  candles,
  openedAt,
  reachesOpening,
}: PoolPriceChartProps) {
  const [showTable, setShowTable] = useState(false);
  const [hover, setHover] = useState<Candle | null>(null);
  const titleId = useId();

  const geometry = useMemo(() => {
    if (candles.length === 0) return null;

    const first = candles[0]!.t;
    const last = candles[candles.length - 1]!.t;
    const lows = candles.map((c) => c.close);
    const min = Math.min(...lows);
    const max = Math.max(...lows);
    // A flat series has zero range; give it one so the scale does not divide
    // by zero and the line sits mid-height.
    const range = max - min || Math.abs(max) || 1;
    const span = last - first || 1;

    const innerW = WIDTH - PAD.left - PAD.right;
    const innerH = HEIGHT - PAD.top - PAD.bottom;

    const x = (t: number) => PAD.left + ((t - first) / span) * innerW;
    const y = (v: number) =>
      PAD.top + innerH - ((v - min) / range) * innerH * 0.9 - innerH * 0.05;

    const d = candles
      .map((c, i) => `${i === 0 ? "M" : "L"}${x(c.t).toFixed(2)},${y(c.close).toFixed(2)}`)
      .join(" ");

    return { x, y, d, first, last, min, max };
  }, [candles]);

  if (!geometry) {
    return (
      <div className="rounded-md border border-line p-4 text-xs text-muted">
        No price history for {poolName} in this window.
      </div>
    );
  }

  const markerX = reachesOpening ? geometry.x(openedAt) : null;
  const description = `${poolName} price in ${quoteSymbol}, ${candles.length} points from ${formatDate(geometry.first)} to ${formatDate(geometry.last)}.`;

  return (
    <figure className="m-0">
      <figcaption className="flex flex-wrap items-baseline justify-between gap-2">
        <span id={titleId} className="text-xs font-medium text-ink">
          {poolName} price
        </span>
        <span className="text-xs text-muted">in {quoteSymbol}</span>
      </figcaption>

      <svg
        role="img"
        // aria-labelledby would win over aria-label and leave the name as
        // the short visible title; the full description is what a screen
        // reader needs, since it cannot see the line.
        aria-label={description}
        viewBox={`0 0 ${WIDTH} ${HEIGHT}`}
        className="mt-2 w-full"
        onMouseLeave={() => setHover(null)}
        onMouseMove={(event) => {
          const rect = event.currentTarget.getBoundingClientRect();
          const ratio = (event.clientX - rect.left) / rect.width;
          const index = Math.round(ratio * (candles.length - 1));
          setHover(candles[Math.min(Math.max(index, 0), candles.length - 1)] ?? null);
        }}
      >
        <line
          x1={PAD.left}
          x2={WIDTH - PAD.right}
          y1={HEIGHT - PAD.bottom}
          y2={HEIGHT - PAD.bottom}
          stroke="var(--color-line)"
          strokeWidth={1}
        />

        {markerX !== null && (
          <g data-marker="opened">
            <line
              x1={markerX}
              x2={markerX}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              stroke="var(--color-muted)"
              strokeWidth={1}
              strokeDasharray="3 3"
            />
            <text
              x={markerX + 4}
              y={PAD.top + 10}
              fontSize={10}
              fill="var(--color-muted)"
            >
              Opened
            </text>
          </g>
        )}

        <path
          data-series="close"
          d={geometry.d}
          fill="none"
          stroke={SERIES}
          strokeWidth={2}
          strokeLinejoin="round"
          strokeLinecap="round"
        />

        {/* A direct label at the line's end: the magnitude reference, without
            an axis competing with the data. */}
        <text
          x={WIDTH - PAD.right}
          y={geometry.y(candles[candles.length - 1]!.close) - 6}
          textAnchor="end"
          fontSize={11}
          fontWeight={600}
          fill="var(--color-ink)"
        >
          {formatPrice(candles[candles.length - 1]!.close)}
        </text>
        <text
          x={PAD.left}
          y={HEIGHT - PAD.bottom + 13}
          fontSize={10}
          fill="var(--color-muted)"
        >
          low {formatPrice(geometry.min)}
        </text>
        <text
          x={WIDTH - PAD.right}
          y={HEIGHT - PAD.bottom + 13}
          textAnchor="end"
          fontSize={10}
          fill="var(--color-muted)"
        >
          high {formatPrice(geometry.max)}
        </text>

        {hover && (
          <g>
            <line
              x1={geometry.x(hover.t)}
              x2={geometry.x(hover.t)}
              y1={PAD.top}
              y2={HEIGHT - PAD.bottom}
              stroke="var(--color-line)"
              strokeWidth={1}
            />
            <circle
              cx={geometry.x(hover.t)}
              cy={geometry.y(hover.close)}
              r={4}
              fill={SERIES}
              stroke="var(--color-surface)"
              strokeWidth={2}
            />
          </g>
        )}
      </svg>

      <div className="mt-1 flex flex-wrap items-baseline justify-between gap-2 text-[11px] text-muted">
        <span>
          {hover
            ? `${formatDate(hover.t)} · ${formatPrice(hover.close)} ${quoteSymbol}`
            : `${formatDate(geometry.first)} – ${formatDate(geometry.last)}`}
        </span>
        <button
          type="button"
          onClick={() => setShowTable((v) => !v)}
          className="underline decoration-dotted underline-offset-2 hover:text-ink focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-brand"
        >
          {showTable ? "Hide the numbers" : "Show the numbers"}
        </button>
      </div>

      {!reachesOpening && openedAt > 0 && (
        <p className="mt-1 text-[11px] text-caution">
          This position was opened before this window starts. Meteora returns
          at most 100 candles, so the opening cannot be shown.
        </p>
      )}

      {showTable && (
        <div className="mt-2 max-h-48 overflow-auto rounded-md border border-line">
          <table className="w-full text-left text-[11px]">
            <caption className="sr-only">{description}</caption>
            <thead className="sticky top-0 bg-surface text-muted">
              <tr>
                <th scope="col" className="px-3 py-1 font-medium">
                  Date
                </th>
                <th scope="col" className="px-3 py-1 font-medium">
                  Close ({quoteSymbol})
                </th>
              </tr>
            </thead>
            <tbody>
              {candles.map((c) => (
                <tr key={c.t} className="border-t border-line">
                  <td className="px-3 py-1 text-muted">{formatDate(c.t)}</td>
                  <td className="px-3 py-1 tabular-nums text-ink">
                    {formatPrice(c.close)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </figure>
  );
}
