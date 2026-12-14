// Camera state (§5.3): integer zoom only, integer pan. Pure helpers.
export const MIN_ZOOM = 1;
export const MAX_ZOOM = 4;

export type Camera = { zoom: number; x: number; y: number };

export function clampZoom(z: number): number {
  return Math.min(MAX_ZOOM, Math.max(MIN_ZOOM, Math.round(z)));
}

/** Zoom by `step` (±1) keeping the world point under (px, py) fixed. */
export function zoomAt(cam: Camera, step: number, px: number, py: number): Camera {
  const zoom = clampZoom(cam.zoom + step);
  if (zoom === cam.zoom) return cam;
  const wx = (px - cam.x) / cam.zoom;
  const wy = (py - cam.y) / cam.zoom;
  return { zoom, x: Math.round(px - wx * zoom), y: Math.round(py - wy * zoom) };
}

export function pan(cam: Camera, dx: number, dy: number): Camera {
  return { ...cam, x: Math.round(cam.x + dx), y: Math.round(cam.y + dy) };
}

/** Centre a world-space rectangle on the screen at the largest integer zoom that fits (≤ maxZoom). */
export function fit(
  rect: { x: number; y: number; w: number; h: number },
  viewW: number,
  viewH: number,
  maxZoom = MAX_ZOOM,
): Camera {
  const zoom = clampZoom(Math.min(maxZoom, Math.floor(Math.min(viewW / rect.w, viewH / rect.h))));
  return {
    zoom,
    x: Math.round(viewW / 2 - (rect.x + rect.w / 2) * zoom),
    y: Math.round(viewH / 2 - (rect.y + rect.h / 2) * zoom),
  };
}
