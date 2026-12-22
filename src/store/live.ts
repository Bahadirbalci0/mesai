// Derived, UI-facing view of the character simulation (§5.7.1 "Seni bekleyenler").
import { tr } from "../i18n";
import { create } from "zustand";
import type { Character, TeamEntry } from "../game/sim";

export type Group = "onay" | "takili" | "calisiyor" | "bitti" | "bosta";

export const GROUPS: { id: Group; label: string }[] = [
  { id: "onay", label: "✋ Onay bekliyor" },
  { id: "takili", label: "⚠️ Takılı / hata" },
  { id: "calisiyor", label: "⚙️ Çalışıyor" },
  { id: "bitti", label: "✅ Bitti" },
  { id: "bosta", label: "💤 Boşta" },
];

export type LiveRow = {
  sessionId: string;
  projectId: string;
  room: string;
  group: Group;
  job: string;
  since: number;
};

const DONE_WINDOW_MS = 30 * 60_000;
const FAIL_WINDOW_MS = 2 * 60_000;

export function groupOf(c: Character, now: number): Group {
  if (c.waiting) return "onay";
  if (c.alert || (c.failAt !== null && now - c.failAt < FAIL_WINDOW_MS && c.mode === "error"))
    return "takili";
  if (c.doneAt !== null && now - c.doneAt < DONE_WINDOW_MS) return "bitti";
  if (c.mode === "working" || c.mode === "walking" || c.mode === "error") return "calisiyor";
  if (c.job === tr("düşünüyor")) return "calisiyor";
  return "bosta";
}

export function liveRows(
  chars: Character[],
  now: number,
  roomName: (id: string) => string,
): LiveRow[] {
  const order: Record<Group, number> = { onay: 0, takili: 1, calisiyor: 2, bitti: 3, bosta: 4 };
  // a subagent asking for permission puts its whole session into "Onay bekliyor"
  const subWaiting = new Map<string, Character>();
  for (const c of chars) if (c.agentId && c.waiting && !c.gone) subWaiting.set(c.sessionId, c);
  return chars
    .filter((c) => !c.agentId && !c.gone && c.mode !== "leaving")
    .map((c) => {
      const sub = subWaiting.get(c.sessionId);
      if (sub && !c.waiting)
        return {
          sessionId: c.sessionId,
          projectId: c.projectId,
          room: roomName(c.projectId),
          group: "onay" as Group,
          job: `${sub.agentType}: ${sub.job}`,
          since: sub.since,
        };
      const group = groupOf(c, now);
      const job =
        group === "takili" && c.alert ? c.alert.text : group === "bitti" ? tr("tur bitti") : c.job;
      const since = group === "takili" && c.alert ? c.alert.since : c.since;
      return {
        sessionId: c.sessionId,
        projectId: c.projectId,
        room: roomName(c.projectId),
        group,
        job,
        since,
      };
    })
    .sort((a, b) => order[a.group] - order[b.group] || a.since - b.since);
}

/** Context fill of a session, after compaction handling (see OfficeScene.binFill). */
export type ContextFill = { used: number; window: number };

type LiveState = {
  /** Context fill per session. */
  contexts: Record<string, ContextFill>;
  rows: LiveRow[];
  /** Subagent runs per session (§5.7.12 "Ekip"). */
  teams: Record<string, TeamEntry[]>;
  /** Active subagent ids per session. */
  activeSubs: Record<string, string[]>;
  now: number;
  /** A row that should blink (auto-focus was suppressed because the user was busy). */
  blink: string | null;
  vignette: boolean;
  set: (p: Partial<Omit<LiveState, "set">>) => void;
};

export const useLive = create<LiveState>((set) => ({
  rows: [],
  contexts: {},
  teams: {},
  activeSubs: {},
  now: 0,
  blink: null,
  vignette: false,
  set: (p) => set(p),
}));
