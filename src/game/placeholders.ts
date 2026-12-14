// Code-drawn placeholder assets (§6.3): iso boxes, floors, walls. Game logic never depends on these.
import { Container, Graphics, Text } from "pixi.js";
import { HALF_H, HALF_W, TILE_H, WALL_TILES, toScreen } from "./iso";
import { C } from "./palette";
import { ROOM_H, ROOM_W, type Station, type StationKind } from "./room";

type Pt = { x: number; y: number };
const flat = (pts: Pt[]) => pts.flatMap((p) => [p.x, p.y]);
const up = (p: Pt, h: number): Pt => ({ x: p.x, y: p.y - h });

/** Darken/lighten a palette colour by mixing with another palette colour (keeps us near the palette). */
export function diamond(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  color: number,
): Graphics {
  g.poly(
    flat([toScreen(x, y), toScreen(x + w, y), toScreen(x + w, y + h), toScreen(x, y + h)]),
  ).fill(color);
  return g;
}

/** Box on tiles (x, y, w, h) with pixel height `hp`. Light from top-left: left face lighter. */
export function isoBox(
  g: Graphics,
  x: number,
  y: number,
  w: number,
  h: number,
  hp: number,
  top: number,
  left: number,
  right: number,
): Graphics {
  const A = toScreen(x, y);
  const B = toScreen(x + w, y);
  const Cc = toScreen(x + w, y + h);
  const D = toScreen(x, y + h);
  g.poly(flat([up(D, hp), up(Cc, hp), Cc, D])).fill(left);
  g.poly(flat([up(B, hp), up(Cc, hp), Cc, B])).fill(right);
  g.poly(flat([up(A, hp), up(B, hp), up(Cc, hp), up(D, hp)])).fill(top);
  // 1px dark outline on the silhouette (integer coordinates → crisp)
  g.poly(flat([up(A, hp), up(B, hp), B, Cc, D, up(D, hp)]), true).stroke({
    width: 1,
    color: C.outline,
    alignment: 1,
  });
  return g;
}

const LOOK: Record<StationKind, { top: number; left: number; right: number; label: string }> = {
  desk: { top: C.tan, left: C.wood, right: C.woodDark, label: "masa" },
  bookshelf: { top: C.wood, left: C.rust, right: C.woodDark, label: "kitaplık" },
  cabinet: { top: C.silver, left: C.steel, right: C.slate, label: "dolap" },
  testbench: { top: C.green, left: C.greenDark, right: C.forest, label: "test" },
  server: { top: C.slate, left: C.navy, right: C.ink, label: "sunucu" },
  telescope: { top: C.sky, left: C.blue, right: C.navy, label: "teleskop" },
  workshop: { top: C.orange, left: C.rust, right: C.woodDark, label: "atölye" },
  bigscreen: { top: C.cyan, left: C.sky, right: C.blue, label: "ekran" },
  skillshelf: { top: C.pink, left: C.plum, right: C.outline, label: "el kitapları" },
  whiteboard: { top: C.white, left: C.silver, right: C.steel, label: "tahta" },
  coffee: { top: C.yellow, left: C.amber, right: C.orange, label: "kahve" },
  door: { top: C.amber, left: C.wood, right: C.woodDark, label: "kapı" },
};

export function stationLabel(kind: StationKind): string {
  return LOOK[kind].label;
}

/** Station placeholder at room-local tile coords, offset by room origin. */
export function drawStation(s: Station, ox: number, oy: number): Graphics {
  const g = new Graphics();
  const L = LOOK[s.kind];
  if (s.kind === "door") {
    diamond(g, ox + s.x, oy + s.y, s.w, s.h, L.top);
  } else {
    isoBox(g, ox + s.x, oy + s.y, s.w, s.h, s.z * TILE_H, L.top, L.left, L.right);
    if (s.kind === "desk") {
      // monitor on the desk
      isoBox(g, ox + s.x, oy + s.y, 0.5, 0.5, s.z * TILE_H + 8, C.ink, C.navy, C.ink);
    }
  }
  g.label = `station:${s.id}`;
  return g;
}

/** Floor, two back walls and a window. Drawn beneath all objects. */
export function drawRoomShell(
  ox: number,
  oy: number,
  floorA: number,
  floorB: number,
  wall: number,
): Graphics {
  const g = new Graphics();
  for (let x = 0; x < ROOM_W; x++)
    for (let y = 0; y < ROOM_H; y++)
      diamond(g, ox + x, oy + y, 1, 1, (x + y) % 2 === 0 ? floorA : floorB);
  const wh = WALL_TILES * TILE_H;
  const o = toScreen(ox, oy);
  const right = toScreen(ox + ROOM_W, oy);
  const left = toScreen(ox, oy + ROOM_H);
  // left-back wall (x = ox), lighter
  g.poly(flat([up(o, wh), up(left, wh), left, o])).fill(wall);
  // right-back wall (y = oy), darker
  g.poly(flat([up(o, wh), up(right, wh), right, o])).fill(C.slate);
  // window on the right wall above the telescope
  const w0 = toScreen(ox + 1, oy);
  const w1 = toScreen(ox + 2, oy);
  g.poly(flat([up(w0, wh - 10), up(w1, wh - 10), up(w1, 14), up(w0, 14)])).fill(C.sky);
  // wall top edge
  g.poly(flat([up(left, wh), up(o, wh), up(right, wh)]), false).stroke({
    width: 1,
    color: C.outline,
  });
  return g;
}

export function label(text: string, color: number = C.white): Text {
  const t = new Text({
    text,
    style: { fontFamily: "Consolas, monospace", fontSize: 10, fill: color },
  });
  t.resolution = 1;
  return t;
}

/** Room name plate on the back corner of the room. */
export function roomPlate(name: string, ox: number, oy: number, color: number): Container {
  const c = new Container();
  const p = toScreen(ox, oy);
  const t = label(name, C.white);
  const w = Math.ceil(t.width) + 6;
  const bg = new Graphics().rect(0, 0, w, 13).fill(color).rect(0, 12, w, 1).fill(C.outline);
  c.addChild(bg, t);
  t.position.set(3, 1);
  c.position.set(Math.round(p.x - w / 2), Math.round(p.y - WALL_TILES * TILE_H - 18));
  return c;
}

/** Base corridor floor for the whole building + lobby area. */
export function drawBuildingFloor(w: number, h: number, lobbyH: number): Graphics {
  const g = new Graphics();
  diamond(g, -1, -1, w + 2, h + 2, C.ink);
  diamond(g, 0, 0, w, lobbyH, C.navy);
  return g;
}

export function lobbySign(w: number): Container {
  const c = new Container();
  const t = label("AJAN OFİSİ · lobi", C.yellow);
  c.addChild(t);
  const p = toScreen(w / 2, 1);
  c.position.set(Math.round(p.x - t.width / 2), Math.round(p.y + HALF_H));
  return c;
}

export { HALF_W };
