import { chromium, type Browser, type Page } from "playwright";

export const BASE_URL = "http://localhost:3101";

/** Viewports the layout must survive. */
export const VIEWPORTS = [
  { name: "small phone", width: 320, height: 568 },
  { name: "phone", width: 375, height: 812 },
  { name: "large phone", width: 414, height: 896 },
  { name: "tablet portrait", width: 768, height: 1024 },
  { name: "tablet landscape", width: 1024, height: 768 },
  { name: "laptop", width: 1280, height: 800 },
  { name: "desktop", width: 1920, height: 1080 },
] as const;

/** WCAG 2.5.5 target size. */
export const MIN_TARGET_PX = 44;
/** Below this, iOS Safari zooms the viewport when a field takes focus. */
export const MIN_INPUT_FONT_PX = 16;

let browser: Browser | undefined;

export async function getBrowser(): Promise<Browser> {
  // Most machines use the browser Playwright installed itself
  // (`npx playwright install chromium`). Set PLAYWRIGHT_CHROMIUM_PATH when
  // Chromium lives somewhere else, as it does in CI sandboxes.
  const executablePath = process.env.PLAYWRIGHT_CHROMIUM_PATH;
  browser ??= await chromium.launch(
    executablePath ? { executablePath, args: ["--no-sandbox"] } : {},
  );
  return browser;
}

export async function closeBrowser(): Promise<void> {
  await browser?.close();
  browser = undefined;
}

export async function openPage(width: number, height: number): Promise<Page> {
  const page = await (await getBrowser()).newPage({
    viewport: { width, height },
    deviceScaleFactor: 1,
  });
  await page.goto(BASE_URL, { waitUntil: "networkidle" });
  await page.waitForSelector("li [role=checkbox]", { timeout: 30_000 });
  return page;
}

/** Selects the first `count` tokens so the basket panel renders. */
export async function selectTokens(page: Page, count: number): Promise<void> {
  const toggles = await page.$$("li [role=checkbox]");
  for (const toggle of toggles.slice(0, count)) {
    await toggle.click();
    await page.waitForTimeout(80);
  }
}
