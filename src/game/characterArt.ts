// Character looks and animation timing (§5.4). The art itself is in the sprite atlas
// (tools/sprites/chars.py); SW/NW are the SE/NE frames mirrored with scale.x = -1.
import { C, hashColor } from "./palette";
import type { Anim } from "./sim";

import { type Look, STYLE_COUNT } from "./sprites";
export type { Look };

const SHIRTS = [C.blue, C.green, C.rust, C.plum, C.orange, C.deepTeal, C.pink, C.amber, C.sky];
const HAIRS = [C.woodDark, C.outline, C.ink, C.amber, C.wood, C.rust, C.yellow];
const PANTS = [C.navy, C.slate, C.ink, C.woodDark, C.forest];

const SKINS = [C.skin, C.skin, C.skinDark, C.tan];
const STYLES = Array.from({ length: STYLE_COUNT }, (_, i) => i);

/** Stable per-session look (§5.4): several sessions in one room look different. */
export function lookFor(sessionId: string): Look {
  return {
    shirt: hashColor(sessionId, SHIRTS),
    hair: hashColor(`h:${sessionId}`, HAIRS),
    pants: hashColor(`p:${sessionId}`, PANTS),
    skin: hashColor(`t:${sessionId}`, SKINS),
    style: hashColor(`c:${sessionId}`, STYLES),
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
