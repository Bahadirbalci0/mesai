// Places rooms on the building grid (§5.3). Pure.
import { ROOM_H, ROOM_W } from "./room";

/** Corridor tiles between rooms. Back walls are 3 tiles tall, so a wall seen from the front
 *  reaches about 6 tiles up the screen: a 6-tile corridor keeps it off the room behind. */
export const GAP = 6;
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

/** The rooms on the Archive floor: idle for longer than `days`. */
export function archivedRooms<T extends RoomInfo>(rooms: T[], now: number, days = 14): T[] {
  return rooms.filter((r) => now - r.lastActivity > days * 86_400_000);
}

export type Decor = { name: string; x: number; y: number; tiles: [number, number][] };

/** Lobby furniture and corridor plants (Faz 10). `tiles`: what the cat cannot walk through. */
export function lobbyDecor(w: number): Decor[] {
  const out: Decor[] = [
    { name: "plant_big", x: 0, y: 0, tiles: [[0, 0]] },
    {
      name: "reception",
      x: 5,
      y: 0,
      tiles: [
        [5, 0],
        [6, 0],
        [7, 0],
      ],
    },
    { name: "water_cooler_0", x: 1, y: 0, tiles: [[1, 0]] },

    {
      name: "sofa",
      x: 0,
      y: 3,
      tiles: [
        [0, 3],
        [1, 3],
        [2, 3],
      ],
    },
    { name: "bl_armchair_se", x: 4, y: 3, tiles: [[4, 3]] },
    { name: "plant", x: 9, y: 4, tiles: [[9, 4]] },
  ];
  for (let x = 12; x < w - 1; x += 9)
    out.push({ name: x % 2 ? "plant_big" : "plant", x, y: 0, tiles: [[x, 0]] });
  return out;
}
