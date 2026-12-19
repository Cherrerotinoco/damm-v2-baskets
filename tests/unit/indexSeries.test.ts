import { describe, expect, it } from "vitest";
import { indexSeries, sharedDomain } from "@/lib/indexSeries";

const T = 1_797_000_000;
const DAY = 86_400;

function series(...closes: number[]) {
  return closes.map((close, i) => ({ t: T + i * DAY, close, volume: 0 }));
}

describe("indexSeries", () => {
  it("starts every series at 100", () => {
    expect(indexSeries(series(50, 55)).points[0]!.value).toBe(100);
    expect(indexSeries(series(0.00004, 0.00005)).points[0]!.value).toBe(100);
  });

  it("expresses later points as a percentage of the first", () => {
    const indexed = indexSeries(series(50, 75, 25));
    expect(indexed.points.map((p) => p.value)).toEqual([100, 150, 50]);
  });

  it("reports the change over the window", () => {
    expect(indexSeries(series(50, 75)).changePct).toBeCloseTo(50, 5);
    expect(indexSeries(series(50, 25)).changePct).toBeCloseTo(-50, 5);
  });

  it("handles a flat series", () => {
    const indexed = indexSeries(series(7, 7, 7));
    expect(indexed.points.map((p) => p.value)).toEqual([100, 100, 100]);
    expect(indexed.changePct).toBe(0);
  });

  it("refuses to index off a zero or negative base", () => {
    // Dividing by a zero first price yields Infinity, which plots as nothing
    // and reads as a bug.
    expect(indexSeries(series(0, 5)).points).toEqual([]);
    expect(indexSeries(series(-1, 5)).points).toEqual([]);
  });

  it("handles an empty series", () => {
    const indexed = indexSeries([]);
    expect(indexed.points).toEqual([]);
    expect(indexed.changePct).toBe(0);
  });

  it("handles a single point", () => {
    const indexed = indexSeries(series(42));
    expect(indexed.points.map((p) => p.value)).toEqual([100]);
    expect(indexed.changePct).toBe(0);
  });
});

describe("sharedDomain", () => {
  it("spans every series, so the small multiples are comparable", () => {
    const domain = sharedDomain([
      indexSeries(series(100, 150)),
      indexSeries(series(100, 60)),
    ]);
    expect(domain.min).toBeLessThanOrEqual(60);
    expect(domain.max).toBeGreaterThanOrEqual(150);
  });

  it("always includes the 100 baseline", () => {
    // Without it, two charts both rising look identical to two both falling.
    const domain = sharedDomain([indexSeries(series(100, 150, 180))]);
    expect(domain.min).toBeLessThanOrEqual(100);
  });

  it("gives a flat set of series a usable range", () => {
    const domain = sharedDomain([indexSeries(series(5, 5))]);
    expect(domain.max).toBeGreaterThan(domain.min);
  });

  it("copes with no series at all", () => {
    const domain = sharedDomain([]);
    expect(domain.max).toBeGreaterThan(domain.min);
  });
});
