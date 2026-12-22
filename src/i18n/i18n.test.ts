import { afterEach, describe, expect, it } from "vitest";
import trChatter from "../game/chatter.tr.json";
import enChatter from "../game/chatter.en.json";
import trNews from "../game/gazette/templates.tr.json";
import enNews from "../game/gazette/templates.en.json";
import { timeAgo } from "../format";
import { EN, setLangForTest, tr } from ".";

const files = import.meta.glob<string>("../**/*.{ts,tsx}", {
  eager: true,
  query: "?raw",
  import: "default",
});
/** Turkish on purpose: demo data, developer errors, the font table, language names. */
const SKIP = /\.test\.ts|pixelFont|^\.\/index/;
const ALLOWED = [
  /^İzometrik sahne, sprite/,
  /^Lobi görsel/,
  /^Faz 10 sprite/,
  /^Tauri dışında/,
  /^replay bulunamadı/,
];

const holes = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();

describe("translations", () => {
  afterEach(() => setLangForTest("tr"));

  it("every Turkish text in the code has an English one", () => {
    const missing: string[] = [];
    for (const [f, src] of Object.entries(files)) {
      if (SKIP.test(f)) continue;
      const code = src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|\s)\/\/.*$/gm, "");
      const texts = [
        ...code.matchAll(/"((?:[^"\\\n]|\\.)*)"|'((?:[^'\\\n]|\\.)*)'/g),
        ...code.matchAll(/>([^<>{}]*)</g),
      ].map((m) => (m[1] ?? m[2]).trim() && (m[1] ?? m[2]));
      for (const s of texts)
        if (/[çğıöşüÇĞİÖŞÜ]/.test(s) && !(s in EN) && !ALLOWED.some((a) => a.test(s)))
          missing.push(`${f}: ${s}`);
      for (const m of code.matchAll(/(?<![\w.])tr\(\s*(?:"([^"\n]+)"|'([^'\n]+)')/g))
        if (!((m[1] ?? m[2]) in EN)) missing.push(`${f}: ${m[1] ?? m[2]}`);
    }
    expect(missing).toEqual([]);
  });

  it("keeps the placeholders", () => {
    for (const [k, v] of Object.entries(EN)) expect(holes(v), k).toBe(holes(k));
    const news = enNews as Record<string, string[]>;
    for (const [kind, list] of Object.entries(trNews))
      for (const s of news[kind]) expect(holes(s), s).toBe(holes(list[0]));
    expect(enChatter.icons).toEqual(trChatter.icons);
  });

  it("switches language and fills placeholders", () => {
    expect(tr("{n} dosya", { n: 3 })).toBe("3 dosya");
    setLangForTest("en");
    expect(tr("{n} dosya", { n: 3 })).toBe("Files: 3");
    expect(tr("bilinmeyen")).toBe("bilinmeyen");
    expect(timeAgo(0, 120_000)).toBe("2 min");
  });
});
