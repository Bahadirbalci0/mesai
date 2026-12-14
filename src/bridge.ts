// Thin wrapper so the frontend also runs in a plain browser (replay mode, Playwright).
import type { AgentEvent } from "./types";

export const inTauri = typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;

export async function invoke<T>(cmd: string, args?: Record<string, unknown>): Promise<T> {
  if (!inTauri) throw new Error("Tauri dışında çalışıyor");
  const { invoke } = await import("@tauri-apps/api/core");
  return invoke<T>(cmd, args);
}

export async function listen<T>(name: string, cb: (payload: T) => void): Promise<() => void> {
  if (!inTauri) return () => {};
  const { listen } = await import("@tauri-apps/api/event");
  return listen<T>(name, (e) => cb(e.payload));
}

export const onAgentEvents = (cb: (evs: AgentEvent[]) => void) =>
  listen<AgentEvent[]>("agent-events", cb);
