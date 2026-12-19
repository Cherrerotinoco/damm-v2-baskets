/**
 * Choosing a window for Meteora's OHLCV endpoint.
 *
 * The endpoint has a hard limit of 100 candles, and exceeding it returns an
 * empty array rather than a truncated series or an error. A naive client asks
 * for a year of daily candles and renders "no data" for a pool with eighteen
 * months of history. So the interval is chosen to fit the span, never the
 * other way round.
 *
 * Verified against the live API: 99 days of 24h candles returns 100 points,
 * 100 days returns none. 15m and 7d are not accepted intervals.
 */

export const MAX_CANDLES = 100;

/** Intervals the endpoint accepts, finest first. */
export const TIMEFRAMES = [
  { id: "5m", seconds: 300 },
  { id: "1h", seconds: 3_600 },
  { id: "4h", seconds: 14_400 },
  { id: "12h", seconds: 43_200 },
  { id: "24h", seconds: 86_400 },
] as const;

export type Timeframe = (typeof TIMEFRAMES)[number]["id"];

export type ChartWindow = {
  timeframe: Timeframe;
  seconds: number;
  startTime: number;
  endTime: number;
  /** Whether the window actually reaches back to when the position opened. */
  reachesOpening: boolean;
};

/**
 * A window that covers from `openedAt` to `now` where the candle limit allows.
 *
 * Leaves a tenth of the span before the opening so its marker does not sit on
 * the chart's edge, and reports honestly when the opening is out of reach
 * rather than drawing the marker at the left edge as if it were the truth.
 */
export function chartWindow(openedAt: number, now: number): ChartWindow {
  const hasOpening = openedAt > 0 && openedAt < now;
  // A tenth of breathing room before the opening, or a day's worth of
  // context when there is no opening to anchor to.
  const desiredSpan = hasOpening
    ? Math.ceil((now - openedAt) * 1.1)
    : 7 * 86_400;

  const chosen =
    TIMEFRAMES.find((tf) => desiredSpan / tf.seconds <= MAX_CANDLES) ??
    TIMEFRAMES[TIMEFRAMES.length - 1]!;

  const maxSpan = chosen.seconds * MAX_CANDLES;
  const span = Math.min(desiredSpan, maxSpan);
  const startTime = now - span;

  return {
    timeframe: chosen.id,
    seconds: chosen.seconds,
    startTime,
    endTime: now,
    reachesOpening: hasOpening && startTime < openedAt,
  };
}
