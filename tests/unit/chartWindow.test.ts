import { describe, expect, it } from "vitest";
import { MAX_CANDLES, chartWindow, TIMEFRAMES } from "@/lib/chartWindow";

const HOUR = 3_600;
const DAY = 86_400;
const NOW = 1_797_692_107;

describe("chartWindow", () => {
  it("never asks for more candles than the API will return", () => {
    // Over 100 candles the endpoint returns an empty array rather than a
    // truncated series, so a window that overshoots shows nothing at all.
    for (const daysAgo of [1, 5, 30, 99, 100, 200, 400, 1_000]) {
      const w = chartWindow(NOW - daysAgo * DAY, NOW);
      const span = w.endTime - w.startTime;
      expect(span / w.seconds, `${daysAgo} days`).toBeLessThanOrEqual(MAX_CANDLES);
    }
  });

  it("uses a fine interval for a position opened hours ago", () => {
    expect(chartWindow(NOW - 6 * HOUR, NOW).timeframe).toBe("5m");
  });

  it("steps up the interval as the span grows", () => {
    const seen = [1, 3, 10, 40, 90].map((d) => chartWindow(NOW - d * DAY, NOW).timeframe);
    // Monotonic: a longer span never gets a finer interval.
    const order = TIMEFRAMES.map((t) => t.id);
    const indices = seen.map((t) => order.indexOf(t));
    expect(indices).toEqual([...indices].sort((a, b) => a - b));
  });

  it("only uses intervals the API accepts", () => {
    // 15m and 7d are rejected by the endpoint; asking for one returns a
    // non-JSON error body.
    const accepted = ["5m", "1h", "4h", "12h", "24h"];
    for (const daysAgo of [0.1, 1, 7, 30, 99, 500]) {
      expect(accepted).toContain(chartWindow(NOW - daysAgo * DAY, NOW).timeframe);
    }
  });

  it("reaches back to the opening when it can", () => {
    const openedAt = NOW - 20 * DAY;
    const w = chartWindow(openedAt, NOW);
    expect(w.startTime).toBeLessThanOrEqual(openedAt);
    expect(w.reachesOpening).toBe(true);
  });

  it("admits when the opening is out of reach", () => {
    // Daily candles cap the span at about 100 days. A position older than
    // that cannot have its opening marked, and saying so beats drawing a
    // marker at the left edge as though it were the truth.
    const w = chartWindow(NOW - 400 * DAY, NOW);
    expect(w.reachesOpening).toBe(false);
    expect(w.startTime).toBeGreaterThan(NOW - 400 * DAY);
  });

  it("leaves room before the opening, so the marker is not on the edge", () => {
    const openedAt = NOW - 10 * DAY;
    const w = chartWindow(openedAt, NOW);
    expect(w.startTime).toBeLessThan(openedAt);
  });

  it("copes with an opening in the future", () => {
    // Clock skew between the indexer and the browser should not produce a
    // negative span.
    const w = chartWindow(NOW + DAY, NOW);
    expect(w.endTime).toBeGreaterThan(w.startTime);
    expect(w.reachesOpening).toBe(false);
  });

  it("copes with a missing opening time", () => {
    const w = chartWindow(0, NOW);
    expect(w.endTime).toBeGreaterThan(w.startTime);
    expect(w.reachesOpening).toBe(false);
  });
});
