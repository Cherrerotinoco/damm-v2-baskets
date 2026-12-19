/**
 * Layout checks that need a real browser.
 *
 * jsdom has no layout engine, so geometry, overflow, touch-target size and
 * computed font size cannot be asserted in the jsdom suite. Everything here
 * runs against the production build in Chromium.
 */
import { afterAll, describe, expect, it } from "vitest";
import {
  closeBrowser,
  MIN_INPUT_FONT_PX,
  MIN_TARGET_PX,
  openPage,
  selectTokens,
  VIEWPORTS,
} from "./helpers";

afterAll(closeBrowser);

describe("no horizontal overflow", () => {
  for (const vp of VIEWPORTS) {
    it(`fits at ${vp.width}px (${vp.name})`, async () => {
      const page = await openPage(vp.width, vp.height);
      await selectTokens(page, 3);
      await page.fill("#deposit", "120000");
      await page.waitForTimeout(150);

      const offenders = await page.evaluate((width) => {
        const bad: { selector: string; right: number }[] = [];
        for (const el of document.querySelectorAll("body *")) {
          const rect = el.getBoundingClientRect();
          if (rect.width > 0 && rect.right > width + 0.5) {
            bad.push({
              selector: `${el.tagName.toLowerCase()}.${el.className.toString().split(" ")[0]}`,
              right: Math.round(rect.right),
            });
          }
        }
        return bad.slice(0, 5);
      }, vp.width);

      expect(offenders).toEqual([]);
      await page.close();
    });
  }
});

describe("touch targets", () => {
  for (const vp of VIEWPORTS) {
    it(`every control is at least ${MIN_TARGET_PX}px at ${vp.width}px`, async () => {
      const page = await openPage(vp.width, vp.height);
      await selectTokens(page, 2);
      await page.waitForTimeout(150);

      const tooSmall = await page.evaluate((min) => {
        const selectors = [
          "li [role=checkbox]",
          "[role=radiogroup] [role=radio]",
          "#token-search",
          "#deposit",
          // WCAG 2.5.5 sizes the *target*: for a checkbox wrapped in a label,
          // the whole label is clickable, so that is the hit area to measure.
          "label:has(input[type=checkbox])",
          "input[type=range]",
        ];
        const bad: { selector: string; w: number; h: number }[] = [];
        for (const selector of selectors) {
          for (const el of document.querySelectorAll(selector)) {
            const r = el.getBoundingClientRect();
            if (r.height < min || r.width < min) {
              bad.push({
                selector,
                w: Math.round(r.width),
                h: Math.round(r.height),
              });
            }
          }
        }
        return bad;
      }, MIN_TARGET_PX);

      expect(tooSmall).toEqual([]);
      await page.close();
    });
  }
});

describe("text never collides", () => {
  for (const vp of VIEWPORTS) {
    it(`token rows keep badge and TVL apart at ${vp.width}px`, async () => {
      const page = await openPage(vp.width, vp.height);

      const overlaps = await page.evaluate(() => {
        const bad: { row: number; overlapPx: number }[] = [];
        document.querySelectorAll("[data-testid=token-row]").forEach((li, row) => {
          const badge = li.querySelector("[data-testid=token-badge]");
          const right = li.querySelector("[data-testid=token-metrics]");
          if (!badge || !right) return;
          const a = badge.getBoundingClientRect();
          const b = right.getBoundingClientRect();
          if (a.right > b.left) {
            bad.push({ row, overlapPx: Math.round(a.right - b.left) });
          }
        });
        return bad;
      });

      expect(overlaps).toEqual([]);
      await page.close();
    });
  }
});

describe("inputs are usable on a phone", () => {
  it("never uses a font small enough to make iOS zoom", async () => {
    const page = await openPage(375, 812);
    await selectTokens(page, 1);
    await page.waitForTimeout(150);

    const small = await page.evaluate((min) => {
      // iOS zooms only for text-entry controls. A checkbox, radio or range
      // never triggers it, whatever font it inherits.
      const TEXT_ENTRY = new Set([
        "text",
        "search",
        "number",
        "email",
        "password",
        "tel",
        "url",
      ]);
      const bad: { id: string; fontSize: string }[] = [];
      for (const el of document.querySelectorAll("input, select, textarea")) {
        if (el instanceof HTMLInputElement && !TEXT_ENTRY.has(el.type)) continue;
        const fontSize = getComputedStyle(el).fontSize;
        if (parseFloat(fontSize) < min) {
          bad.push({ id: el.id || el.getAttribute("type") || "?", fontSize });
        }
      }
      return bad;
    }, MIN_INPUT_FONT_PX);

    expect(small).toEqual([]);
    await page.close();
  });

  it("leaves the search field wide enough to read what you typed", async () => {
    const page = await openPage(320, 568);
    await page.fill("#token-search", "INSCRIBOOR");
    await page.waitForTimeout(150);

    const field = await page.evaluate(() => {
      const el = document.querySelector("#token-search") as HTMLInputElement;
      return { clientWidth: el.clientWidth, scrollWidth: el.scrollWidth };
    });

    // A ten-character symbol is the realistic worst case in this list; it must
    // not scroll out of sight while being typed.
    expect(field.scrollWidth).toBeLessThanOrEqual(field.clientWidth);
    expect(field.clientWidth).toBeGreaterThanOrEqual(200);
    await page.close();
  });
});

describe("layout uses the width it is given", () => {
  it("goes two-column at tablet portrait, not only at laptop width", async () => {
    const page = await openPage(768, 1024);
    const columns = await page.evaluate(
      () =>
        getComputedStyle(document.querySelector("[data-testid=builder-grid]") as Element)
          .gridTemplateColumns,
    );
    // A single track means the basket panel is pushed a full screen below the
    // token list, which breaks the tap-then-see-the-result loop.
    expect(columns.trim().split(/\s+/)).toHaveLength(2);
    await page.close();
  });

  it("keeps the basket panel on screen once tokens are selected", async () => {
    const page = await openPage(768, 1024);
    await selectTokens(page, 3);
    await page.waitForTimeout(150);
    const asideTop = await page.evaluate(
      () => (document.querySelector("[data-testid=basket-panel]") as Element).getBoundingClientRect().top,
    );
    expect(asideTop).toBeLessThan(1024);
    await page.close();
  });
});
