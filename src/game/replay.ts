// Replay mode (§11): plays fixture events in a plain browser, no Tauri needed.
import type { AgentEvent } from "../types";

export type ReplayEvent = Omit<AgentEvent, "id" | "ts"> & { t: number; projectName?: string };

export type ReplayOptions = {
  name: string;
  speed: number;
  freeze: number | null;
  hour: number | null;
};

export function parseReplay(text: string): ReplayEvent[] {
  const out: ReplayEvent[] = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    try {
      const v = JSON.parse(line) as ReplayEvent;
      if (typeof v.t === "number" && v.kind && v.sessionId && v.projectId) out.push(v);
    } catch {
      /* tolerant: skip bad lines */
    }
  }
  return out.sort((a, b) => a.t - b.t);
}

export function eventsBetween(events: ReplayEvent[], from: number, to: number): ReplayEvent[] {
  return events.filter((e) => e.t > from && e.t <= to);
}

export function readReplayOptions(search: string): ReplayOptions | null {
  const q = new URLSearchParams(search);
  const name = q.get("replay");
  if (!name) return null;
  const num = (k: string) =>
    q.get(k) !== null && !Number.isNaN(Number(q.get(k))) ? Number(q.get(k)) : null;
  return { name, speed: num("speed") ?? 1, freeze: num("freeze"), hour: num("hour") };
}

const fixtures = import.meta.glob("../../tests/fixtures/hook-events/*.jsonl", {
  query: "?raw",
  import: "default",
}) as Record<string, () => Promise<string>>;

export async function loadReplay(name: string): Promise<ReplayEvent[]> {
  const key = Object.keys(fixtures).find((k) => k.endsWith(`/${name}.jsonl`));
  if (!key) throw new Error(`replay bulunamadı: ${name}`);
  return parseReplay(await fixtures[key]());
}

/** Drive events into `apply`. With `freeze`, everything up to that second is applied at once. */
export function play(
  events: ReplayEvent[],
  opts: ReplayOptions,
  apply: (e: ReplayEvent, nowMs: number) => void,
  startMs = Date.now(),
): () => void {
  const toMs = (e: ReplayEvent) => startMs + e.t * 1000;
  if (opts.freeze !== null) {
    for (const e of events) if (e.t <= opts.freeze) apply(e, toMs(e));
    return () => {};
  }
  let last = -1;
  const t0 = performance.now();
  const iv = window.setInterval(() => {
    const now = ((performance.now() - t0) / 1000) * opts.speed;
    for (const e of eventsBetween(events, last, now)) apply(e, toMs(e));
    last = now;
    if (now > events[events.length - 1].t) window.clearInterval(iv);
  }, 100);
  return () => window.clearInterval(iv);
}
