// UI preferences shared by both windows (SQLite settings in Tauri, localStorage in a browser).
import { inTauri, invoke } from "./bridge";

export async function getPref(key: string, fallback: string): Promise<string> {
  if (!inTauri) return localStorage.getItem(key) ?? fallback;
  try {
    return (await invoke<string | null>("pref_get", { key })) ?? fallback;
  } catch {
    return fallback;
  }
}

export function setPref(key: string, value: string) {
  if (!inTauri) localStorage.setItem(key, value);
  else void invoke("pref_set", { key, value }).catch(() => {});
}
