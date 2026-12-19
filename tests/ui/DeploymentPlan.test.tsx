import { describe, expect, it } from "vitest";
import { render, screen } from "@testing-library/react";
import { DeploymentPlan } from "@/components/DeploymentPlan";
import { expectNoAxeViolations } from "./axe";

const WBTC = { symbol: "WBTC", decimals: 8 };

function setup(props: Partial<React.ComponentProps<typeof DeploymentPlan>> = {}) {
  return render(
    <DeploymentPlan
      quoteSymbol={WBTC.symbol}
      quoteDecimals={WBTC.decimals}
      deposit={10_000_000n}
      legs={[
        { poolAddress: "pool-a", symbol: "ETCHY", weightBps: 6_000 },
        { poolAddress: "pool-b", symbol: "BCAT", weightBps: 4_000 },
      ]}
      {...props}
    />,
  );
}

describe("DeploymentPlan", () => {
  it("shows what each market receives", () => {
    setup();
    expect(screen.getByText(/0\.06 WBTC/)).toBeInTheDocument();
    expect(screen.getByText(/0\.04 WBTC/)).toBeInTheDocument();
  });

  it("spells out the swap, because half the deposit changes asset", () => {
    setup();
    // Someone depositing WBTC should not discover afterwards that half of it
    // became a memecoin.
    expect(screen.getAllByText(/swap/i).length).toBeGreaterThan(0);
    expect(screen.getByText(/0\.03 WBTC/)).toBeInTheDocument();
  });

  it("says how many times the wallet will ask for a signature", () => {
    setup();
    expect(screen.getByText(/4 transactions/i)).toBeInTheDocument();
  });

  it("states plainly that nothing has been signed", () => {
    setup();
    expect(screen.getByText(/nothing has been signed/i)).toBeInTheDocument();
  });

  it("is honest that executing is not built yet", () => {
    // A button that looks live but does nothing is worse than no button.
    setup();
    expect(screen.queryByRole("button", { name: /deploy|execute|confirm/i })).toBeNull();
    expect(screen.getByText(/not implemented yet/i)).toBeInTheDocument();
  });

  it("refuses to show a plan it cannot execute", () => {
    setup({ legs: [{ poolAddress: "p", symbol: "X", weightBps: 9_000 }] });
    const problem = screen.getByRole("alert");
    expect(problem).toHaveTextContent(/90\.00% rather than 100%/);
  });

  it("warns about a deposit too small to split", () => {
    setup({ deposit: 1n });
    expect(screen.getByRole("alert")).toHaveTextContent(/too small to split/i);
  });

  it("shows nothing at all before an amount is entered", () => {
    const { container } = setup({ deposit: 0n });
    expect(container).toBeEmptyDOMElement();
  });

  it("has no axe violations", async () => {
    const { container } = setup();
    await expectNoAxeViolations(container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });
});
