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

/** Store a preference and tell every window (main + mini) that it changed. */
export function setPref(key: string, value: string) {
  if (!inTauri) {
    localStorage.setItem(key, value);
    window.dispatchEvent(new CustomEvent<PrefChange>("ajan-pref", { detail: { key, value } }));
    return;
  }
  void invoke("pref_set", { key, value })
    .then(() => import("@tauri-apps/api/event"))
    .then(({ emit }) => emit("pref-changed", { key, value }))
    .catch(() => {});
}

export type PrefChange = { key: string; value: string };

/** Called for every preference change in any window. */
export function onPrefChange(cb: (c: PrefChange) => void): () => void {
  const local = (e: Event) => cb((e as CustomEvent<PrefChange>).detail);
  window.addEventListener("ajan-pref", local);
  let off: (() => void) | null = null;
  let gone = false;
  if (inTauri)
    void import("@tauri-apps/api/event").then(({ listen }) =>
      listen<PrefChange>("pref-changed", (e) => cb(e.payload)).then((u) =>
        gone ? u() : (off = u),
      ),
    );
  return () => {
    gone = true;
    window.removeEventListener("ajan-pref", local);
    off?.();
  };
}
