import { describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AmountInput } from "@/components/AmountInput";
import { expectNoAxeViolations } from "./axe";

const WBTC = { symbol: "WBTC", decimals: 8 };

function setup(props: Partial<React.ComponentProps<typeof AmountInput>> = {}) {
  const onChange = vi.fn();
  const utils = render(
    <AmountInput
      symbol={WBTC.symbol}
      decimals={WBTC.decimals}
      balance={8_680_000n}
      value=""
      onChange={onChange}
      unitPrice={47_228.79}
      {...props}
    />,
  );
  return { onChange, ...utils };
}

describe("AmountInput", () => {
  it("is labelled with the asset being contributed", () => {
    setup();
    expect(
      screen.getByRole("textbox", { name: /amount of WBTC to contribute/i }),
    ).toBeInTheDocument();
  });

  it("shows the balance actually held, in token units", () => {
    setup();
    expect(screen.getByText(/0\.0868 WBTC/)).toBeInTheDocument();
  });

  it("says when the balance is unknown rather than showing zero", () => {
    // Showing "0" when no wallet is attached reads as "you have nothing",
    // which is a different and wrong statement.
    setup({ balance: null });
    expect(screen.getByText(/connect a wallet/i)).toBeInTheDocument();
    expect(screen.queryByText(/0 WBTC/)).toBeNull();
  });

  it("fills a quarter of the balance", async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.click(screen.getByRole("button", { name: "25%" }));
    expect(onChange).toHaveBeenCalledWith("0.0217");
  });

  it("fills half the balance", async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.click(screen.getByRole("button", { name: "50%" }));
    expect(onChange).toHaveBeenCalledWith("0.0434");
  });

  it("fills the whole balance on Max", async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.click(screen.getByRole("button", { name: /max/i }));
    expect(onChange).toHaveBeenCalledWith("0.0868");
  });

  it("disables the shortcuts when there is no balance to take a share of", () => {
    setup({ balance: null });
    expect(screen.getByRole("button", { name: "25%" })).toBeDisabled();
    expect(screen.getByRole("button", { name: /max/i })).toBeDisabled();
  });

  it("shows what the amount is worth", () => {
    setup({ value: "0.05" });
    expect(screen.getByText(/\$2,361/)).toBeInTheDocument();
  });

  it("complains when the amount exceeds the balance", () => {
    setup({ value: "1" });
    const error = screen.getByRole("alert");
    expect(error).toHaveTextContent(/more than your balance/i);
  });

  it("complains when the amount is not a number", () => {
    setup({ value: "abc" });
    expect(screen.getByRole("alert")).toHaveTextContent(/not a valid amount/i);
  });

  it("stays quiet while the field is empty", () => {
    setup({ value: "" });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("does not complain about exceeding a balance it does not know", () => {
    setup({ value: "1", balance: null });
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("passes typed input straight through", async () => {
    const user = userEvent.setup();
    const { onChange } = setup();
    await user.type(
      screen.getByRole("textbox", { name: /amount of WBTC/i }),
      "0",
    );
    expect(onChange).toHaveBeenCalledWith("0");
  });

  it("has no axe violations, with or without an error", async () => {
    const clean = setup({ value: "0.01" });
    await expectNoAxeViolations(clean.container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
    clean.unmount();

    const erroring = setup({ value: "99" });
    await expectNoAxeViolations(erroring.container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });
});
