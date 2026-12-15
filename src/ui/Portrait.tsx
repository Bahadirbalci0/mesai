import { useEffect, useRef, useState } from "react";
import { lookFor } from "../game/characterArt";
import { drawPortrait, loadSprites } from "../game/sprites";

/** Tiny character portrait (head and shoulders) from the same sprite as the scene. */
export function Portrait({ sessionId, scale = 2 }: { sessionId: string; scale?: number }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [ready, setReady] = useState(false);
  useEffect(() => void loadSprites().then(() => setReady(true)), []);
  useEffect(() => {
    const ctx = ref.current?.getContext("2d");
    if (ctx && ready) drawPortrait(ctx, lookFor(sessionId));
  }, [sessionId, ready]);
  return (
    <canvas
      ref={ref}
      width={16}
      height={16}
      style={{ width: 16 * scale, height: 16 * scale, imageRendering: "pixelated" }}
    />
  );
}
