import { describe, expect, it } from "vitest";
import { metadata } from "@/app/layout";

describe("page metadata", () => {
  it("has a title and a description", () => {
    expect(metadata.title).toBeTruthy();
    expect(String(metadata.description).length).toBeGreaterThan(50);
  });

  it("sets metadataBase so relative OG URLs resolve", () => {
    expect(metadata.metadataBase).toBeInstanceOf(URL);
  });

  it("describes itself for social cards", () => {
    // Next's Metadata type models openGraph/twitter as unions, so narrow to the
    // shape we actually set rather than reaching through an optional chain.
    const og = metadata.openGraph as { title?: unknown; description?: unknown; type?: unknown };
    const twitter = metadata.twitter as { card?: unknown };
    expect(og.title).toBeTruthy();
    expect(og.description).toBeTruthy();
    expect(og.type).toBe("website");
    expect(twitter.card).toBe("summary_large_image");
  });

  it("declares a canonical URL", () => {
    expect(metadata.alternates?.canonical).toBeTruthy();
  });

  it("tells crawlers what to do", () => {
    expect(metadata.robots).toBeTruthy();
  });

  it("names the application and its keywords", () => {
    expect(metadata.applicationName).toBeTruthy();
    expect(Array.isArray(metadata.keywords)).toBe(true);
  });

  it("does not claim returns anywhere in the metadata", () => {
    const text = JSON.stringify(metadata).toLowerCase();
    for (const banned of ["apy", "yield", "earn ", "profit", "guaranteed"]) {
      expect(text, `metadata must not advertise "${banned}"`).not.toContain(banned);
    }
  });
});
