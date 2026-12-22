// Sprite atlases (Faz 10), built by tools/sprites/build.py. Every frame has an integer pivot: the
// world origin for furniture / rooms / tiles, the feet for figures. Drawn into Graphics with
// g.texture() so the scene keeps one batched texture per atlas.
import { Assets, Graphics, Rectangle, Texture } from "pixi.js";
import atlasMeta from "../assets/sprites/atlas.json";
import atlasUrl from "../assets/sprites/atlas.png";
import charsMeta from "../assets/sprites/chars.json";
import charsUrl from "../assets/sprites/chars.png";
import { P } from "./palette";

type Meta = {
  frames: Record<string, [number, number, number, number, number, number]>;
  /** chars only: [y, height] of each style's band */
  bands?: [number, number][] | null;
};
const CHARS = charsMeta as unknown as Meta;
export type Spr = { tex: Texture; px: number; py: number; w: number; h: number };

const frames = new Map<string, Spr>();
let charsImage: HTMLImageElement | null = null;
const lookSheets = new Map<string, Map<string, Spr>>();
const lookCanvases = new Map<string, HTMLCanvasElement>();
let loading: Promise<void> | null = null;

function cut(source: Texture["source"], meta: Meta, into: Map<string, Spr>) {
  for (const [name, [x, y, w, h, px, py]] of Object.entries(meta.frames))
    into.set(name, {
      tex: new Texture({ source, frame: new Rectangle(x, y, w, h) }),
      px,
      py,
      w,
      h,
    });
}

/** Load both atlases once (before the scene is built). */
export function loadSprites(): Promise<void> {
  loading ??= (async () => {
    const tex = await Assets.load<Texture>(atlasUrl);
    cut(tex.source, atlasMeta as unknown as Meta, frames);
    charsImage = await new Promise<HTMLImageElement>((res, rej) => {
      const im = new Image();
      im.onload = () => res(im);
      im.onerror = rej;
      im.src = charsUrl;
    });
  })();
  return loading;
}

export function spritesReady(): boolean {
  return frames.size > 0 && charsImage !== null;
}

export function spr(name: string): Spr | undefined {
  return frames.get(name);
}

/** Draw frame `name` with its pivot at (x, y). Missing frame: nothing. */
export function put(g: Graphics, name: string, x = 0, y = 0, tint = 0xffffff): Spr | undefined {
  const s = frames.get(name);
  if (s) g.texture(s.tex, tint, x - s.px, y - s.py, s.w, s.h);
  return s;
}

// ---------- characters: palette swap of the KEY colours ----------

/** `style`: hair cut + accessory (STYLES in tools/sprites/chars.py). */
export type Look = { shirt: number; hair: number; pants: number; skin: number; style: number };

export const STYLE_COUNT = CHARS.bands?.length ?? 1;
const lookKey = (l: Look) => `${l.style}|${l.shirt}|${l.hair}|${l.pants}|${l.skin}`;
/** Atlas name of a frame in one style. */
const styled = (style: number, name: string) => (style ? `${style}/${name}` : name);

/** Darker partner of each look colour (both from the palette). */
const DARKER = new Map<number, number>([
  [P[16], P[23]], // blue → navy
  [P[12], P[13]], // green → greenDark
  [P[0], P[5]], // rust → woodDark
  [P[27], P[6]], // plum → outline
  [P[1], P[0]], // orange → rust
  [P[15], P[25]], // deepTeal → night
  [P[28], P[27]], // pink → plum
  [P[10], P[9]], // amber → flame
  [P[17], P[16]], // sky → blue
  [P[5], P[6]], // woodDark → outline
  [P[6], P[25]], // outline → night
  [P[24], P[25]], // ink → night
  [P[4], P[5]], // wood → woodDark
  [P[11], P[10]], // yellow → amber
  [P[23], P[24]], // navy → ink
  [P[22], P[23]], // slate → navy
  [P[14], P[15]], // forest → deepTeal
  [P[30], P[31]], // skin → skinDark
  [P[31], P[4]], // skinDark → wood
]);
const darker = (c: number) => DARKER.get(c) ?? c;

const KEY = {
  shirt: P[26],
  shirtDark: P[7],
  hair: P[11],
  hairDark: P[10],
  pants: P[18],
  pantsDark: P[17],
  skin: P[30],
  skinDark: P[31],
} as const;

/** Character frame for one look (sheet recoloured once per look, then cached). */
export function charSprite(look: Look, name: string): Spr | undefined {
  const key = lookKey(look);
  let sheet = lookSheets.get(key);
  if (!sheet && charsImage) {
    const [top, height] = CHARS.bands?.[look.style] ?? [0, charsImage.height];
    const cv = document.createElement("canvas");
    cv.width = charsImage.width;
    cv.height = height;
    const ctx = cv.getContext("2d")!;
    ctx.drawImage(charsImage, 0, -top);
    const img = ctx.getImageData(0, 0, cv.width, cv.height);
    const map = new Map<number, number>([
      [KEY.shirt, look.shirt],
      [KEY.shirtDark, darker(look.shirt)],
      [KEY.hair, look.hair],
      [KEY.hairDark, darker(look.hair)],
      [KEY.pants, look.pants],
      [KEY.pantsDark, darker(look.pants)],
      [KEY.skin, look.skin],
      [KEY.skinDark, darker(look.skin)],
    ]);
    const d = img.data;
    for (let i = 0; i < d.length; i += 4) {
      if (!d[i + 3]) continue;
      const to = map.get((d[i] << 16) | (d[i + 1] << 8) | d[i + 2]);
      if (to === undefined) continue;
      d[i] = (to >> 16) & 255;
      d[i + 1] = (to >> 8) & 255;
      d[i + 2] = to & 255;
    }
    ctx.putImageData(img, 0, 0);
    sheet = new Map();
    const own: Meta = { frames: {} };
    for (const [n, [x, y, ...rest]] of Object.entries(CHARS.frames)) {
      const [st, base] = n.includes("/") ? n.split("/") : ["0", n];
      if (Number(st) === look.style) own.frames[base] = [x, y - top, ...rest];
    }
    cut(Texture.from(cv).source, own, sheet);
    lookSheets.set(key, sheet);
    lookCanvases.set(key, cv);
  }
  return sheet?.get(name);
}

/** Head-and-shoulders portrait (16×16) of a look, for the HTML panels. */
export function drawPortrait(ctx: CanvasRenderingContext2D, look: Look) {
  const name = "char_idle_front_0";
  if (!charSprite(look, name)) return;
  const cv = lookCanvases.get(lookKey(look))!;
  const [x, y, w, , , py] = CHARS.frames[styled(look.style, name)];
  const top = CHARS.bands?.[look.style]?.[0] ?? 0;
  const skip = py - 30; // rows above the head (negative: leave them empty)
  ctx.clearRect(0, 0, 16, 16);
  ctx.drawImage(
    cv,
    x,
    y - top + Math.max(0, skip),
    w,
    16,
    Math.floor((16 - w) / 2),
    Math.max(0, -skip),
    w,
    16,
  );
}
