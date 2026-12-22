import { tr } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { inTauri, invoke } from "../bridge";
import type { OfficeScene } from "../game/scene";
import { getPref, onPrefChange, setPref } from "../prefs";
import { useLive } from "../store/live";
import { useOffice } from "../store/office";

type Mode = "auto" | "room" | "board";

/** Mini always-on-top window (§5.7.2): auto (waiting room or latest), fixed room, or board. */
export function MiniChrome({
  hostRef,
  sceneRef,
}: {
  hostRef: React.RefObject<HTMLDivElement | null>;
  sceneRef: React.RefObject<OfficeScene | null>;
  eventHooks?: unknown;
}) {
  const rows = useLive((s) => s.rows);
  const rooms = useOffice((s) => s.rooms);
  const [mode, setModeState] = useState<Mode>("auto");
  const [fixed, setFixed] = useState("");
  const [opacity, setOpacityState] = useState(100);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);

  useEffect(() => {
    document.documentElement.style.background = "transparent";
    document.body.style.background = "transparent";
    void getPref("ui_mini_mode", "auto").then((m) => setModeState(m as Mode));
    void getPref("ui_mini_room", "").then(setFixed);
    void getPref("ui_mini_opacity", "100").then((v) => setOpacityState(Number(v) || 100));
    // changed from the main window's settings
    return onPrefChange(({ key, value }) => {
      if (key === "ui_mini_mode") setModeState(value as Mode);
      if (key === "ui_mini_room") setFixed(value);
      if (key === "ui_mini_opacity") setOpacityState(Number(value) || 100);
    });
  }, []);

  const setMode = (m: Mode, room?: string) => {
    setModeState(m);
    setPref("ui_mini_mode", m);
    if (room !== undefined) {
      setFixed(room);
      setPref("ui_mini_room", room);
    }
    setMenu(null);
  };
  const setOpacity = (v: number) => {
    setOpacityState(v);
    setPref("ui_mini_opacity", String(v));
  };

  const waiting = rows.filter((r) => r.group === "onay");
  const latest = useMemo(
    () => Object.values(rooms).sort((a, b) => b.lastActivity - a.lastActivity)[0]?.id ?? "",
    [rooms],
  );
  const target =
    mode === "board" ? "" : mode === "room" ? fixed : (waiting[0]?.projectId ?? latest);
  const label =
    mode === "board"
      ? tr("Pano")
      : (rooms[target]?.name ?? (target || "—")) + (mode === "room" ? " 📌" : "");

  // keep the camera on the target (re-run when the target or the window size changes)
  useEffect(() => {
    const focus = () => {
      const sc = sceneRef.current;
      if (!sc) return false;
      if (!target) sc.focusBuilding();
      else sc.focusProject(target, 4);
      return true;
    };
    const t = window.setInterval(() => focus() && window.clearInterval(t), 100);
    const onResize = () => window.setTimeout(focus, 50);
    window.addEventListener("resize", onResize);
    return () => {
      window.clearInterval(t);
      window.removeEventListener("resize", onResize);
    };
  }, [target, sceneRef, rooms]);

  return (
    <div
      className="mini-root"
      style={{ opacity: opacity / 100 }}
      onDoubleClick={() => inTauri && void invoke("main_show")}
      onContextMenu={(e) => {
        e.preventDefault();
        setMenu({ x: Math.min(e.clientX, window.innerWidth - 170), y: Math.min(e.clientY, 20) });
      }}
      onClick={() => menu && setMenu(null)}
      data-testid="mini-root"
    >
      <div ref={hostRef} style={{ position: "absolute", inset: 0 }} />
      <div className="mini-bar" data-tauri-drag-region>
        <span data-tauri-drag-region>{label}</span>
        {waiting.length > 0 && <span className="warn">✋ {waiting.length}</span>}
      </div>
      {mode === "board" && (
        <div className="mini-summary">
          {tr("✋ {a} onay · ⚠️ {b} takılı · ⚙️ {c} çalışıyor", {
            a: waiting.length,
            b: rows.filter((r) => r.group === "takili").length,
            c: rows.filter((r) => r.group === "calisiyor").length,
          })}
        </div>
      )}
      {menu && (
        <div
          className="mini-menu"
          style={{ left: menu.x, top: menu.y }}
          onClick={(e) => e.stopPropagation()}
        >
          <button className={mode === "auto" ? "on" : ""} onClick={() => setMode("auto")}>
            {tr("Otomatik (onay bekleyen / son oda)")}
          </button>
          <button className={mode === "board" ? "on" : ""} onClick={() => setMode("board")}>
            {tr("Pano")}
          </button>
          {Object.values(rooms)
            .sort((a, b) => b.lastActivity - a.lastActivity)
            .slice(0, 8)
            .map((r) => (
              <button
                key={r.id}
                className={mode === "room" && fixed === r.id ? "on" : ""}
                onClick={() => setMode("room", r.id)}
              >
                📌 {r.name}
              </button>
            ))}
          <label style={{ display: "block", padding: "4px 6px" }}>
            {tr("Saydamlık %{n}", { n: opacity })}
            <input
              type="range"
              min={40}
              max={100}
              step={5}
              value={opacity}
              onChange={(e) => setOpacity(Number(e.target.value))}
              style={{ width: "100%" }}
            />
          </label>
          {inTauri && (
            <button onClick={() => void invoke("main_show")}>{tr("Ana pencereyi aç")}</button>
          )}
          {inTauri && (
            <button onClick={() => void invoke("mini_toggle")}>{tr("Mini pencereyi kapat")}</button>
          )}
        </div>
      )}
    </div>
  );
}
