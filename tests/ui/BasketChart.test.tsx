import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { BasketChart, type BasketChartLeg } from "@/components/BasketChart";
import { expectNoAxeViolations } from "./axe";

const T = 1_797_000_000;
const DAY = 86_400;

function leg(over: Partial<BasketChartLeg> = {}): BasketChartLeg {
  return {
    poolName: "ETCHY-WBTC",
    symbol: "ETCHY",
    quoteSymbol: "WBTC",
    candles: [
      { t: T, close: 1, volume: 0 },
      { t: T + DAY, close: 1.5, volume: 0 },
    ],
    openedAt: T + DAY / 2,
    reachesOpening: true,
    marketCap: 2_000_000,
    ...over,
  };
}

function setup(legs: BasketChartLeg[] = [leg()]) {
  return render(<BasketChart legs={legs} />);
}

describe("BasketChart", () => {
  it("draws one panel per market", () => {
    const { container } = setup([
      leg(),
      leg({ poolName: "BCAT-WBTC", symbol: "BCAT" }),
    ]);
    expect(container.querySelectorAll("figure")).toHaveLength(2);
  });

  it("reports each market's change over the window", () => {
    setup();
    expect(screen.getByText("+50.0%")).toBeInTheDocument();
  });

  it("says the panels share a scale, so shapes can be compared", () => {
    setup();
    expect(screen.getByText(/share one scale/i)).toBeInTheDocument();
  });

  it("marks where each position was opened", () => {
    const { container } = setup();
    expect(container.querySelector("[data-marker=opened]")).not.toBeNull();
  });

  it("omits the marker when the opening predates the window", () => {
    const { container } = setup([leg({ reachesOpening: false })]);
    expect(container.querySelector("[data-marker=opened]")).toBeNull();
  });

  it("shows price by default, in the pair's quote asset", () => {
    setup();
    expect(screen.getByText(/1\.5 WBTC/)).toBeInTheDocument();
  });

  it("switches to market cap on request", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("radio", { name: /market cap/i }));
    expect(screen.getByText("$2.00M")).toBeInTheDocument();
  });

  it("admits market cap is the price curve in other units", async () => {
    // Supply is held constant, so the shape cannot differ. Implying it
    // reveals something new would be a lie.
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("radio", { name: /market cap/i }));
    expect(screen.getByText(/same shape as the price one/i)).toBeInTheDocument();
    expect(screen.getByText(/assumes the supply did not move/i)).toBeInTheDocument();
  });

  it("warns that a non-dollar quote makes the conversion approximate", async () => {
    const user = userEvent.setup();
    setup();
    await user.click(screen.getByRole("radio", { name: /market cap/i }));
    expect(screen.getByText(/held its dollar value/i)).toBeInTheDocument();
  });

  it("does not warn about the quote when it is already dollars", async () => {
    const user = userEvent.setup();
    setup([leg({ quoteSymbol: "USDC", poolName: "ETCHY-USDC" })]);
    await user.click(screen.getByRole("radio", { name: /market cap/i }));
    expect(screen.queryByText(/held its dollar value/i)).toBeNull();
  });

  it("says when a market reports no cap at all", async () => {
    const user = userEvent.setup();
    setup([leg({ marketCap: null })]);
    await user.click(screen.getByRole("radio", { name: /market cap/i }));
    expect(screen.getByText(/report no market cap/i)).toBeInTheDocument();
  });

  it("says so when no market has any history", () => {
    setup([leg({ candles: [] })]);
    expect(screen.getByText(/no price history/i)).toBeInTheDocument();
  });

  it("describes each panel for a screen reader", () => {
    setup();
    expect(
      screen.getByRole("img", { name: /ETCHY-WBTC, up 50\.0 percent/i }),
    ).toBeInTheDocument();
  });

  it("has no axe violations in either mode", async () => {
    const user = userEvent.setup();
    const { container } = setup([leg(), leg({ poolName: "BCAT-WBTC" })]);
    await expectNoAxeViolations(container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
    await user.click(screen.getByRole("radio", { name: /market cap/i }));
    await expectNoAxeViolations(container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });
});
