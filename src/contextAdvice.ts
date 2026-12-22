// When a session's context is large enough to suggest /compact or /clear.
import { useEffect, useState } from "react";
import { getPref, onPrefChange } from "./prefs";

export type WarnLimits = { pct: number; k: number };
/** Every request re-sends the context, so a big one costs tokens long before a 1M window fills. */
export const WARN_DEFAULTS: WarnLimits = { pct: 70, k: 300 };

export function contextWarning(
  c: { used: number; window: number } | undefined,
  limits: WarnLimits,
): boolean {
  if (!c || c.window <= 0) return false;
  return c.used >= limits.k * 1000 || (c.used / c.window) * 100 >= limits.pct;
}

const parse = (v: string, fallback: number) => {
  const n = Number(v);
  return Number.isInteger(n) && n > 0 ? n : fallback;
};

export function useWarnLimits(): WarnLimits {
  const [limits, setLimits] = useState(WARN_DEFAULTS);
  useEffect(() => {
    const load = async () => {
      const [pct, k] = await Promise.all([getPref("ctx_warn_pct", ""), getPref("ctx_warn_k", "")]);
      setLimits({ pct: parse(pct, WARN_DEFAULTS.pct), k: parse(k, WARN_DEFAULTS.k) });
    };
    void load();
    return onPrefChange(({ key }) => {
      if (key.startsWith("ctx_warn_")) void load();
    });
  }, []);
  return limits;
}
