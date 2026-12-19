/**
 * SEO artefacts, checked as they are actually served.
 *
 * The jsdom suite asserts the `metadata` object; that is not the same thing.
 * A `twitter:card` of summary_large_image with no image behind it passes any
 * object check and still renders an imageless card, and a favicon referenced
 * but absent is a 404 in every visitor's console.
 */
import { afterAll, describe, expect, it } from "vitest";
import { BASE_URL, closeBrowser, getBrowser } from "./helpers";

afterAll(closeBrowser);

async function headContent(path: string, selector: string): Promise<string | null> {
  const page = await (await getBrowser()).newPage();
  await page.goto(`${BASE_URL}${path}`, { waitUntil: "domcontentloaded" });
  const content = await page.getAttribute(selector, "content");
  await page.close();
  return content;
}

async function fetchPath(path: string) {
  const res = await fetch(`${BASE_URL}${path}`);
  return { status: res.status, type: res.headers.get("content-type") ?? "", body: await res.text() };
}

describe("crawler files", () => {
  it("serves robots.txt", async () => {
    const res = await fetchPath("/robots.txt");
    expect(res.status).toBe(200);
    expect(res.body).toMatch(/user-agent/i);
    expect(res.body).toMatch(/sitemap:/i);
  });

  it("serves a sitemap listing both pages", async () => {
    const res = await fetchPath("/sitemap.xml");
    expect(res.status).toBe(200);
    expect(res.body).toContain("<urlset");
    expect(res.body).toMatch(/<loc>[^<]*\/<\/loc>/);
    expect(res.body).toMatch(/<loc>[^<]*\/positions<\/loc>/);
  });

  it("does not point crawlers at localhost", async () => {
    // NEXT_PUBLIC_SITE_URL falls back to localhost when unset, and shipping
    // that advertises a canonical nobody can reach. The suite builds with an
    // origin configured, so nothing here may fall back.
    const res = await fetchPath("/sitemap.xml");
    expect(res.body).not.toContain("localhost");
  });
});

describe("icons", () => {
  it("serves a favicon rather than 404ing on every visit", async () => {
    const res = await fetchPath("/icon.png");
    expect(res.status).toBe(200);
    expect(res.type).toMatch(/image\/png/);
  });

  it("references the icon from the document", async () => {
    const page = await (await getBrowser()).newPage();
    await page.goto(BASE_URL, { waitUntil: "domcontentloaded" });
    const hrefs = await page.$$eval('link[rel~="icon"]', (links) =>
      links.map((l) => l.getAttribute("href")),
    );
    await page.close();
    expect(hrefs.length).toBeGreaterThan(0);
  });
});

describe("social cards", () => {
  it("backs its summary_large_image claim with an image", async () => {
    expect(await headContent("/", 'meta[name="twitter:card"]')).toBe(
      "summary_large_image",
    );
    const og = await headContent("/", 'meta[property="og:image"]');
    expect(og).toBeTruthy();
  });

  it("serves that image", async () => {
    const url = await headContent("/", 'meta[property="og:image"]');
    // og:image is absolute against the configured origin, which is not the
    // port this suite serves on. What matters here is that the app serves the
    // asset at that path.
    const res = await fetch(`${BASE_URL}${new URL(url!).pathname}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toMatch(/image\/png/);
  });

  it("declares the image's dimensions, so cards reserve the right space", async () => {
    expect(await headContent("/", 'meta[property="og:image:width"]')).toBe("1200");
    expect(await headContent("/", 'meta[property="og:image:height"]')).toBe("630");
  });

  it("gives the positions page its own title and canonical", async () => {
    const page = await (await getBrowser()).newPage();
    await page.goto(`${BASE_URL}/positions`, { waitUntil: "domcontentloaded" });
    const title = await page.title();
    const canonical = await page.getAttribute('link[rel="canonical"]', "href");
    await page.close();
    expect(title).toMatch(/positions/i);
    expect(canonical).toMatch(/\/positions$/);
  });
});
