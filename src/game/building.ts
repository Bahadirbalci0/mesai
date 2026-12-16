// Places rooms on the building grid (§5.3). Pure.
import type { Tile } from "./path";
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

/** Fixed lobby furniture drawn by the scene itself (not in `lobbyDecor`). */
export const BASKET: Tile = { x: 6, y: 2 };
export const STAND: Tile = { x: 2, y: 2 };
export const TROPHY: Tile = { x: 9, y: 1 };
/** Elevator to the Archive floor (§5.3), two tiles on the lobby's back edge. */
export const ELEVATOR: Tile = { x: 3, y: 0 };

/** First lounge corner after the reception area, then one every `LOUNGE_STEP` tiles. */
const LOUNGE_FIRST = 14;
const LOUNGE_STEP = 16;

function loungeXs(w: number): number[] {
  const out: number[] = [];
  for (let x = LOUNGE_FIRST; x + 6 < w - 1; x += LOUNGE_STEP) out.push(x);
  return out;
}

/** Where an idle agent spends its break in the lobby. `onto`: the seat itself (a furniture
 *  tile, reached from `access`). */
export type LobbySeat = {
  access: Tile;
  onto: Tile | null;
  anim: "sit" | "drink" | "read" | "look";
  face: Tile;
  place: string;
};

export function lobbySeats(w: number): LobbySeat[] {
  const out: LobbySeat[] = [
    { access: { x: 1, y: 1 }, onto: null, anim: "drink", face: { x: 1, y: 0 }, place: "su sebili" },
    { access: { x: 3, y: 2 }, onto: null, anim: "read", face: STAND, place: "gazete standı" },
    { access: { x: 9, y: 2 }, onto: null, anim: "look", face: TROPHY, place: "kupa dolabı" },
  ];
  const lounge = (x0: number) => {
    for (let x = x0; x < x0 + 3; x++)
      out.push({
        access: { x, y: 4 },
        onto: { x, y: 3 },
        anim: "sit",
        face: { x, y: 5 },
        place: "lobide kanepe",
      });
    out.push({
      access: { x: x0 + 4, y: 4 },
      onto: { x: x0 + 4, y: 3 },
      anim: "sit",
      face: { x: x0 + 5, y: 4 },
      place: "lobide koltuk",
    });
  };
  lounge(0);
  for (const x of loungeXs(w)) lounge(x);
  return out;
}

/** Lobby tiles nobody walks through: furniture and the fixed items. */
export function lobbyBlocked(w: number): Set<string> {
  const b = new Set<string>([
    `${STAND.x},${STAND.y}`,
    `${TROPHY.x},${TROPHY.y}`,
    `${ELEVATOR.x},${ELEVATOR.y}`,
    `${ELEVATOR.x + 1},${ELEVATOR.y}`,
  ]);
  for (const d of lobbyDecor(w)) for (const [x, y] of d.tiles) b.add(`${x},${y}`);
  return b;
}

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
  // a lounge corner (sofa, armchair, plant) every few rooms: idle agents take a break here
  for (const x of loungeXs(w)) {
    out.push({
      name: "sofa",
      x,
      y: 3,
      tiles: [
        [x, 3],
        [x + 1, 3],
        [x + 2, 3],
      ],
    });
    out.push({ name: "bl_armchair_se", x: x + 4, y: 3, tiles: [[x + 4, 3]] });
    out.push({ name: "plant", x: x + 6, y: 4, tiles: [[x + 6, 4]] });
  }
  return out;
}
