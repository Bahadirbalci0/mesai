import { useEffect, useRef } from "react";
import type { Application } from "pixi.js";
import { createPixiApp } from "./game/pixiSetup";

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let app: Application | null = null;
    let cancelled = false;
    const host = hostRef.current;
    if (!host) return;
    void createPixiApp(host).then((a) => {
      if (cancelled) {
        a.destroy(true);
        return;
      }
      app = a;
    });
    return () => {
      cancelled = true;
      app?.destroy(true);
    };
  }, []);

  return <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />;
}
