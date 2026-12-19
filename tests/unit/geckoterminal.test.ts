import { describe, expect, it } from "vitest";
import {
  pickTimeframe,
  toCandles,
  type GeckoOhlcvResponse,
} from "@/lib/geckoterminal";

const DAY = 86_400;
const NOW = 1_797_692_107;

function response(rows: number[][]): GeckoOhlcvResponse {
  return { data: { attributes: { ohlcv_list: rows } } };
}

describe("toCandles", () => {
  it("maps the positional rows onto named fields", () => {
    // [timestamp, open, high, low, close, volume] — positional, so a
    // mis-indexed close silently plots the low.
    const [candle] = toCandles(response([[1_700_000_000, 1, 4, 0.5, 3, 900]]));
    expect(candle).toEqual({ t: 1_700_000_000, close: 3, volume: 900 });
  });

  it("returns oldest first, however the API ordered them", () => {
    // GeckoTerminal returns newest first; a chart drawn in that order runs
    // backwards.
    const candles = toCandles(
      response([
        [300, 1, 1, 1, 3, 0],
        [200, 1, 1, 1, 2, 0],
        [100, 1, 1, 1, 1, 0],
      ]),
    );
    expect(candles.map((c) => c.t)).toEqual([100, 200, 300]);
  });

  it("drops rows that are malformed rather than plotting NaN", () => {
    const candles = toCandles(
      response([
        [100, 1, 1, 1, 2, 0],
        [200, 1, 1, 1, null as unknown as number, 0],
        [] as unknown as number[],
      ]),
    );
    expect(candles).toEqual([{ t: 100, close: 2, volume: 0 }]);
  });

  it("handles an empty or absent list", () => {
    expect(toCandles(response([]))).toEqual([]);
    expect(toCandles({ data: { attributes: {} } })).toEqual([]);
    expect(toCandles({})).toEqual([]);
  });
});

describe("pickTimeframe", () => {
  it("uses minutes for a position opened today", () => {
    expect(pickTimeframe(NOW - 4 * 3_600, NOW).timeframe).toBe("minute");
  });

  it("uses hours for a span of days", () => {
    expect(pickTimeframe(NOW - 5 * DAY, NOW).timeframe).toBe("hour");
  });

  it("uses days for a span of months", () => {
    expect(pickTimeframe(NOW - 200 * DAY, NOW).timeframe).toBe("day");
  });

  it("never asks for more than the API allows", () => {
    for (const days of [0.1, 1, 10, 60, 200, 900, 5_000]) {
      expect(pickTimeframe(NOW - days * DAY, NOW).limit).toBeLessThanOrEqual(1_000);
      expect(pickTimeframe(NOW - days * DAY, NOW).limit).toBeGreaterThan(0);
    }
  });

  it("asks for enough points to cover the span", () => {
    const { limit, seconds } = pickTimeframe(NOW - 30 * DAY, NOW);
    expect(limit * seconds).toBeGreaterThanOrEqual(30 * DAY);
  });

  it("says when the span is too long to cover even at daily candles", () => {
    // 1000 daily candles is a little under three years.
    expect(pickTimeframe(NOW - 5_000 * DAY, NOW).coversSpan).toBe(false);
    expect(pickTimeframe(NOW - 200 * DAY, NOW).coversSpan).toBe(true);
  });

  it("copes with a missing or future opening", () => {
    expect(pickTimeframe(0, NOW).limit).toBeGreaterThan(0);
    expect(pickTimeframe(NOW + DAY, NOW).limit).toBeGreaterThan(0);
  });
});
