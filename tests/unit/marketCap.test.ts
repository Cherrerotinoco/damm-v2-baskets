import { describe, expect, it } from "vitest";
import { marketCapSeries, quoteIsDollar } from "@/lib/marketCap";
import { indexSeries } from "@/lib/indexSeries";

const T = 1_797_000_000;
const DAY = 86_400;

function candles(...closes: number[]) {
  return closes.map((close, i) => ({ t: T + i * DAY, close, volume: 0 }));
}

describe("marketCapSeries", () => {
  it("anchors the last point to the market cap the indexer reports", () => {
    const series = marketCapSeries(indexSeries(candles(1, 2)), 2_000_000);
    expect(series.points[series.points.length - 1]!.value).toBeCloseTo(2_000_000, 2);
  });

  it("scales earlier points by the price ratio", () => {
    // Price doubled, so the cap at the start was half of today's.
    const series = marketCapSeries(indexSeries(candles(1, 2)), 2_000_000);
    expect(series.points[0]!.value).toBeCloseTo(1_000_000, 2);
  });

  it("keeps the same shape as the price series", () => {
    // Supply is assumed constant, so market cap is price times a constant.
    // Saying it reveals something the price chart does not would be false.
    const price = indexSeries(candles(1, 3, 2));
    const cap = marketCapSeries(price, 900);
    const priceShape = price.points.map((p) => p.value / price.points[0]!.value);
    const capShape = cap.points.map((p) => p.value / cap.points[0]!.value);
    for (const [i, s] of priceShape.entries()) {
      expect(capShape[i]).toBeCloseTo(s, 6);
    }
  });

  it("returns nothing without a market cap to anchor to", () => {
    expect(marketCapSeries(indexSeries(candles(1, 2)), 0).points).toEqual([]);
    expect(marketCapSeries(indexSeries(candles(1, 2)), null).points).toEqual([]);
  });

  it("returns nothing for an empty price series", () => {
    expect(marketCapSeries(indexSeries([]), 1_000).points).toEqual([]);
  });
});

describe("quoteIsDollar", () => {
  it("knows the dollar stablecoins", () => {
    expect(quoteIsDollar("USDC")).toBe(true);
    expect(quoteIsDollar("usdt")).toBe(true);
  });

  it("knows everything else is not", () => {
    // Converting a WBTC-quoted price to dollars assumes BTC did not move,
    // which it does. The UI has to say so.
    expect(quoteIsDollar("WBTC")).toBe(false);
    expect(quoteIsDollar("SOL")).toBe(false);
  });
});
