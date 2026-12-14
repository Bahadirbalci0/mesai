// Isometric math (§5.1). Pure functions, integer results only.
export const TILE_W = 32;
export const TILE_H = 16;
export const HALF_W = TILE_W / 2; // 16
export const HALF_H = TILE_H / 2; // 8
export const WALL_TILES = 3;

export type Pt = { x: number; y: number };

/** World tile (x, y, z) → screen pixel of the tile's top corner. */
export function toScreen(x: number, y: number, z = 0): Pt {
  return { x: Math.round((x - y) * HALF_W), y: Math.round((x + y) * HALF_H - z * TILE_H) };
}

/** Screen pixel → tile containing it (z = 0). */
export function toTile(sx: number, sy: number): Pt {
  const fx = (sx / HALF_W + sy / HALF_H) / 2;
  const fy = (sy / HALF_H - sx / HALF_W) / 2;
  return { x: Math.floor(fx), y: Math.floor(fy) };
}

/** Depth for sorting: larger is drawn later (in front). */
export function depth(x: number, y: number, z = 0): number {
  return (x + y) * 100 + z;
}

/** Multi-tile object: use its front-most corner (largest x + y). */
export function footprintDepth(x: number, y: number, w: number, h: number, z = 0): number {
  return depth(x + w - 1, y + h - 1, z);
}
