// Code-drawn placeholder assets (§6.3): iso boxes, floors, walls. Game logic never depends on these.
import { Container, Graphics } from "pixi.js";
import { drawIcon, drawText, ellipsize, type IconName, LINE_H, measure } from "./pixelFont";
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

/** Room name plate on the back corner of the room (pixel font). */
export function roomPlate(name: string, ox: number, oy: number, color: number): Container {
  const c = new Container();
  const p = toScreen(ox, oy);
  const text = ellipsize(name, 120);
  const w = measure(text) + 6;
  const g = new Graphics()
    .rect(0, 0, w, LINE_H + 2)
    .fill(color)
    .rect(0, LINE_H + 1, w, 1)
    .fill(C.outline);
  drawText(g, text, 3, 1, C.white);
  c.addChild(g);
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
  const text = "AJAN OFİSİ · lobi";
  const g = new Graphics();
  drawText(g, text, 0, 0, C.yellow);
  c.addChild(g);
  const p = toScreen(w / 2, 1);
  c.position.set(Math.round(p.x - measure(text) / 2), Math.round(p.y + HALF_H));
  return c;
}

const ICON_COLOR: Record<IconName, number> = {
  read: C.rust,
  skill: C.plum,
  search: C.blue,
  edit: C.woodDark,
  shell: C.ink,
  test: C.greenDark,
  git: C.orange,
  install: C.amber,
  web: C.blue,
  mcp: C.deepTeal,
  agent: C.plum,
  task: C.navy,
  other: C.steel,
  hand: C.red,
  think: C.ink,
  question: C.blue,
  warn: C.red,
  bolt: C.amber,
  coffee: C.woodDark,
  compact: C.navy,
};

export const BALLOON_MAX_TEXT = 96;

/** Speech balloon (§5.5): icon (+ text). Drawn with its tail tip at (0, 0). */
export function drawBalloon(
  g: Graphics,
  icon: IconName,
  text: string,
  full: boolean,
  pulseOn: boolean,
) {
  g.clear();
  const t = full && text ? ellipsize(text, BALLOON_MAX_TEXT) : "";
  const w = 2 + 7 + (t ? 3 + measure(t) : 0) + 2;
  const h = LINE_H + 2;
  const x0 = -Math.floor(w / 2);
  const y0 = -h - 3;
  const border = pulseOn ? C.red : C.outline;
  // outline, body (with clipped corners), tail
  g.rect(x0 + 1, y0, w - 2, h).fill(border);
  g.rect(x0, y0 + 1, w, h - 2).fill(border);
  g.rect(x0 + 1, y0 + 1, w - 2, h - 2).fill(C.white);
  g.rect(-2, y0 + h - 1, 4, 1).fill(C.white);
  g.rect(-1, y0 + h, 2, 1).fill(C.white);
  g.rect(-3, y0 + h - 1, 1, 1).fill(border);
  g.rect(2, y0 + h - 1, 1, 1).fill(border);
  g.rect(-2, y0 + h, 1, 1).fill(border);
  g.rect(1, y0 + h, 1, 1).fill(border);
  g.rect(-1, y0 + h + 1, 2, 1).fill(border);
  drawIcon(g, icon, x0 + 2, y0 + 3, ICON_COLOR[icon]);
  if (t) drawText(g, t, x0 + 12, y0 + 1, C.ink);
}

/** Subagent name tag above the head (§5.4), centred on (0, 0) bottom. Tint = highlight. */
export function drawAgentLabel(g: Graphics, name: string) {
  g.clear();
  const t = ellipsize(name, 70);
  const w = measure(t) + 4;
  const x0 = -Math.floor(w / 2);
  g.rect(x0, -LINE_H - 1, w, LINE_H + 1).fill(C.outline);
  g.rect(x0 + 1, -LINE_H, w - 2, LINE_H - 1).fill(C.white);
  drawText(g, t, x0 + 2, -LINE_H - 1, C.ink);
}

/** Report sheet left on the desk by a finished subagent (5×6 px), drawn around (0, 0). */
export function drawPaper(g: Graphics) {
  g.clear();
  g.rect(-3, -4, 7, 8).fill(C.outline);
  g.rect(-2, -3, 5, 6).fill(C.white);
  g.rect(-1, -2, 3, 1).fill(C.steel);
  g.rect(-1, 0, 3, 1).fill(C.steel);
  g.rect(-1, 2, 2, 1).fill(C.steel);
}

/** Context bin (§5.7.6), feet at (0, 0): 5 fill levels (0–4); level 4 overflows. */
export function drawBin(g: Graphics, level: number, jitter: number) {
  g.clear();
  const j = level >= 4 ? jitter : 0;
  g.rect(-4, -9, 9, 10).fill(C.outline);
  g.rect(-3, -8, 7, 8).fill(C.steel);
  g.rect(-3, -8, 7, 1).fill(C.slate);
  // paper inside: rows from the bottom
  const rows = Math.min(7, Math.round((level / 4) * 7));
  for (let i = 0; i < rows; i++) g.rect(-2, -1 - i, 5, 1).fill(i % 2 ? C.white : C.sand);
  if (level >= 4) {
    g.rect(-4 + j, -12, 3, 3).fill(C.white);
    g.rect(1 - j, -13, 3, 4).fill(C.sand);
    g.rect(-1, -11 + j, 2, 2).fill(C.white);
  }
}

/** Pixel board on the room's back wall (§8): today's tokens, e.g. "1.2M". Bottom-centre at (0, 0). */
export function drawTokenBoard(g: Graphics, text: string) {
  g.clear();
  const w = Math.max(30, measure(text) + 8);
  const x0 = -Math.floor(w / 2);
  g.rect(x0 - 1, -LINE_H - 7, w + 2, LINE_H + 7).fill(C.woodDark);
  g.rect(x0, -LINE_H - 6, w, LINE_H + 5).fill(C.ink);
  drawText(g, text, x0 + 4, -LINE_H - 4, C.green);
  g.rect(x0 + 2, -2, w - 4, 1).fill(C.greenDark);
}

/** Red outline around a room's floor (permission alarm). */
export function drawRoomAlarm(g: Graphics, ox: number, oy: number) {
  g.clear();
  const pts = [
    toScreen(ox, oy),
    toScreen(ox + ROOM_W, oy),
    toScreen(ox + ROOM_W, oy + ROOM_H),
    toScreen(ox, oy + ROOM_H),
  ];
  g.poly(flat(pts), true).stroke({ width: 2, color: C.red, alignment: 0 });
}

export { HALF_W };
