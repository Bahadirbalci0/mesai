import { useEffect, useRef, useState } from "react";
import { inTauri, invoke, onAgentEvents } from "./bridge";
import { visibleRooms } from "./game/building";
import { createPixiApp } from "./game/pixiSetup";
import { loadReplay, play, readReplayOptions } from "./game/replay";
import { OfficeScene } from "./game/scene";
import { CharacterSim } from "./game/sim";
import { useCharTrace } from "./store/chars";
import { useOffice } from "./store/office";
import type { DebugSnapshot } from "./types";
import { DebugPanel } from "./ui/DebugPanel";
import { HookSettings } from "./ui/HookSettings";

const replayOpts = readReplayOptions(window.location.search);
const replayStart = Date.now();
const frozen = replayOpts?.freeze != null;
const clock = frozen ? () => replayStart + replayOpts!.freeze! * 1000 : () => Date.now();
const sim = new CharacterSim();
sim.onTrace = (e) => useCharTrace.getState().push(e);

declare global {
  interface Window {
    __office?: { scene: OfficeScene; ready: boolean; sim: CharacterSim };
  }
}

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);
  const [panel, setPanel] = useState<"debug" | "hooks" | null>(
    replayOpts || !inTauri ? null : "debug",
  );
  const rooms = useOffice((s) => s.rooms);

  // Pixi + scene lifecycle: one Application for the window's lifetime. (Creating and destroying
  // a second one, as StrictMode's double effect would, corrupts Pixi's shared batcher pool.)
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    void getScene(host).then((scene) => {
      sceneRef.current = scene;
      scene.setRooms(currentSceneRooms());
    });
  }, []);

  // Data sources: replay fixture, or the Tauri backend
  useEffect(() => {
    const { applyEvent, seedRooms } = useOffice.getState();
    if (replayOpts) {
      let stop = () => {};
      let cancelled = false; // StrictMode runs this effect twice: play the fixture only once
      void loadReplay(replayOpts.name).then((evs) => {
        if (cancelled) return;
        stop = play(
          evs,
          replayOpts,
          (e, ts) => {
            applyEvent(e, ts);
            sim.apply(e, ts);
            sceneRef.current?.wake();
          },
          replayStart,
        );
        if (frozen) sim.advance(clock());
      });
      return () => {
        cancelled = true;
        stop();
      };
    }
    if (!inTauri) return;
    void invoke<DebugSnapshot>("get_debug_snapshot").then((snap) => {
      seedRooms(
        snap.projects.map((p) => ({ id: p.id, name: p.name, lastActivity: p.lastActivity })),
      );
      for (const s of snap.activeSessions) {
        applyEvent(
          { kind: "session_start", sessionId: s.id, projectId: s.projectId },
          s.lastEventAt,
        );
        if (s.lastKind !== "session_end") sim.spawnSeated(s.id, s.projectId, Date.now());
      }
      sceneRef.current?.wake();
    });
    const un = onAgentEvents((evs) => {
      for (const e of evs) {
        applyEvent(e, e.ts);
        sim.apply(e, Date.now());
      }
      sceneRef.current?.wake();
    });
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

let scenePromise: Promise<OfficeScene> | null = null;

function getScene(host: HTMLElement): Promise<OfficeScene> {
  scenePromise ??= createPixiApp(host).then((app) => {
    const scene = new OfficeScene(app);
    if (replayOpts) scene.setHourOverride(replayOpts.hour ?? 12);
    scene.setRooms(currentSceneRooms());
    scene.attachSim(sim, clock, frozen);
    window.__office = { scene, ready: true, sim };
    return scene;
  });
  return scenePromise;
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
