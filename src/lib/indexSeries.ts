import type { Candle } from "@/components/PoolPriceChart";

/**
 * Rebasing a price series to 100 at its first point.
 *
 * Pairs quoted in different assets have incomparable prices — 0.000034 WBTC
 * against 3.2 SOL says nothing about which moved more. Indexing to a common
 * base is the one way to put them on a shared axis without inventing a
 * number, and it is what the dataviz guidance calls for when two measures
 * have different scales.
 */

export type IndexedPoint = { t: number; value: number; raw: number };

export type IndexedSeries = {
  points: IndexedPoint[];
  /** Percentage change across the window. */
  changePct: number;
};

export function indexSeries(candles: Candle[]): IndexedSeries {
  const base = candles[0]?.close;
  // A zero or negative base gives Infinity or a sign flip, which plots as a
  // gap and reads as a bug rather than as missing data.
  if (!base || base <= 0) return { points: [], changePct: 0 };

  const points = candles.map((c) => ({
    t: c.t,
    value: (c.close / base) * 100,
    raw: c.close,
  }));

  const last = points[points.length - 1]!.value;
  return { points, changePct: last - 100 };
}

export type Domain = { min: number; max: number };

/**
 * One y-range covering every series, always including the 100 baseline.
 *
 * Without the baseline, small multiples auto-scale individually and two
 * charts that both rose look the same as two that both fell.
 */
export function sharedDomain(all: IndexedSeries[]): Domain {
  const values = all.flatMap((s) => s.points.map((p) => p.value));
  if (values.length === 0) return { min: 90, max: 110 };

  let min = Math.min(100, ...values);
  let max = Math.max(100, ...values);
  if (max - min < 1) {
    min -= 1;
    max += 1;
  }
  // A tenth of headroom so lines do not touch the frame.
  const pad = (max - min) * 0.1;
  return { min: min - pad, max: max + pad };
}
