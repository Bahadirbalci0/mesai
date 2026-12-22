// UI language. Turkish texts in the code are the keys; en.json holds the English ones.
import { getPref, onPrefChange, setPref } from "../prefs";
import badges from "./badges.en.json";
import en from "./en.json";

export const LANGS = { tr: "Türkçe", en: "English" } as const;
export type Lang = keyof typeof LANGS;
export const EN: Record<string, string> = { ...badges, ...en };

let current: Lang = "tr";
export const lang = () => current;
export const locale = () => (current === "en" ? "en-GB" : "tr-TR");
/** Tests only; the app goes through initLang. */
export const setLangForTest = (l: Lang) => void (current = l);

/** Text in the current language, with `{name}` placeholders filled in. */
export function tr(text: string, vars?: Record<string, string | number>): string {
  const s = current === "en" ? (EN[text] ?? text) : text;
  return vars ? s.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m)) : s;
}

/** Before the first render: the saved language, else the system's. A later change reloads the
 *  window, because the scene keeps texts it has already drawn. */
export async function initLang() {
  const saved = await getPref("ui_lang", "");
  current = saved in LANGS ? (saved as Lang) : /^tr\b/i.test(navigator.language) ? "tr" : "en";
  if (saved !== current) setPref("ui_lang", current); // the tray and notifications read it too
  document.documentElement.lang = current;
  onPrefChange(({ key, value }) => {
    if (key === "ui_lang" && value !== current) window.location.reload();
  });
}
