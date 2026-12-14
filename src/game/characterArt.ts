// Placeholder capsule characters (§6.3): drawn from integer rects, palette colours only.
// Drawn facing right (SE/NE); SW/NW are the same drawing mirrored with scale.x = -1.
import { Graphics } from "pixi.js";
import { C, hashColor } from "./palette";
import type { Anim, Dir } from "./sim";

export type Look = { shirt: number; hair: number; pants: number };

const SHIRTS = [C.blue, C.green, C.rust, C.plum, C.orange, C.deepTeal, C.pink, C.amber, C.sky];
const HAIRS = [C.woodDark, C.outline, C.ink, C.amber, C.wood, C.rust, C.yellow];
const PANTS = [C.navy, C.slate, C.ink, C.woodDark, C.forest];

/** Stable per-session look (§5.4): several sessions in one room look different. */
export function lookFor(sessionId: string): Look {
  return {
    shirt: hashColor(sessionId, SHIRTS),
    hair: hashColor(`h:${sessionId}`, HAIRS),
    pants: hashColor(`p:${sessionId}`, PANTS),
  };
}

export const FRAMES: Record<Anim, number> = {
  idle: 1,
  sit: 1,
  walk: 4,
  sit_type: 2,
  read: 2,
  search: 2,
  press_button: 2,
  look: 2,
  write_board: 2,
  raise_hand: 2,
  error: 2,
  drink: 4,
  wave: 2,
  cheer: 2,
};

export const FPS = 8;

export function frameAt(anim: Anim, nowMs: number): number {
  return Math.floor(nowMs / (1000 / FPS)) % FRAMES[anim];
}

type R = [x: number, y: number, w: number, h: number, color: number];

/** Pixel rects for one frame, feet at (0, 0), facing right. */
export function characterRects(look: Look, anim: Anim, frame: number, back: boolean): R[] {
  const sitting = anim === "sit" || anim === "sit_type";
  const lift = sitting ? 3 : 0; // sitting: body lower, legs shorter
  const bob = anim === "walk" && frame % 2 === 1 ? -1 : 0;
  const shake = anim === "error" ? (frame === 0 ? -1 : 1) : 0;
  const by = bob + lift; // body offset (positive = lower)
  const out: R[] = [];

  // legs
  if (sitting) {
    out.push([-3, -3, 6, 2, look.pants], [2, -3, 2, 3, look.pants]);
  } else {
    const step = anim === "walk" ? [0, 1, 0, -1][frame] : 0;
    out.push([-3, -6 + Math.max(0, step), 2, 6 - Math.max(0, step), look.pants]);
    out.push([1, -6 + Math.max(0, -step), 2, 6 - Math.max(0, -step), look.pants]);
  }
  // torso
  out.push([-4 + shake, -13 + by, 8, 7, look.shirt]);
  // head + hair
  out.push([-3 + shake, -19 + by, 6, 6, C.skin]);
  if (back) out.push([-3 + shake, -20 + by, 6, 5, look.hair]);
  else {
    out.push([-3 + shake, -20 + by, 6, 2, look.hair], [-3 + shake, -18 + by, 1, 2, look.hair]);
    out.push([1 + shake, -17 + by, 1, 1, C.ink]); // eye
  }

  // arms (front arm on the right side of the drawing)
  const arm = (x: number, y: number, h = 5) => out.push([x + shake, y + by, 1, h, C.skin]);
  const f = frame % 2;
  switch (anim) {
    case "cheer":
      out.push([-5, -22 + by - f, 1, 10, C.skin], [-6, -23 + by - f, 2, 2, C.skin]);
      out.push([4, -22 + by - f, 1, 10, C.skin], [4, -23 + by - f, 2, 2, C.skin]);
      break;
    case "raise_hand":
      arm(-5, -12);
      out.push([4, -22 + by - f, 1, 10, C.skin], [4, -23 + by - f, 2, 2, C.skin]);
      break;
    case "wave":
      arm(-5, -12);
      out.push([5, -18 + by - f, 1, 6, C.skin]);
      break;
    case "write_board":
      arm(-5, -12);
      out.push([5, -17 + by + f, 1, 5, C.skin], [5, -18 + by + f, 1, 1, C.white]);
      break;
    case "read":
      out.push([0, -11 + by + f, 5, 3, C.rust], [0, -11 + by + f, 5, 1, C.wood]);
      arm(-5, -12);
      arm(4, -12, 3);
      break;
    case "search":
      arm(-5, -12);
      out.push([4, -10 + by + f, 2, 1, C.skin], [5, -12 + by, 1, 3, C.skin]);
      break;
    case "press_button":
      arm(-5, -12);
      out.push([4, -12 + by, 1, 3, C.skin], [5, -10 + by + f, 2, 1, C.skin]);
      break;
    case "look":
      arm(-5, -12);
      out.push([4, -13 + by, 1, 2, C.skin], [5, -14 + by - f, 2, 1, C.skin]);
      break;
    case "sit_type":
      out.push([4, -10 + by + f, 2, 1, C.skin], [-5, -11 + by + (1 - f), 1, 3, C.skin]);
      break;
    case "drink":
      arm(-5, -12);
      out.push([4, -14 + by - (frame === 1 ? 2 : 0), 2, 2, C.white]);
      out.push([4, -12 + by - (frame === 1 ? 2 : 0), 1, 3, C.skin]);
      break;
    case "error":
      arm(-5, -12);
      arm(4, -12);
      if (f === 0) out.push([-1, -25 + by, 2, 3, C.red], [-1, -21 + by, 2, 1, C.red]);
      break;
    default:
      arm(-5, -12);
      arm(4, -12);
  }
  return out;
}

/** Subagent sprite (§5.4): its own smaller drawing (no fractional scaling), ~14 px tall. */
export function smallRects(look: Look, anim: Anim, frame: number, back: boolean): R[] {
  const bob = anim === "walk" && frame % 2 === 1 ? -1 : 0;
  const shake = anim === "error" ? (frame === 0 ? -1 : 1) : 0;
  const out: R[] = [];
  const step = anim === "walk" ? [0, 1, 0, -1][frame] : 0;
  out.push([-2, -4 + Math.max(0, step), 1, 4 - Math.max(0, step), look.pants]);
  out.push([1, -4 + Math.max(0, -step), 1, 4 - Math.max(0, -step), look.pants]);
  out.push([-3 + shake, -9 + bob, 6, 5, look.shirt]);
  out.push([-2 + shake, -13 + bob, 4, 4, C.skin]);
  if (back) out.push([-2 + shake, -14 + bob, 4, 3, look.hair]);
  else {
    out.push([-2 + shake, -14 + bob, 4, 1, look.hair]);
    out.push([1 + shake, -12 + bob, 1, 1, C.ink]);
  }
  const f = frame % 2;
  switch (anim) {
    case "raise_hand":
      out.push([-4, -8 + bob, 1, 3, C.skin], [3, -15 + bob - f, 1, 7, C.skin]);
      break;
    case "read":
    case "search":
    case "look":
    case "press_button":
    case "write_board":
      out.push([-4, -8 + bob, 1, 3, C.skin], [3, -8 + bob + f, 2, 1, C.skin]);
      break;
    case "error":
      out.push([-4, -8, 1, 3, C.skin], [3, -8, 1, 3, C.skin]);
      if (f === 0) out.push([0, -18, 1, 2, C.red], [0, -15, 1, 1, C.red]);
      break;
    default:
      out.push([-4 + shake, -8 + bob, 1, 3, C.skin], [3 + shake, -8 + bob, 1, 3, C.skin]);
  }
  return out;
}

/** Bounding-box outline: 1px dark ring drawn under every rect (simple silhouette outline). */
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
  const rects = small
    ? smallRects(look, anim, frame, back)
    : characterRects(look, anim, frame, back);
  for (const [x, y, w, h] of rects) g.rect(x - 1, y - 1, w + 2, h + 2).fill(C.outline);
  for (const [x, y, w, h, c] of rects) g.rect(x, y, w, h).fill(c);
  g.scale.x = dir === "SW" || dir === "NW" ? -1 : 1;
}
