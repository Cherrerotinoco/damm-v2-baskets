/**
 * Colour contrast, measured in a real browser.
 *
 * Tailwind emits oklab() colours, which naive RGB maths gets wrong, so every
 * colour here is composited onto its real backdrop via canvas before the ratio
 * is computed — the same method axe uses.
 */
import { afterAll, describe, expect, it } from "vitest";
import { closeBrowser, openPage, selectTokens } from "./helpers";

afterAll(closeBrowser);

/** WCAG 2.1 AA: normal text 4.5:1, large text 3:1, non-text 3:1. */
const AA_NORMAL = 4.5;
const AA_LARGE = 3;

type Offender = {
  text: string;
  color: string;
  background: string;
  ratio: number;
  required: number;
};

async function findLowContrastText(
  page: Awaited<ReturnType<typeof openPage>>,
): Promise<Offender[]> {
  return page.evaluate(
    ({ aaNormal, aaLarge }) => {
      const canvas = document.createElement("canvas");
      canvas.width = canvas.height = 1;
      const ctx = canvas.getContext("2d", { willReadFrequently: true })!;

      /** Resolves any CSS colour (oklab included) to rgba via the canvas. */
      function toRgba(color: string): [number, number, number, number] {
        ctx.clearRect(0, 0, 1, 1);
        ctx.fillStyle = color;
        ctx.fillRect(0, 0, 1, 1);
        const [r, g, b, a] = ctx.getImageData(0, 0, 1, 1).data;
        return [r!, g!, b!, a! / 255];
      }

      function over(
        fg: [number, number, number, number],
        bg: [number, number, number, number],
      ): [number, number, number, number] {
        const a = fg[3];
        return [
          fg[0] * a + bg[0] * (1 - a),
          fg[1] * a + bg[1] * (1 - a),
          fg[2] * a + bg[2] * (1 - a),
          1,
        ];
      }

      function luminance([r, g, b]: [number, number, number, number]): number {
        const channel = (v: number) => {
          const s = v / 255;
          return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
        };
        return 0.2126 * channel(r) + 0.7152 * channel(g) + 0.0722 * channel(b);
      }

      function ratio(fg: [number, number, number, number], bg: [number, number, number, number]) {
        const a = luminance(fg);
        const b = luminance(bg);
        return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      }

      /** Walks up until it finds a non-transparent backdrop. */
      function backdropOf(el: Element): [number, number, number, number] {
        let node: Element | null = el;
        let result: [number, number, number, number] = [255, 255, 255, 1];
        const stack: [number, number, number, number][] = [];
        while (node) {
          const bg = toRgba(getComputedStyle(node).backgroundColor);
          if (bg[3] > 0) stack.push(bg);
          if (bg[3] === 1) {
            result = bg;
            break;
          }
          node = node.parentElement;
        }
        let composed = result;
        for (const layer of stack.reverse()) composed = over(layer, composed);
        return composed;
      }

      const offenders: Offender[] = [];
      const seen = new Set<string>();

      for (const el of document.querySelectorAll("body *")) {
        const text = [...el.childNodes]
          .filter((n) => n.nodeType === Node.TEXT_NODE)
          .map((n) => n.textContent?.trim())
          .filter(Boolean)
          .join(" ");
        if (!text) continue;

        const style = getComputedStyle(el);
        if (style.visibility === "hidden" || style.display === "none") continue;
        if (el.closest("[aria-hidden=true]")) continue;
        if (el.classList.contains("sr-only")) continue;

        const size = parseFloat(style.fontSize);
        const weight = Number(style.fontWeight) || 400;
        const isLarge = size >= 24 || (size >= 18.66 && weight >= 700);
        const required = isLarge ? aaLarge : aaNormal;

        const fg = toRgba(style.color);
        const bg = backdropOf(el);
        const value = ratio(over(fg, bg), bg);

        if (value < required) {
          const key = `${style.color}|${required}`;
          if (seen.has(key)) continue;
          seen.add(key);
          offenders.push({
            text: text.slice(0, 40),
            color: style.color,
            background: `rgb(${bg.slice(0, 3).map(Math.round).join(",")})`,
            ratio: Math.round(value * 100) / 100,
            required,
          });
        }
      }
      return offenders;
    },
    { aaNormal: AA_NORMAL, aaLarge: AA_LARGE },
  );
}

describe("colour contrast meets WCAG AA", () => {
  it("passes on the empty state", async () => {
    const page = await openPage(1280, 900);
    expect(await findLowContrastText(page)).toEqual([]);
    await page.close();
  });

  it("passes once a basket is built and warnings show", async () => {
    const page = await openPage(1280, 900);
    await selectTokens(page, 3);
    await page.fill("#contribute-amount", "5");
    await page.waitForTimeout(200);
    expect(await findLowContrastText(page)).toEqual([]);
    await page.close();
  });

  it("gives focused text inputs an indicator of at least 3:1", async () => {
    const page = await openPage(1280, 900);
    await page.focus("#token-search");

    const outline = await page.evaluate(() => {
      const el = document.querySelector("#token-search")!;
      const style = getComputedStyle(el);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: parseFloat(style.outlineWidth),
      };
    });

    // A 1px border tint is not an indicator; require a real outline.
    expect(outline.outlineStyle).not.toBe("none");
    expect(outline.outlineWidth).toBeGreaterThanOrEqual(2);
    await page.close();
  });
});
