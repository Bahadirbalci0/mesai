import { describe, expect, it } from "vitest";
import { cleanText, ellipsize, hasGlyph, ICONS, measure, textRuns } from "./pixelFont";

describe("pixel font", () => {
  it("has every Turkish letter and ASCII printable character", () => {
    for (const c of "ÇĞİÖŞÜçğıöşüABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;-_/\\()[]!?'\"+=*#%<>|")
      expect(hasGlyph(c), c).toBe(true);
  });

  it("glyph rows are rectangular and inside the 11-px line", () => {
    const all =
      "ÇĞİÖŞÜçğıöşüABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789 .,:;-_/\\()[]!?'\"+=*#%<>|·…→×@&~";
    for (const c of all) {
      for (const [x, y, w] of textRuns(c)) {
        expect(y, c).toBeGreaterThanOrEqual(0);
        expect(y, c).toBeLessThan(11);
        expect(x + w, c).toBeLessThanOrEqual(measure(c));
      }
    }
  });

  it("dotted and dotless i differ; İ has a dot above the cap height", () => {
    expect(textRuns("i")).not.toEqual(textRuns("ı"));
    expect(textRuns("İ").some(([, y]) => y < 2)).toBe(true);
    expect(textRuns("I").some(([, y]) => y < 2)).toBe(false);
    expect(textRuns("ş").some(([, y]) => y >= 9)).toBe(true); // cedilla in the descender
  });

  it("measures, cleans and ellipsizes", () => {
    expect(measure("ab")).toBe(measure("a") + 1 + measure("b"));
    expect(cleanText("📖 schema.ts")).toBe("schema.ts");
    const e = ellipsize("cok-uzun-bir-dosya-adi.ts", 40);
    expect(measure(e)).toBeLessThanOrEqual(40);
    expect(e.endsWith("…")).toBe(true);
  });

  it("icons are 7×7", () => {
    for (const [k, v] of Object.entries(ICONS)) {
      const rows = v.split("/");
      expect(rows.length, k).toBe(7);
      for (const r of rows) expect(r.length, k).toBe(7);
    }
  });
});
