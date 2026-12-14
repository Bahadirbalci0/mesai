import { create } from "zustand";
import type { AgentEvent } from "../types";

export type Room = { id: string; name: string; lastActivity: number; sessions: string[] };

type EventLike = Pick<AgentEvent, "kind" | "sessionId" | "projectId" | "agentId"> & {
  projectName?: string;
  cwd?: string;
};

type OfficeState = {
  rooms: Record<string, Room>;
  seedRooms: (rooms: { id: string; name: string; lastActivity: number }[]) => void;
  applyEvent: (e: EventLike, ts: number) => void;
};

function nameFrom(e: EventLike): string {
  if (e.projectName) return e.projectName;
  const parts = (e.cwd ?? e.projectId).split(/[\\/]/).filter(Boolean);
  return parts[parts.length - 1] ?? e.projectId;
}

/** Pure reducer, exported for tests. */
export function reduceRooms(
  rooms: Record<string, Room>,
  e: EventLike,
  ts: number,
): Record<string, Room> {
  const prev = rooms[e.projectId] ?? {
    id: e.projectId,
    name: nameFrom(e),
    lastActivity: 0,
    sessions: [],
  };
  let sessions = prev.sessions;
  if (!e.agentId) {
    if (e.kind === "session_end") sessions = sessions.filter((s) => s !== e.sessionId);
    else if (!sessions.includes(e.sessionId)) sessions = [...sessions, e.sessionId];
  }
  return {
    ...rooms,
    [e.projectId]: { ...prev, lastActivity: Math.max(prev.lastActivity, ts), sessions },
  };
}

export const useOffice = create<OfficeState>((set) => ({
  rooms: {},
  seedRooms: (list) =>
    set((st) => {
      const rooms = { ...st.rooms };
      for (const r of list) rooms[r.id] = { ...r, sessions: rooms[r.id]?.sessions ?? [] };
      return { rooms };
    }),
  applyEvent: (e, ts) => set((st) => ({ rooms: reduceRooms(st.rooms, e, ts) })),
}));
