// Optional API cost estimate (§8): off by default, price table empty by default.
type Kinds = { input: number; output: number; cacheCreate: number; cacheRead: number };

/** USD per million tokens, per model name or name prefix. */
export type Prices = Record<
  string,
  { input?: number; output?: number; cacheWrite?: number; cacheRead?: number }
>;

export function estimateCost(
  models: { model: string; kinds: Kinds }[],
  prices: Prices,
): number | null {
  let sum = 0;
  let any = false;
  for (const m of models) {
    const p =
      prices[m.model] ?? Object.entries(prices).find(([k]) => k && m.model.startsWith(k))?.[1];
    if (!p) continue;
    any = true;
    sum +=
      (m.kinds.input * (p.input ?? 0) +
        m.kinds.output * (p.output ?? 0) +
        m.kinds.cacheCreate * (p.cacheWrite ?? 0) +
        m.kinds.cacheRead * (p.cacheRead ?? 0)) /
      1_000_000;
  }
  return any ? sum : null;
}
