import { describe, expect, it } from "vitest";
import { shortenAddress } from "@/lib/address";

const PUBKEY = "9WzDXwBbmkg8ZTbNMqUxvQRAyrZzDsGYdLVL9zYtAWWM";

describe("shortenAddress", () => {
  it("keeps the ends, which is what people actually verify", () => {
    expect(shortenAddress(PUBKEY)).toBe("9WzD…AWWM");
  });

  it("honours a custom length", () => {
    expect(shortenAddress(PUBKEY, 6)).toBe("9WzDXw…YtAWWM");
  });

  it("leaves an address shorter than the window untouched", () => {
    expect(shortenAddress("abcd")).toBe("abcd");
    expect(shortenAddress("abcdefgh")).toBe("abcdefgh");
  });

  it("returns an empty string for nothing, rather than throwing", () => {
    expect(shortenAddress("")).toBe("");
    expect(shortenAddress(undefined)).toBe("");
    expect(shortenAddress(null)).toBe("");
  });
});
