import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { expectNoAxeViolations } from "./axe";

const PUBKEY = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

const useWallet = vi.fn();
const setShowModal = vi.fn();

// The Jupiter adapter pulls in Emotion, the wallet standard and browser-only
// APIs. We own the component, not the modal, so the two hooks it consumes are
// stubbed and the provider itself is exercised in the browser.
vi.mock("@jup-ag/wallet-adapter", () => ({
  useWallet: () => useWallet(),
  useUnifiedWalletContext: () => ({ setShowModal }),
}));

import { ConnectWallet } from "@/components/wallet/ConnectWallet";

function connected(overrides: Record<string, unknown> = {}) {
  return {
    connected: true,
    connecting: false,
    publicKey: { toBase58: () => PUBKEY },
    disconnect: vi.fn(),
    ...overrides,
  };
}

function disconnected(overrides: Record<string, unknown> = {}) {
  return {
    connected: false,
    connecting: false,
    publicKey: null,
    disconnect: vi.fn(),
    ...overrides,
  };
}

beforeEach(() => {
  useWallet.mockReset();
  setShowModal.mockReset();
});

describe("ConnectWallet", () => {
  it("offers to connect when no wallet is attached", () => {
    useWallet.mockReturnValue(disconnected());
    render(<ConnectWallet />);
    expect(
      screen.getByRole("button", { name: /connect wallet/i }),
    ).toBeInTheDocument();
  });

  it("opens the wallet chooser when asked", async () => {
    const user = userEvent.setup();
    useWallet.mockReturnValue(disconnected());
    render(<ConnectWallet />);
    await user.click(screen.getByRole("button", { name: /connect wallet/i }));
    expect(setShowModal).toHaveBeenCalledWith(true);
  });

  it("shows a connecting state that is not clickable twice", () => {
    useWallet.mockReturnValue(disconnected({ connecting: true }));
    render(<ConnectWallet />);
    const button = screen.getByRole("button", { name: /connecting/i });
    expect(button).toBeDisabled();
  });

  it("shows the shortened address once connected", () => {
    useWallet.mockReturnValue(connected());
    render(<ConnectWallet />);
    expect(screen.getByText("9WzD…AWWM")).toBeInTheDocument();
  });

  it("exposes the full address to assistive technology, not just the stub", () => {
    useWallet.mockReturnValue(connected());
    render(<ConnectWallet />);
    expect(
      screen.getByRole("button", { name: new RegExp(PUBKEY) }),
    ).toBeInTheDocument();
  });

  it("disconnects on request", async () => {
    const user = userEvent.setup();
    const disconnect = vi.fn();
    useWallet.mockReturnValue(connected({ disconnect }));
    render(<ConnectWallet />);
    await user.click(screen.getByRole("button", { name: /disconnect/i }));
    expect(disconnect).toHaveBeenCalled();
  });

  it("has no axe violations in either state", async () => {
    useWallet.mockReturnValue(disconnected());
    const first = render(<ConnectWallet />);
    await expectNoAxeViolations(first.container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
    first.unmount();

    useWallet.mockReturnValue(connected());
    const second = render(<ConnectWallet />);
    await expectNoAxeViolations(second.container, {
      skip: { "color-contrast": "needs layout, checked in the browser audit" },
    });
  });
});
