// Code-drawn placeholder assets (§6.3): iso boxes, floors, walls. Game logic never depends on these.
import { Container, Graphics } from "pixi.js";
import {
  drawIcon,
  drawText,
  ellipsize,
  type IconName,
  LINE_H,
  measure,
  textRuns,
} from "./pixelFont";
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
  chat: C.blue,
  laugh: C.rust,
  thumb: C.forest,
  heart: C.red,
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

// ---------- project boards (§5.7.4–5.7.5) ----------

type Rect = [number, number, number, number, number]; // x, y, w, h, color

/** Draw rects sheared onto the left back wall (2:1 slope: up 1 px every 2 px to the right). */
function shearLeftWall(g: Graphics, rects: Rect[]) {
  for (const [x, y, w, h, color] of rects)
    for (let c = x; c < x + w; c++) g.rect(c, y - Math.floor(c / 2), 1, h).fill(color);
}

function textRects(text: string, x: number, y: number, color: number): Rect[] {
  return textRuns(text).map(([rx, ry, w]) => [x + rx, y + ry, w, 1, color]);
}

export const PROJECT_BOARD_W = 58;

/**
 * Project board on the left back wall (§5.7.4–5.7.5): "FAZ 8/12" + progress bar on top,
 * "main ●3 ↑2" below. Either part may be missing. Origin = wall foot under the board's left edge.
 */
export function drawProjectBoard(
  g: Graphics,
  phase: { done: number; total: number } | null,
  git: { branch: string; dirty: number; ahead: number; behind: number } | null,
) {
  g.clear();
  const w = PROJECT_BOARD_W;
  const lines = (phase ? 1 : 0) + (git ? 1 : 0);
  if (!lines) return;
  const h = lines * (LINE_H + 2) + 2;
  const top = -WALL_TILES * TILE_H + 4;
  const r: Rect[] = [
    [0, top - 1, w, h + 2, C.outline],
    [1, top, w - 2, h, C.ink],
  ];
  let y = top + 1;
  if (phase) {
    const text = `FAZ ${phase.done}/${phase.total}`;
    r.push(...textRects(text, 3, y, C.white));
    const bx = 3 + measure(text) + 3;
    const bw = Math.max(6, w - bx - 3);
    const fill = phase.total > 0 ? Math.round((bw * phase.done) / phase.total) : 0;
    r.push([bx, y + 4, bw, 4, C.outline], [bx + 1, y + 5, bw - 2, 2, C.navy]);
    if (fill > 2)
      r.push([bx + 1, y + 5, fill - 2, 2, phase.done >= phase.total ? C.yellow : C.green]);
    y += LINE_H + 2;
    if (git) r.push([1, y - 1, w - 2, 1, C.slate]);
  }
  if (git) {
    const tail = [
      git.dirty ? `●${git.dirty}` : "",
      git.ahead ? `↑${git.ahead}` : "",
      git.behind ? `↓${git.behind}` : "",
    ]
      .filter(Boolean)
      .join(" ");
    const room = w - 6 - (tail ? measure(tail) + 3 : 0);
    const text = [ellipsize(git.branch, Math.max(10, room)), tail].filter(Boolean).join(" ");
    r.push([1, y, 1, LINE_H, C.rust]); // git-orange edge
    r.push(...textRects(text, 4, y, git.dirty ? C.yellow : C.white));
  }
  shearLeftWall(g, r);
}

/** Newspaper stand in the lobby (§5.7.7). Feet at (0, 0). */
export function drawNewsStand(g: Graphics) {
  g.clear();
  g.rect(-9, -16, 18, 17).fill(C.outline);
  g.rect(-8, -15, 16, 15).fill(C.wood);
  g.rect(-8, -15, 16, 2).fill(C.woodDark);
  // folded papers on the rack
  g.rect(-6, -12, 6, 7).fill(C.white);
  g.rect(-6, -12, 6, 1).fill(C.ink);
  g.rect(-5, -10, 4, 1).fill(C.steel);
  g.rect(-5, -8, 4, 1).fill(C.steel);
  g.rect(1, -11, 5, 6).fill(C.sand);
  g.rect(1, -11, 5, 1).fill(C.ink);
  g.rect(2, -9, 3, 1).fill(C.steel);
  // sign
  g.rect(-10, -22, 20, 7).fill(C.outline);
  g.rect(-9, -21, 18, 5).fill(C.yellow);
  g.rect(-7, -19, 14, 1).fill(C.ink);
}

const CONFETTI = [C.yellow, C.pink, C.sky, C.green, C.white, C.rust];

/** Small falling paper confetti, `t` ms after start, around (0, 0) within `spread` px. */
export function drawConfetti(g: Graphics, t: number, n: number, spread: number, fall: number) {
  for (let i = 0; i < n; i++) {
    const h = (i * 2654435761) >>> 0;
    const x0 = (h % (spread * 2)) - spread;
    const delay = (h >>> 8) % 400;
    const tt = Math.max(0, t - delay);
    if (tt <= 0) continue;
    const y = Math.round(-fall + (tt / 1000) * (fall * 0.9) + ((h >>> 4) % 10));
    if (y > 4) continue;
    const sway = Math.round(Math.sin((tt + i * 90) / 160) * 2);
    const flip = Math.floor(tt / 120 + i) % 2;
    g.rect(x0 + sway, y, flip ? 2 : 1, flip ? 1 : 2).fill(CONFETTI[i % CONFETTI.length]);
  }
}

/** Desk bell, swinging while it rings. Feet at (0, 0). */
export function drawBell(g: Graphics, t: number) {
  const s = t < 1400 ? (Math.floor(t / 110) % 2 ? 1 : -1) : 0;
  g.rect(-3 + s, -6, 7, 1).fill(C.outline);
  g.rect(-2 + s, -9, 5, 3).fill(C.yellow);
  g.rect(-1 + s, -10, 3, 1).fill(C.yellow);
  g.rect(0 + s, -11, 1, 1).fill(C.outline);
  g.rect(-3, -5, 7, 2).fill(C.woodDark);
  if (s !== 0) {
    g.rect(-6, -11, 1, 2).fill(C.white);
    g.rect(6, -11, 1, 2).fill(C.white);
  }
}

/** Rocket rising `rise` px above its pad, flame flickering. Origin = pad. */
export function drawRocket(g: Graphics, t: number, rise: number) {
  const y = -Math.round(rise);
  const fl = Math.floor(t / 90) % 2;
  g.rect(-2, y - 14, 5, 12).fill(C.white);
  g.rect(-1, y - 16, 3, 2).fill(C.white);
  g.rect(0, y - 17, 1, 1).fill(C.rust);
  g.rect(-1, y - 11, 3, 3).fill(C.sky);
  g.rect(-4, y - 5, 2, 4).fill(C.rust);
  g.rect(3, y - 5, 2, 4).fill(C.rust);
  g.rect(-1, y - 2, 3, 2 + fl).fill(C.yellow);
  g.rect(0, y, 1, 2 + fl * 2).fill(C.rust);
  for (let i = 0; i < 4; i++) g.rect(((i * 5) % 7) - 3, y + 4 + i * 3, 1, 1).fill(C.steel);
}

/** "FAZ 6 TAMAM!" ribbon. Bottom-centre at (0, 0). */
export function drawBanner(g: Graphics, text: string) {
  const w = measure(text) + 12;
  const x0 = -Math.floor(w / 2);
  const h = LINE_H + 5;
  g.rect(x0 - 4, -h + 3, 4, h - 2).fill(C.rust);
  g.rect(x0 + w, -h + 3, 4, h - 2).fill(C.rust);
  g.rect(x0 - 1, -h - 1, w + 2, h + 2).fill(C.outline);
  g.rect(x0, -h, w, h).fill(C.pink);
  drawText(g, text, x0 + 6, -h + 2, C.white);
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

// ---------- Faz 9: the cat, the trophy case, level plaques ----------

/** Tabby cat, ~12×9 px, feet at (0, 0). `frame` alternates for walking / breathing. */
export function drawCat(
  g: Graphics,
  anim: "walk" | "sit" | "sleep" | "hide" | "jump" | "rub",
  frame: number,
  dir: "left" | "right",
  mood: "sakin" | "meşgul" | "tedirgin",
) {
  g.clear();
  const s = dir === "right" ? 1 : -1;
  const px = (x: number, y: number, w: number, h: number, c: number) =>
    g.rect(s > 0 ? x : -x - w, y, w, h).fill(c);
  const fur = C.orange;
  const dark = C.rust;
  const puffed = mood === "tedirgin";
  if (anim === "sleep") {
    // curled loaf, tail around, slow breathing
    const b = frame % 2;
    px(-6, -5 - b, 12, 5 + b, C.outline);
    px(-5, -4 - b, 10, 4 + b, fur);
    px(-3, -4 - b, 1, 3, dark);
    px(0, -4 - b, 1, 3, dark);
    px(3, -5 - b, 3, 3, fur); // head tucked
    px(3, -6 - b, 1, 1, C.outline);
    px(5, -6 - b, 1, 1, C.outline);
    px(-6, -1, 8, 1, dark); // tail
    return;
  }
  if (anim === "hide") {
    // only two eyes and the ears in the dark under the desk
    px(-3, -5, 7, 4, C.night);
    px(-2, -4, 1, 1, C.yellow);
    px(1, -4, 1, 1, C.yellow);
    px(-3, -6, 1, 1, fur);
    px(3, -6, 1, 1, fur);
    return;
  }
  const lift = anim === "jump" ? -6 : 0;
  const tall = anim === "sit" ? 2 : 0;
  const p = puffed ? 1 : 0;
  // body
  px(-6 - p, -6 + lift - tall - p, 10 + 2 * p, 4 + tall + 2 * p, C.outline);
  px(-5 - p, -5 + lift - tall - p, 8 + 2 * p, 2 + tall + 2 * p, fur);
  px(-3, -5 + lift - tall - p, 1, 2, dark);
  px(-1, -5 + lift - tall - p, 1, 2, dark);
  // legs
  const step = anim === "walk" ? frame % 2 : 0;
  if (anim !== "sit") {
    px(-5, -2 + lift, 1, 2 - step, C.outline);
    px(2, -2 + lift, 1, 2 - (1 - step), C.outline);
  } else px(-5, -1, 9, 1, C.outline);
  // head
  px(2, -9 + lift - tall, 5, 5, C.outline);
  px(3, -8 + lift - tall, 3, 3, fur);
  px(2, -10 + lift - tall, 1, 1, C.outline);
  px(6, -10 + lift - tall, 1, 1, C.outline);
  px(5, -7 + lift - tall, 1, 1, C.outline); // eye
  // tail: up when happy, puffed when uneasy, swishing while rubbing
  const swish = anim === "rub" ? frame % 2 : 0;
  if (puffed) px(-8, -9 + lift, 2, 5, C.outline);
  else px(-7 - swish, -8 + lift - tall, 1, 4, C.outline);
}

/** A tiny heart floating up `t` ms after a pet. */
export function drawHeart(g: Graphics, t: number) {
  const y = -14 - Math.floor(t / 150);
  g.rect(-2, y, 2, 1).fill(C.red);
  g.rect(1, y, 2, 1).fill(C.red);
  g.rect(-3, y + 1, 7, 2).fill(C.red);
  g.rect(-2, y + 3, 5, 1).fill(C.red);
  g.rect(-1, y + 4, 3, 1).fill(C.red);
  g.rect(0, y + 5, 1, 1).fill(C.red);
}

/** Trophy case in the lobby: the achievements room opens from here. */
export function drawTrophyCase(g: Graphics, earned: number, level: number) {
  g.clear();
  g.rect(-10, -24, 20, 25).fill(C.outline);
  g.rect(-9, -23, 18, 23).fill(C.woodDark);
  g.rect(-8, -22, 16, 9).fill(C.navy);
  g.rect(-8, -11, 16, 9).fill(C.navy);
  // a cup per earned badge (up to 6 visible)
  for (let i = 0; i < Math.min(6, earned); i++) {
    const x = -7 + (i % 3) * 5;
    const y = i < 3 ? -20 : -9;
    g.rect(x, y, 3, 3).fill(C.yellow);
    g.rect(x + 1, y + 3, 1, 2).fill(C.amber);
    g.rect(x, y + 5, 3, 1).fill(C.amber);
  }
  // level plate on top
  const txt = `SV.${level}`;
  const w = measure(txt) + 4;
  g.rect(-Math.ceil(w / 2), -26 - LINE_H, w, LINE_H + 3).fill(C.outline);
  g.rect(-Math.ceil(w / 2) + 1, -25 - LINE_H, w - 2, LINE_H + 1).fill(C.yellow);
  drawText(g, txt, -Math.ceil(w / 2) + 2, -24 - LINE_H, C.ink);
}

/** "SV. 7" plaque by a room's door. */
export function drawLevelPlaque(g: Graphics, level: number) {
  g.clear();
  const txt = `SV.${level}`;
  const w = measure(txt) + 4;
  g.rect(0, 0, w, LINE_H + 3).fill(C.outline);
  g.rect(1, 1, w - 2, LINE_H + 1).fill(C.amber);
  drawText(g, txt, 2, 2, C.ink);
}
