// Places rooms on the building grid (§5.3). Pure.
import { ROOM_H, ROOM_W } from "./room";

export const GAP = 3; // corridor tiles between rooms
export const LOBBY_H = 5;

export type RoomInfo = { id: string; name: string; lastActivity: number };
export type PlacedRoom = RoomInfo & { index: number; ox: number; oy: number };

/** Most recently active room first, filled row by row. The lobby sits in front of row 0. */
export function layoutBuilding(rooms: RoomInfo[], cols = 3): PlacedRoom[] {
  const sorted = [...rooms].sort(
    (a, b) => b.lastActivity - a.lastActivity || a.name.localeCompare(b.name),
  );
  return sorted.map((r, index) => ({
    ...r,
    index,
    ox: (index % cols) * (ROOM_W + GAP),
    oy: LOBBY_H + GAP + Math.floor(index / cols) * (ROOM_H + GAP),
  }));
}

export function buildingSize(n: number, cols = 3): { w: number; h: number } {
  const c = Math.max(1, Math.min(cols, n));
  const rows = Math.max(1, Math.ceil(n / cols));
  return { w: c * ROOM_W + (c - 1) * GAP, h: LOBBY_H + GAP + rows * ROOM_H + (rows - 1) * GAP };
}

/** Archive floor: rooms idle for longer than `days` are hidden (§1.4). */
export function visibleRooms<T extends RoomInfo>(rooms: T[], now: number, days = 14): T[] {
  return rooms.filter((r) => now - r.lastActivity <= days * 86_400_000);
}
