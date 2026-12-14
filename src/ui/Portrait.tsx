import { useEffect, useRef } from "react";
import { characterRects, lookFor } from "../game/characterArt";
import { C } from "../game/palette";

const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

/** Tiny character portrait (head and torso), drawn from the same pixel rects as the scene. */
export function Portrait({ sessionId, scale = 2 }: { sessionId: string; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (!ctx) return;
    ctx.clearRect(0, 0, 14, 14);
    const rects = characterRects(lookFor(sessionId), "idle", 0, false);
    // feet at (7, 22) → show y ∈ [-21, -8]
    const ox = 7;
    const oy = 22;
    for (const [x, y, w, h] of rects) {
      ctx.fillStyle = hex(C.outline);
      ctx.fillRect(x + ox - 1, y + oy - 1 - 8, w + 2, h + 2);
    }
    for (const [x, y, w, h, c] of rects) {
      ctx.fillStyle = hex(c);
      ctx.fillRect(x + ox, y + oy - 8, w, h);
    }
  }, [sessionId]);
  return (
    <canvas
      ref={ref}
      width={14}
      height={14}
      style={{ width: 14 * scale, height: 14 * scale, imageRendering: "pixelated" }}
    />
  );
}
