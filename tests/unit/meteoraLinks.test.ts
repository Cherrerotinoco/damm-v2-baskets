import { describe, expect, it } from "vitest";
import { poolUrl, portfolioUrl, safePoolUrl } from "@/lib/meteoraLinks";

const POOL = "GXDY5bnnkzWsNrQX15faXe1pGDuxp5bGRU4fXKoNfPiQ";

describe("meteora deep links", () => {
  it("points at the DAMM v2 pool page", () => {
    expect(poolUrl(POOL)).toBe(`https://app.meteora.ag/dammv2/${POOL}`);
  });

  it("always uses https on meteora's own domain", () => {
    const url = new URL(poolUrl(POOL));
    expect(url.protocol).toBe("https:");
    expect(url.hostname).toBe("app.meteora.ag");
  });

  it("refuses anything that is not a plausible base58 address", () => {
    expect(() => poolUrl("")).toThrow();
    expect(() => poolUrl("../../evil")).toThrow();
    expect(() => poolUrl("https://evil.example")).toThrow();
    expect(() => poolUrl("0OIl+/=")).toThrow();
  });

  it("links to the wallet's own portfolio", () => {
    expect(portfolioUrl()).toBe("https://app.meteora.ag/portfolio");
  });
});

describe("safePoolUrl", () => {
  it("returns a url for a valid address", () => {
    expect(safePoolUrl(POOL)).toBe(`https://app.meteora.ag/dammv2/${POOL}`);
  });

  it("returns null rather than throwing on a bad one", () => {
    expect(safePoolUrl("../../evil")).toBeNull();
    expect(safePoolUrl("")).toBeNull();
  });
});
