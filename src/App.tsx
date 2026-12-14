import { useEffect, useRef, useState } from "react";
import type { Application } from "pixi.js";
import { inTauri, invoke, onAgentEvents } from "./bridge";
import { visibleRooms } from "./game/building";
import { createPixiApp } from "./game/pixiSetup";
import { loadReplay, play, readReplayOptions } from "./game/replay";
import { OfficeScene } from "./game/scene";
import { useOffice } from "./store/office";
import type { DebugSnapshot } from "./types";
import { DebugPanel } from "./ui/DebugPanel";
import { HookSettings } from "./ui/HookSettings";

const replayOpts = readReplayOptions(window.location.search);

declare global {
  interface Window {
    __office?: { scene: OfficeScene; ready: boolean };
  }
}

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);
  const [panel, setPanel] = useState<"debug" | "hooks" | null>(
    replayOpts || !inTauri ? null : "debug",
  );
  const rooms = useOffice((s) => s.rooms);

  // Pixi + scene lifecycle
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
      const scene = new OfficeScene(a);
      if (replayOpts) scene.setHourOverride(replayOpts.hour ?? 12);
      sceneRef.current = scene;
      scene.setRooms(currentSceneRooms());
      window.__office = { scene, ready: true };
    });
    return () => {
      cancelled = true;
      sceneRef.current?.destroy();
      sceneRef.current = null;
      app?.destroy(true);
    };
  }, []);

  // Data sources: replay fixture, or the Tauri backend
  useEffect(() => {
    const { applyEvent, seedRooms } = useOffice.getState();
    if (replayOpts) {
      let stop = () => {};
      void loadReplay(replayOpts.name).then((evs) => {
        stop = play(evs, replayOpts, (e, ts) => applyEvent(e, ts));
      });
      return () => stop();
    }
    if (!inTauri) return;
    void invoke<DebugSnapshot>("get_debug_snapshot").then((snap) => {
      seedRooms(
        snap.projects.map((p) => ({ id: p.id, name: p.name, lastActivity: p.lastActivity })),
      );
      for (const s of snap.activeSessions)
        applyEvent(
          { kind: "session_start", sessionId: s.id, projectId: s.projectId },
          s.lastEventAt,
        );
    });
    const un = onAgentEvents((evs) => evs.forEach((e) => applyEvent(e, e.ts)));
    return () => void un.then((u) => u());
  }, []);

  useEffect(() => {
    sceneRef.current?.setRooms(currentSceneRooms());
  }, [rooms]);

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

function currentSceneRooms() {
  const all = Object.values(useOffice.getState().rooms);
  return visibleRooms(all, Date.now()).map((r) => ({
    id: r.id,
    name: r.name,
    lastActivity: r.lastActivity,
    activeSessions: r.sessions.length,
  }));
}
