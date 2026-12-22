// Scene art (Faz 10): sprites from the atlas (tools/sprites/build.py) + pixel-font text drawn in code.
// Game logic never depends on these.
import { tr } from "../i18n";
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
import { C, hashColor } from "./palette";
import { charSprite, type Look, put, spr } from "./sprites";
import type { Anim, Dir } from "./sim";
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
  return tr(LOOK[kind].label);
}

/** Station sprite at room-local tile coords, offset by room origin. `frame`: 0/1 (screens, LEDs). */
export function drawStation(
  s: Station,
  ox: number,
  oy: number,
  frame = 0,
  g = new Graphics(),
): Graphics {
  g.clear();
  const p = toScreen(ox + s.x, oy + s.y);
  if (!put(g, `st_${s.kind}_${frame}`, p.x, p.y)) put(g, `st_${s.kind}_0`, p.x, p.y);
  g.label = `station:${s.id}`;
  return g;
}

const ROOM_THEMES = [0, 1, 2, 3];

/** Floor, two back walls, window, clock and poster (one sprite). Drawn beneath all objects.
 *  Rug and wainscot colours are stable per project. */
export function drawRoomShell(ox: number, oy: number, id = ""): Graphics {
  const g = new Graphics();
  const p = toScreen(ox, oy);
  const theme = hashColor(id, ROOM_THEMES);
  put(g, theme ? `room_shell_${theme}` : "room_shell", p.x, p.y);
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

/** Lobby carpet (rows < lobbyH) and corridor stone tiles under the whole building. */
export function drawBuildingFloor(w: number, h: number, lobbyH: number): Graphics {
  const g = new Graphics();
  for (let y = -1; y <= h; y++)
    for (let x = -1; x <= w; x++) {
      const p = toScreen(x, y);
      const lobby = y >= 0 && y < lobbyH && x >= 0 && x < w;
      put(g, lobby ? ((x + y) % 2 ? "tile_lobby2" : "tile_lobby") : "tile_corridor", p.x, p.y);
    }
  return g;
}

/** Lobby / corridor decoration sprites at tile corners (static). */
export function drawDecor(items: readonly { name: string; x: number; y: number }[]): Graphics[] {
  return items.map((d) => {
    const g = new Graphics();
    // Blender renders (bl_*) are pivoted at their tile's centre, drawn sprites at its back corner
    const p = d.name.startsWith("bl_") ? toScreen(d.x + 0.5, d.y + 0.5) : toScreen(d.x, d.y);
    put(g, d.name, p.x, p.y);
    g.label = `decor:${d.name}`;
    return g;
  });
}

/** Building sign, hung above the lobby elevator on a dark plate (it never covers furniture). */
export function lobbySign(elevator: { x: number; y: number }, archive = false): Container {
  const c = new Container();
  const text = archive ? tr("ARŞİV KATI") : tr("MESAİ · LOBİ");
  const w = measure(text) + 8;
  const g = new Graphics()
    .rect(0, 0, w, LINE_H + 4)
    .fill(C.outline)
    .rect(1, 1, w - 2, LINE_H + 2)
    .fill(C.navy);
  drawText(g, text, 4, 2, C.yellow);
  c.addChild(g);
  // the elevator is two tiles wide and ~46 px tall
  const p = toScreen(elevator.x + 1, elevator.y);
  c.position.set(Math.round(p.x - w / 2), Math.round(p.y - 46 - LINE_H - 10));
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

export function drawPaper(g: Graphics) {
  g.clear();
  put(g, "paper");
}

/** Context bin (§5.7.6), feet at (0, 0): fill levels 0–3, level 4 overflows (and trembles). */
export function drawBin(g: Graphics, level: number, jitter: number) {
  g.clear();
  put(g, level >= 4 ? "bin_5" : `bin_${Math.max(0, level)}`, level >= 4 ? jitter : 0, 0);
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

/** Text as rects. */
function textRects(text: string, x: number, y: number, color: number): Rect[] {
  const out: Rect[] = [];
  let cx = x;
  for (const ch of text) {
    for (const [rx, ry, w] of textRuns(ch)) out.push([cx + rx, y + ry, w, 1, color]);
    cx += measure(ch) + 1;
  }
  return out;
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
    const text = tr("FAZ {n}", { n: `${phase.done}/${phase.total}` });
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
  // a flat sign hung on the wall (like the token board): sheared text breaks glyphs at 1×–4×
  const lift = Math.floor(w / 4);
  for (const [x, y, rw, h, color] of r) g.rect(x, y - lift, rw, h).fill(color);
}

/** Newspaper stand; origin = centre of its tile. */
export function drawNewsStand(g: Graphics) {
  g.clear();
  put(g, "news_stand", 0, -HALF_H);
}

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
    put(g, `confetti_${(i + flip * 2) % 4}`, x0 + sway, y);
  }
}

/** Desk bell, swinging while it rings. Feet at (0, 0). */
export function drawBell(g: Graphics, t: number) {
  put(g, `bell_${t < 1400 ? Math.floor(t / 110) % 4 : 0}`);
}

/** Rocket rising `rise` px above its pad, flame flickering, smoke puffs. Origin = pad. */
export function drawRocket(g: Graphics, t: number, rise: number) {
  const y = -Math.round(rise);
  put(g, `rocket_${Math.floor(t / 90) % 2}`, 0, y);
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

/** Office cat sprite, feet at (0, 0). Uneasy: puffed up; petted: purring. */
export function drawCat(
  g: Graphics,
  anim: "walk" | "sit" | "sleep" | "hide" | "jump" | "rub",
  frame: number,
  dir: "left" | "right",
  mood: "sakin" | "meşgul" | "tedirgin",
  purring = false,
) {
  g.clear();
  const a =
    purring && anim === "sit" ? "purr" : mood === "tedirgin" && anim === "sit" ? "puff" : anim;
  const n = a === "walk" ? 4 : 2;
  put(g, `cat_${a}_${frame % n}`);
  g.scale.x = dir === "right" ? 1 : -1;
}

/** A tiny heart floating up `t` ms after a pet. */
export function drawHeart(g: Graphics, t: number) {
  put(g, "heart", 0, -14 - Math.floor(t / 150));
}

/** Trophy case in the lobby (origin = centre of its tile): a cup per earned badge, level plate. */
export function drawTrophyCase(g: Graphics, earned: number, level: number) {
  g.clear();
  put(g, "trophy_case", 0, -HALF_H);
  // the glass front is the +y face at Y = 10 (world units); cups stand on three shelves
  const rel = (X: number, Z: number) => ({ x: X - 10, y: Math.round((X + 10) / 2 - Z) - HALF_H });
  for (let i = 0; i < Math.min(9, earned); i++) {
    const q = rel(4 + (i % 3) * 3, 4 + Math.floor(i / 3) * 9);
    put(g, "cup", q.x, q.y);
  }
  const txt = tr("SV.{n}", { n: level });
  const w = measure(txt) + 4;
  const top = rel(7, 40);
  g.rect(top.x - Math.ceil(w / 2), top.y - LINE_H, w, LINE_H + 3).fill(C.outline);
  g.rect(top.x - Math.ceil(w / 2) + 1, top.y - LINE_H + 1, w - 2, LINE_H + 1).fill(C.yellow);
  drawText(g, txt, top.x - Math.ceil(w / 2) + 2, top.y - LINE_H + 2, C.ink);
}

/** Character sprite (§5.4): per-session colours, own small sprite for subagents. */
export function drawCharacter(
  g: Graphics,
  look: Look,
  anim: Anim,
  frame: number,
  dir: Dir,
  small = false,
) {
  g.clear();
  const back = dir === "NE" || dir === "NW";
  const s = charSprite(
    look,
    `${small ? "sub" : "char"}_${anim}_${back ? "back" : "front"}_${frame}`,
  );
  if (s) g.texture(s.tex, 0xffffff, -s.px, -s.py, s.w, s.h);
  g.scale.x = dir === "SW" || dir === "NW" ? -1 : 1;
}

/** Atlas frame lookup (tests / QA). */
export const hasSprite = (name: string) => spr(name) !== undefined;

/** "SV. 7" plaque by a room's door. */
export function drawLevelPlaque(g: Graphics, level: number) {
  g.clear();
  const txt = tr("SV.{n}", { n: level });
  const w = measure(txt) + 4;
  g.rect(0, 0, w, LINE_H + 3).fill(C.outline);
  g.rect(1, 1, w - 2, LINE_H + 1).fill(C.amber);
  drawText(g, txt, 2, 2, C.ink);
}

/** Elevator to / from the Archive floor; origin = back corner of its first tile. */
export function drawElevator(g: Graphics, archive: boolean) {
  g.clear();
  put(g, archive ? "elevator_1" : "elevator_0");
}
