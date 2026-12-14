import { useEffect, useRef, useState } from "react";
import type { Application } from "pixi.js";
import { createPixiApp } from "./game/pixiSetup";
import { DebugPanel } from "./ui/DebugPanel";
import { HookSettings } from "./ui/HookSettings";

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const [panel, setPanel] = useState<"debug" | "hooks" | null>("debug");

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

  return (
    <>
      <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
      <div className="toolbar">
        <button
          className={panel === "debug" ? "on" : ""}
          onClick={() => setPanel((p) => (p === "debug" ? null : "debug"))}
        >
          Debug
        </button>
        <button
          className={panel === "hooks" ? "on" : ""}
          onClick={() => setPanel((p) => (p === "hooks" ? null : "hooks"))}
        >
          ⚙ Bağlantı
        </button>
      </div>
      {panel === "debug" && <DebugPanel />}
      {panel === "hooks" && <HookSettings onClose={() => setPanel(null)} />}
    </>
  );
}
