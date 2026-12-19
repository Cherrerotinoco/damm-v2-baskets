import { describe, expect, it } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { PoolPriceChart } from "@/components/PoolPriceChart";
import { expectNoAxeViolations } from "./axe";

const START = 1_797_000_000;
const DAY = 86_400;

function candles(n: number, from = START) {
  return Array.from({ length: n }, (_, i) => ({
    t: from + i * DAY,
    close: 100 + i,
    volume: 1_000,
  }));
}

function setup(props: Partial<React.ComponentProps<typeof PoolPriceChart>> = {}) {
  return render(
    <PoolPriceChart
      poolName="ETCHY-WBTC"
      quoteSymbol="WBTC"
      candles={candles(30)}
      openedAt={START + 10 * DAY}
      reachesOpening
      {...props}
    />,
  );
}

describe("PoolPriceChart", () => {
  it("names what is being plotted, in the right units", () => {
    setup();
    // "Performance" would be a lie: this is the pair's price, not the value
    // of a position in it.
    expect(screen.getByText(/ETCHY-WBTC price/i)).toBeInTheDocument();
    expect(screen.getByText(/in WBTC/i)).toBeInTheDocument();
  });

  it("draws one line for the price", () => {
    const { container } = setup();
    expect(container.querySelectorAll("path[data-series]")).toHaveLength(1);
  });

  it("marks where the position was opened", () => {
    const { container } = setup();
    expect(container.querySelector("[data-marker=opened]")).not.toBeNull();
    expect(screen.getByText(/opened/i)).toBeInTheDocument();
  });

  it("says when the opening is further back than the data goes", () => {
    const { container } = setup({ reachesOpening: false });
    expect(container.querySelector("[data-marker=opened]")).toBeNull();
    expect(
      screen.getByText(/opened before this window/i),
    ).toBeInTheDocument();
  });

  it("offers the numbers as a table, not only as a picture", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("button", { name: /show the numbers/i }));
    const table = screen.getByRole("table");
    expect(within(table).getAllByRole("row").length).toBeGreaterThan(1);
  });

  it("describes the chart for a screen reader", () => {
    setup();
    const figure = screen.getByRole("img", { name: /ETCHY-WBTC price/i });
    expect(figure).toHaveAccessibleName(/30 points/i);
  });

  it("says so when there is no history rather than drawing an empty box", () => {
    const { container } = setup({ candles: [] });
    expect(screen.getByText(/no price history/i)).toBeInTheDocument();
    expect(container.querySelector("path[data-series]")).toBeNull();
  });

  it("copes with a flat price without collapsing the scale", () => {
    // A zero-height range divides by zero in a naive scale.
    const flat = candles(5).map((c) => ({ ...c, close: 42 }));
    const { container } = setup({ candles: flat });
    const path = container.querySelector("path[data-series]");
    expect(path?.getAttribute("d")).not.toMatch(/NaN/);
  });

  it("copes with a single candle", () => {
    const { container } = setup({ candles: candles(1) });
    expect(container.querySelector("path[data-series]")?.getAttribute("d")).not.toMatch(
      /NaN/,
    );
  });

  it("labels the latest price, so the shape has a magnitude", () => {
    // Without a value anywhere the reader sees a shape and no scale, and has
    // to open the table to learn what they are looking at.
    setup();
    // Both the end label and the high read 129 here; the end label is the
    // bare value, the extremes are prefixed.
    expect(screen.getByText("129")).toBeInTheDocument();
  });

  it("shows the range the line spans", () => {
    setup();
    expect(screen.getByText(/low 100/)).toBeInTheDocument();
    expect(screen.getByText(/high 129/)).toBeInTheDocument();
  });

  it("has no axe violations", async () => {
    const { container } = setup();
    await expectNoAxeViolations(container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });
});
