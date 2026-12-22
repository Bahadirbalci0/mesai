import { tr } from "./i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { inTauri, invoke, listen, onAgentEvents } from "./bridge";
import { archivedRooms, visibleRooms } from "./game/building";
import { loadRoomPrefs, roomPrefs, shownRoom } from "./roomPrefs";
import { createPixiApp } from "./game/pixiSetup";
import { loadSprites } from "./game/sprites";
import { loadReplay, play, readReplayOptions } from "./game/replay";
import type { ReplayEvent } from "./game/replay";
import { OfficeScene, type Selection } from "./game/scene";
import { type AlertKind, CharacterSim } from "./game/sim";
import { getPref, onPrefChange, setPref } from "./prefs";
import { useCharTrace } from "./store/chars";
import { type ContextFill, liveRows, useLive } from "./store/live";
import { useOffice } from "./store/office";
import type { AgentEvent, DebugSnapshot } from "./types";
import { DebugPanel } from "./ui/DebugPanel";
import { DetailPanel } from "./ui/DetailPanel";
import { SettingsPanel } from "./ui/Settings";
import { MiniChrome } from "./ui/MiniChrome";
import { StatusBar } from "./ui/StatusBar";
import { AgentsPanel } from "./ui/AgentsPanel";
import { type UsageReport, UsagePanel } from "./ui/UsagePanel";
import { GazettePanel } from "./ui/GazettePanel";
import { type Board, type Celebration, useBoards } from "./boards";
import { playSound, type SoundEvent } from "./audio";
import { type AchSnapshot, type Award, useAch } from "./achievements";
import { AchievementsPanel, AchievementToasts } from "./ui/AchievementsPanel";
import { WaitingPanel } from "./ui/WaitingPanel";

const replayOpts = readReplayOptions(window.location.search);
const replayStart = Date.now();
const frozen = replayOpts?.freeze != null;
const clock = frozen ? () => replayStart + replayOpts!.freeze! * 1000 : () => Date.now();
const sim = new CharacterSim();
sim.onTrace = (e) => useCharTrace.getState().push(e);
/** Second window: frameless, always on top (§5.7.2). */
export const isMini = window.location.hash === "#mini";

type Alert = {
  sessionId: string;
  projectId: string;
  kind: AlertKind | "clear";
  text: string;
  ts: number;
};

/** Recompute the "Seni bekleyenler" rows from the simulation. */
function refreshLive() {
  const rooms = useOffice.getState().rooms;
  const activeSubs: Record<string, string[]> = {};
  for (const c of sim.list())
    if (c.agentId && !c.gone && c.mode !== "leaving") (activeSubs[c.sessionId] ??= []).push(c.id);
  const contexts: Record<string, ContextFill> = {};
  for (const c of sim.list()) {
    const f = c.agentId ? null : window.__office?.scene.binFill(c.id);
    if (f) contexts[c.id] = { used: f.used, window: f.window };
  }
  useLive.getState().set({
    contexts,
    rows: liveRows(sim.list(), clock(), (id) => rooms[id]?.name ?? id),
    teams: Object.fromEntries([...sim.teams].map(([k, v]) => [k, [...v]])),
    activeSubs,
    now: clock(),
  });
}

type ContextRow = { sessionId: string; used: number; window: number; ts: number };
// replay-only lines feeding the context bins and wall boards (the app polls the backend instead)
const replayContext = new Map<string, ContextRow>();
const replayTokens = new Map<string, number>();
const replayBoards = new Map<string, Board>();

// celebrations that came before the scene existed (replay freeze applies everything at once)
const pendingCelebrations: Celebration[] = [];
// a permission request that came before the scene existed: focus it once the scene is up
let pendingFocus: string | null = null;

function celebrate(scene: OfficeScene | null, c: Celebration, sound: boolean) {
  if (c.kind === "push") {
    sim.cheer(c.projectId, c.ts);
    scene?.cat.jump(c.ts);
  }
  if (scene) scene.celebrate(c);
  else pendingCelebrations.push(c);
  if (sound) playSound(c.kind, c.projectId);
}

/** Event → sound (§5.7.11). Subagent tool calls stay quiet. */
const EVENT_SOUND: Partial<Record<AgentEvent["kind"], SoundEvent>> = {
  tool_start: "tool_start",
  tool_ok: "tool_ok",
  tool_fail: "tool_fail",
  permission_wait: "permission",
  idle: "done",
  subagent_start: "subagent_in",
  subagent_stop: "subagent_out",
};
function eventSound(e: AgentEvent) {
  const s = EVENT_SOUND[e.kind];
  if (!s || (e.agentId && s.startsWith("tool_"))) return;
  playSound(s, e.projectId);
}

/** XP / badge snapshot → store + trophy case and door plaques. */
function applyLevels(scene: OfficeScene | null, s: AchSnapshot) {
  useAch.getState().set(s);
  scene?.setLevels(
    s.global.level,
    s.badges.filter((b) => b.earnedAt !== null).length,
    new Map(Object.entries(s.projects).map(([k, v]) => [k, v.level])),
  );
}

/** Events listeners outside React (auto-focus, mini refocus) subscribe here. */
const eventHooks = new Set<
  (e: Pick<AgentEvent, "kind" | "sessionId" | "projectId" | "agentId">) => void
>();

declare global {
  interface Window {
    __office?: { scene: OfficeScene; ready: boolean; sim: CharacterSim };
  }
}

export default function App() {
  const hostRef = useRef<HTMLDivElement>(null);
  const sceneRef = useRef<OfficeScene | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const rooms = useOffice((s) => s.rooms);

  // Pixi + scene lifecycle: one Application for the window's lifetime. (Creating and destroying
  // a second one, as StrictMode's double effect would, corrupts Pixi's shared batcher pool.)
  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    void getScene(host).then((scene) => {
      sceneRef.current = scene;
      applyRooms(scene);
      void loadRoomPrefs().then(() => applyRooms(scene));

      // replay lines that arrived before the scene existed
      scene.setBoards([...replayBoards.values()]);
      pendingCelebrations.splice(0).forEach((c) => scene.celebrate(c));
      if (pendingFocus) {
        scene.focusChar(pendingFocus);
        useLive.getState().set({ vignette: true });
        pendingFocus = null;
      }
      void getPref("ui_cat_name", "Tekir").then((n) => (scene.catName = n));
      onPrefChange(({ key, value }) => {
        if (key === "ui_cat_name") scene.catName = value || "Tekir";
        if (key === "archive_days" || key === "room_overrides")
          void loadRoomPrefs().then(() => applyRooms(scene));
      });
      scene.onCat = (what) => {
        playSound("cat");
        if (what === "pet" && inTauri && !replayOpts) void invoke("cat_pet");
      };
      const snap = useAch.getState().snap;
      if (snap) applyLevels(scene, snap);
      else if (replayOpts)
        void import("../tests/fixtures/achievements/demo.json").then((m) =>
          applyLevels(sceneRef.current, m.default as unknown as AchSnapshot),
        );
      scene.setContext([...replayContext.values()]);
      if (frozen) refreshLive();
      scene.setRoomTokens([...replayTokens].map(([id, total]) => ({ id, total })));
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
            const x = e as ReplayEvent & {
              alert?: AlertKind | "clear";
              used?: number;
              window?: number;
              total?: number;
              board?: Omit<Board, "projectId">;
              celebration?: Celebration["kind"];
            };
            const a = x.alert;
            if ((x.kind as string) === "context") {
              replayContext.set(e.sessionId, {
                sessionId: e.sessionId,
                used: x.used ?? 0,
                window: x.window ?? 200_000,
                ts,
              });
              sceneRef.current?.setContext([...replayContext.values()]);
            } else if ((x.kind as string) === "room_tokens") {
              replayTokens.set(e.projectId, x.total ?? 0);
              sceneRef.current?.setRoomTokens(
                [...replayTokens].map(([id, total]) => ({ id, total })),
              );
            } else if ((x.kind as string) === "board" && x.board) {
              const b = { projectId: e.projectId, ...x.board };
              replayBoards.set(e.projectId, b);
              useBoards.getState().put(b);
              sceneRef.current?.setBoards([...replayBoards.values()]);
            } else if ((x.kind as string) === "celebrate" && x.celebration) {
              celebrate(
                sceneRef.current,
                { projectId: e.projectId, kind: x.celebration, text: e.text ?? "", ts },
                false,
              );
            } else if (a) sim.setAlert(e.sessionId, a, e.text ?? "", ts);
            else {
              applyEvent(e, ts);
              sim.apply(e, ts);
              eventHooks.forEach((h) => h(e));
            }
            sceneRef.current?.wake();
            if (!frozen) refreshLive();
          },
          replayStart,
        );
        if (frozen) sim.advance(clock());
        refreshLive();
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
      refreshLive();
    });
    void invoke<AchSnapshot | null>("achievements_get").then(
      (s) => s && applyLevels(sceneRef.current, s),
    );
    void invoke<Board[]>("boards_get").then((bs) => {
      useBoards.getState().setAll(bs);
      sceneRef.current?.setBoards(bs);
    });
    const unsubs = [
      onAgentEvents((evs) => {
        for (const e of evs) {
          applyEvent(e, e.ts);
          sim.apply(e, Date.now());
          eventHooks.forEach((h) => h(e));
          eventSound(e);
        }
        sceneRef.current?.wake();
        refreshLive();
      }),
      listen<Board>("board-update", (b) => {
        useBoards.getState().put(b);
        sceneRef.current?.setBoards(Object.values(useBoards.getState().boards));
      }),
      listen<Celebration>("celebrate", (c) =>
        celebrate(sceneRef.current, { ...c, ts: Date.now() }, true),
      ),
      listen<Award>("achievement", (a) => {
        useAch.getState().toast(a);
        playSound("achievement");
      }),
      listen<AchSnapshot>("xp-update", (s) => applyLevels(sceneRef.current, s)),
      listen<Alert[]>("agent-alerts", (alerts) => {
        for (const a of alerts) sim.setAlert(a.sessionId, a.kind, a.text, Date.now());
        sceneRef.current?.wake();
        refreshLive();
      }),
    ];
    return () => unsubs.forEach((p) => void p.then((u) => u()));
  }, []);

  // context bins (5 s) and today's tokens on the wall boards (30 s), from the backend
  useEffect(() => {
    if (!inTauri || replayOpts) return;
    const ctx = () => {
      const ids = sim
        .list()
        .filter((c) => !c.agentId && !c.gone)
        .map((c) => c.id);
      if (ids.length)
        void invoke<ContextRow[]>("context_fill", { sessionIds: ids }).then(
          (rows) => sceneRef.current?.setContext(rows),
          () => {},
        );
    };
    const tokens = () =>
      void invoke<UsageReport>("usage_report", { days: 1 }).then(
        (r) =>
          sceneRef.current?.setRoomTokens(r.projects.map((p) => ({ id: p.id, total: p.total }))),
        () => {},
      );
    ctx();
    tokens();
    const a = window.setInterval(ctx, 5_000);
    const b = window.setInterval(tokens, 30_000);
    return () => {
      window.clearInterval(a);
      window.clearInterval(b);
    };
  }, []);

  // live rows tick (durations, timers inside the simulation)
  useEffect(() => {
    if (frozen) return;
    const iv = window.setInterval(refreshLive, 1000);
    return () => window.clearInterval(iv);
  }, []);

  useEffect(() => {
    if (sceneRef.current) applyRooms(sceneRef.current);
  }, [rooms]);

  if (isMini) return <MiniChrome hostRef={hostRef} sceneRef={sceneRef} eventHooks={eventHooks} />;
  return <MainChrome hostRef={hostRef} sceneRef={sceneRef} panel={panel} setPanel={setPanel} />;
}

type Panel = "debug" | "hooks" | "usage" | "gazette" | "trophies" | "agents" | null;

function MainChrome({
  hostRef,
  sceneRef,
  panel,
  setPanel,
}: {
  hostRef: React.RefObject<HTMLDivElement | null>;
  sceneRef: React.RefObject<OfficeScene | null>;
  panel: Panel;
  setPanel: React.Dispatch<React.SetStateAction<Panel>>;
}) {
  const [sel, setSel] = useState<Selection>(null);
  const [tip, setTip] = useState<{ text: string; x: number; y: number } | null>(null);
  const [demoUsage, setDemoUsage] = useState<UsageReport | undefined>(undefined);
  useEffect(() => {
    if (!replayOpts) return;
    void import("../tests/fixtures/usage/demo.json").then((m) =>
      setDemoUsage(m.default as unknown as UsageReport),
    );
  }, []);
  const [waitingOpen, setWaitingOpen] = useState(true);
  const [autoFocus, setAutoFocusState] = useState(true);
  const vignette = useLive((s) => s.vignette);
  const anyWaiting = useLive((s) => s.rows.some((r) => r.group === "onay"));

  useEffect(() => {
    void getPref("ui_autofocus", "1").then((v) => setAutoFocusState(v !== "0"));
    return onPrefChange(({ key, value }) => {
      if (key === "ui_autofocus") setAutoFocusState(value !== "0");
    });
  }, []);
  const setAutoFocus = (v: boolean) => {
    setAutoFocusState(v);
    setPref("ui_autofocus", v ? "1" : "0");
  };

  // scene selection → detail panel
  useEffect(() => {
    const t = window.setInterval(() => {
      const sc = sceneRef.current;
      if (sc && !sc.onTooltip) sc.onTooltip = (text, x, y) => setTip(text ? { text, x, y } : null);
      if (sc && !sc.onSelect) {
        sc.onSelect = (s) => {
          if (s?.type === "cat") return;
          if (s?.type === "elevator") {
            roomPrefs.archive = !roomPrefs.archive;
            setSel(null);
            const sc2 = sceneRef.current;
            if (sc2) {
              applyRooms(sc2);
              sc2.focusBuilding();
            }
            return;
          }
          if (s?.type === "gazette" || s?.type === "trophies") {
            setSel(null);
            setPanel(s.type);
            return;
          }
          setSel(s);
          if (s) setPanel(null);
        };
        window.clearInterval(t);
      }
    }, 100);
    return () => window.clearInterval(t);
  }, [sceneRef, setPanel]);

  // permission → camera auto-focus + red vignette, unless the user is busy in the scene (§5.7.1)
  const autoRef = useRef(autoFocus);
  useEffect(() => {
    autoRef.current = autoFocus;
  }, [autoFocus]);
  useEffect(() => {
    const h = (e: { kind: string; sessionId: string; agentId?: string }) => {
      if (e.kind !== "permission_wait" || e.agentId) return;
      const sc = sceneRef.current;
      if (!sc && autoRef.current) {
        pendingFocus = e.sessionId;
        return;
      }
      const busy = sc ? Date.now() - sc.lastInteraction < 5000 : true;
      if (autoRef.current && sc && !busy) {
        sc.focusChar(e.sessionId);
        useLive.getState().set({ vignette: true });
      } else {
        setWaitingOpen(true);
        useLive.getState().set({ blink: e.sessionId });
        window.setTimeout(() => useLive.getState().set({ blink: null }), 4000);
      }
    };
    eventHooks.add(h);
    return () => void eventHooks.delete(h);
  }, [sceneRef]);
  useEffect(() => {
    if (!anyWaiting && vignette) useLive.getState().set({ vignette: false });
  }, [anyWaiting, vignette]);

  // tray "Onay bekleyenler"
  useEffect(() => {
    const un = listen("open-waiting", () => setWaitingOpen(true));
    return () => void un.then((u) => u());
  }, []);

  const pick = useCallback(
    (id: string) => {
      sceneRef.current?.focusChar(id);
      setSel({ type: "char", sessionId: id });
      setPanel(null);
    },
    [sceneRef, setPanel],
  );

  return (
    <>
      <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
      {vignette && anyWaiting && <div className="vignette" data-testid="vignette" />}
      <StatusBar onWaiting={() => setWaitingOpen((o) => !o)} />
      {waitingOpen && (
        <WaitingPanel
          onPick={pick}
          autoFocus={autoFocus}
          setAutoFocus={setAutoFocus}
          onClose={() => setWaitingOpen(false)}
        />
      )}
      <div className="toolbar">
        {inTauri && (
          <button
            title={tr("Mini pencere (Ctrl+Alt+O)")}
            onClick={() => void invoke("mini_toggle")}
          >
            ▣ Mini
          </button>
        )}
        <button
          className={panel === "gazette" ? "on" : ""}
          data-testid="gazette-button"
          onClick={() => {
            setSel(null);
            setPanel((p) => (p === "gazette" ? null : "gazette"));
          }}
        >
          {tr("📰 Gazete")}
        </button>
        <button
          className={panel === "trophies" ? "on" : ""}
          data-testid="trophies-button"
          onClick={() => {
            setSel(null);
            setPanel((p) => (p === "trophies" ? null : "trophies"));
          }}
        >
          {tr("🏆 Başarımlar")}
        </button>
        <button
          className={panel === "usage" ? "on" : ""}
          data-testid="usage-button"
          onClick={() => {
            setSel(null);
            setPanel((p) => (p === "usage" ? null : "usage"));
          }}
        >
          {tr("📊 Kullanım")}
        </button>
        <button
          className={panel === "agents" ? "on" : ""}
          data-testid="agents-button"
          onClick={() => {
            setSel(null);
            setPanel((p) => (p === "agents" ? null : "agents"));
          }}
        >
          {tr("🤖 Ajanlar")}
        </button>
        <button
          className={panel === "debug" ? "on" : ""}
          onClick={() => {
            setSel(null);
            setPanel((p) => (p === "debug" ? null : "debug"));
          }}
        >
          Debug
        </button>
        <button
          className={panel === "hooks" ? "on" : ""}
          data-testid="settings-button"
          onClick={() => {
            setSel(null);
            setPanel((p) => (p === "hooks" ? null : "hooks"));
          }}
        >
          {tr("⚙ Ayarlar")}
        </button>
      </div>
      {sel && !panel && <DetailPanel sel={sel} onClose={() => setSel(null)} />}
      {panel === "debug" && <DebugPanel />}
      {panel === "usage" && <UsagePanel onClose={() => setPanel(null)} demo={demoUsage} />}
      {panel === "agents" && <AgentsPanel onClose={() => setPanel(null)} demo={!!replayOpts} />}
      {panel === "gazette" && <GazettePanel onClose={() => setPanel(null)} demo={!!replayOpts} />}
      {panel === "trophies" && (
        <AchievementsPanel onClose={() => setPanel(null)} demo={!!replayOpts} />
      )}
      <AchievementToasts />
      {tip && (
        <div
          className="scene-tip"
          data-testid="scene-tip"
          style={{ left: tip.x + 14, top: tip.y + 10 }}
        >
          {tip.text}
        </div>
      )}
      {panel === "hooks" && <SettingsPanel onClose={() => setPanel(null)} />}
    </>
  );
}

let scenePromise: Promise<OfficeScene> | null = null;

function getScene(host: HTMLElement): Promise<OfficeScene> {
  scenePromise ??= Promise.all([createPixiApp(host), loadSprites()]).then(([app]) => {
    const scene = new OfficeScene(app);
    if (replayOpts) scene.setHourOverride(replayOpts.hour ?? 12);
    if (isMini) scene.frameMs = 66; // ≤ 15 fps in the mini window
    watchVisibility(scene);
    applyRooms(scene);
    scene.attachSim(sim, clock, frozen);
    window.__office = { scene, ready: true, sim };
    return scene;
  });
  return scenePromise;
}

/** Rooms on the current floor (office or Archive floor), with the user's names and colours. */
function currentSceneRooms() {
  const all = Object.values(useOffice.getState().rooms).filter((r) => shownRoom(r.id));
  const now = Date.now();
  const list = roomPrefs.archive
    ? archivedRooms(all, now, roomPrefs.days)
    : visibleRooms(all, now, roomPrefs.days);
  return list.map((r) => ({
    id: r.id,
    name: roomPrefs.overrides[r.id]?.name || r.name,
    color: roomPrefs.overrides[r.id]?.color,
    lastActivity: r.lastActivity,
    activeSessions: r.sessions.length,
  }));
}

function applyRooms(scene: OfficeScene) {
  const all = Object.values(useOffice.getState().rooms).filter((r) => shownRoom(r.id));
  scene.archivedCount = archivedRooms(all, Date.now(), roomPrefs.days).length;
  scene.setRooms(currentSceneRooms(), roomPrefs.archive);
}

// The Pixi app, the scene and the simulation are module-level singletons: hot-swapping this
// module would leave two of each. Reload the page instead.
if (import.meta.hot) import.meta.hot.accept(() => window.location.reload());

/** No drawing while the window is in the tray or minimised (§12: idle CPU < 1 %). Tauri tells the
 *  main window when it is hidden to the tray; minimising shows up as `document.hidden`. */
function watchVisibility(scene: OfficeScene) {
  let shown = true;
  const apply = () => scene.setPaused(!shown || document.hidden);
  document.addEventListener("visibilitychange", apply);
  if (inTauri && !isMini) {
    void import("@tauri-apps/api/window").then(async ({ getCurrentWindow }) => {
      shown = await getCurrentWindow()
        .isVisible()
        .catch(() => true);
      apply();
    });
    void listen<boolean>("main-visibility", (v) => {
      shown = v;
      apply();
    });
  }
  apply();
}
