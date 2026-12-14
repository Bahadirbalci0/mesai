// Room layout and stations (§5.2). Coordinates are local tiles inside a 10×8 room.
// Back walls run along y = 0 (right-back) and x = 0 (left-back); the front is open (cutaway).
import type { ToolCategory } from "../types";

export const ROOM_W = 10;
export const ROOM_H = 8;

export type StationKind =
  | "desk"
  | "bookshelf"
  | "cabinet"
  | "testbench"
  | "server"
  | "telescope"
  | "workshop"
  | "bigscreen"
  | "skillshelf"
  | "whiteboard"
  | "coffee"
  | "door";

export type Station = {
  id: string;
  kind: StationKind;
  x: number;
  y: number;
  w: number;
  h: number;
  /** Height in tiles, for the placeholder box. */
  z: number;
  /** Tile where a character stands to use it. */
  access: { x: number; y: number };
  categories: readonly (ToolCategory | "prompt" | "idle" | "compact" | "door")[];
};

const S = (s: Station) => s;

export const STATIONS: readonly Station[] = [
  S({
    id: "telescope",
    kind: "telescope",
    x: 1,
    y: 0,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 1, y: 1 },
    categories: ["web"],
  }),
  S({
    id: "bookshelf",
    kind: "bookshelf",
    x: 2,
    y: 0,
    w: 2,
    h: 1,
    z: 2,
    access: { x: 2, y: 1 },
    categories: ["read"],
  }),
  S({
    id: "cabinet",
    kind: "cabinet",
    x: 4,
    y: 0,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 4, y: 1 },
    categories: ["search"],
  }),
  S({
    id: "skillshelf",
    kind: "skillshelf",
    x: 5,
    y: 0,
    w: 2,
    h: 1,
    z: 2,
    access: { x: 5, y: 1 },
    categories: ["skill"],
  }),
  S({
    id: "whiteboard",
    kind: "whiteboard",
    x: 7,
    y: 0,
    w: 2,
    h: 1,
    z: 2,
    access: { x: 7, y: 1 },
    categories: ["task", "compact"],
  }),
  S({
    id: "workshop",
    kind: "workshop",
    x: 9,
    y: 0,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 9, y: 1 },
    categories: [],
  }),
  S({
    id: "testbench",
    kind: "testbench",
    x: 0,
    y: 2,
    w: 1,
    h: 2,
    z: 1,
    access: { x: 1, y: 2 },
    categories: ["test"],
  }),
  S({
    id: "server",
    kind: "server",
    x: 0,
    y: 4,
    w: 1,
    h: 2,
    z: 2,
    access: { x: 1, y: 4 },
    categories: ["shell", "install", "git"],
  }),
  S({
    id: "bigscreen",
    kind: "bigscreen",
    x: 0,
    y: 6,
    w: 1,
    h: 2,
    z: 2,
    access: { x: 1, y: 6 },
    categories: ["mcp", "agent", "other"],
  }),
  S({
    id: "desk0",
    kind: "desk",
    x: 3,
    y: 3,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 3, y: 4 },
    categories: ["edit", "prompt"],
  }),
  S({
    id: "desk1",
    kind: "desk",
    x: 6,
    y: 3,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 6, y: 4 },
    categories: ["edit", "prompt"],
  }),
  S({
    id: "desk2",
    kind: "desk",
    x: 3,
    y: 5,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 3, y: 6 },
    categories: ["edit", "prompt"],
  }),
  S({
    id: "desk3",
    kind: "desk",
    x: 6,
    y: 5,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 6, y: 6 },
    categories: ["edit", "prompt"],
  }),
  S({
    id: "coffee",
    kind: "coffee",
    x: 9,
    y: 7,
    w: 1,
    h: 1,
    z: 1,
    access: { x: 8, y: 7 },
    categories: ["idle"],
  }),
  S({
    id: "door",
    kind: "door",
    x: 9,
    y: 4,
    w: 1,
    h: 1,
    z: 0,
    access: { x: 9, y: 4 },
    categories: ["door"],
  }),
];

/** Optional, data-driven overrides: MCP server name → station (station_overrides.json). */
export const DEFAULT_OVERRIDES: Record<string, string> = {
  blender: "workshop",
  playwright: "bigscreen",
};

export function stationFor(
  category: ToolCategory,
  summary = "",
  overrides: Record<string, string> = DEFAULT_OVERRIDES,
): Station {
  if (category === "mcp" && overrides[summary]) {
    const s = STATIONS.find((st) => st.id === overrides[summary]);
    if (s) return s;
  }
  return (
    STATIONS.find((s) => s.categories.includes(category)) ??
    STATIONS.find((s) => s.id === "bigscreen")!
  );
}

/** Tiles occupied by furniture (not walkable). Door and desks' access tiles stay free. */
export function blockedTiles(): Set<string> {
  const out = new Set<string>();
  for (const s of STATIONS) {
    if (s.kind === "door") continue;
    for (let dx = 0; dx < s.w; dx++)
      for (let dy = 0; dy < s.h; dy++) out.add(`${s.x + dx},${s.y + dy}`);
  }
  return out;
}
