import { describe, expect, it } from "vitest";
import { TVL_FLOORS, defaultTvlFloor, formatTvlFloor } from "@/lib/tvlFilter";

describe("TVL floors", () => {
  it("offers an explicit set of thresholds, lowest first", () => {
    const values = TVL_FLOORS.map((f) => f.value);
    expect(values).toEqual([...values].sort((a, b) => a - b));
    expect(values[0]).toBe(0);
  });

  it("defaults to a floor that is not zero", () => {
    // The default must exclude dust, or the first thing a new user sees is a
    // list of pools they cannot meaningfully enter.
    expect(defaultTvlFloor()).toBeGreaterThan(0);
    expect(TVL_FLOORS.map((f) => f.value)).toContain(defaultTvlFloor());
  });

  it("labels every threshold in money, not in raw numbers", () => {
    for (const floor of TVL_FLOORS) {
      expect(floor.label).toMatch(floor.value === 0 ? /no minimum/i : /^\$/);
    }
  });

  it("describes the active floor for the results line", () => {
    expect(formatTvlFloor(0)).toMatch(/no minimum/i);
    expect(formatTvlFloor(10_000)).toBe("$10k");
    expect(formatTvlFloor(250_000)).toBe("$250k");
  });
});
