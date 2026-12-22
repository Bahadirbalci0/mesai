import { tr } from "../i18n";
import { useCallback, useEffect, useRef, useState } from "react";
import { inTauri, invoke, listen, onAgentEvents } from "../bridge";
import { clock, formatTokens, timeAgo } from "../format";
import { useCharTrace } from "../store/chars";
import type { DebugSnapshot } from "../types";

const KIND_LABEL: Record<string, string> = {
  prompt: "💭 istek",
  tool_start: "▶ araç",
  tool_ok: "✓ tamam",
  tool_fail: "✗ hata",
  permission_wait: "✋ onay bekliyor",
  notification: "🔔 bildirim",
  session_start: "🚪 giriş",
  session_end: "🚪 çıkış",
  subagent_start: "🧑‍💻 subagent giriş",
  subagent_stop: "📄 subagent bitti",
  compact_start: "🗜 sıkıştırma",
  compact_end: "🗜 sıkıştırıldı",
  idle: "☕ boşta",
  api_error: "⚡ API hatası",
  interrupt: "⏹ kesildi",
  task_created: "📝 görev",
  task_done: "✅ görev bitti",
};

export function DebugPanel() {
  const [snap, setSnap] = useState<DebugSnapshot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [lastUpdate, setLastUpdate] = useState<number>(0);
  const timer = useRef<number | null>(null);
  const trace = useCharTrace((s) => s.trace);

  const refresh = useCallback(() => {
    invoke<DebugSnapshot>("get_debug_snapshot")
      .then((s) => {
        setSnap(s);
        setLastUpdate(Date.now());
        setError(null);
      })
      .catch((e) => setError(String(e)));
  }, []);

  useEffect(() => {
    if (!inTauri) return;
    refresh();
    const throttled = () => {
      if (timer.current !== null) return;
      timer.current = window.setTimeout(() => {
        timer.current = null;
        refresh();
      }, 200);
    };
    const unsubs = [onAgentEvents(throttled), listen("data-ready", throttled)];
    const iv = window.setInterval(refresh, 10_000);
    return () => {
      window.clearInterval(iv);
      unsubs.forEach((p) => void p.then((u) => u()));
    };
  }, [refresh]);

  if (!inTauri)
    return (
      <div className="debug">{tr("Debug ekranı yalnızca masaüstü uygulamasında çalışır.")}</div>
    );
  if (error) return <div className="debug">{tr("Hata: {e}", { e: error })}</div>;
  if (!snap) return <div className="debug">{tr("Yükleniyor…")}</div>;

  const totalToday = snap.todayTokens.reduce(
    (a, r) => a + r.input + r.output + r.cacheCreate + r.cacheRead,
    0,
  );

  return (
    <div className="debug" data-testid="debug-panel">
      <h2>Debug — {snap.backfillDone ? tr("hazır") : tr("geçmiş okunuyor…")}</h2>
      <p className="muted">{tr("Son güncelleme: {time}", { time: clock(lastUpdate) })}</p>

      <h3>{tr("Karakter hareketleri")}</h3>
      <table data-testid="char-trace">
        <tbody>
          {trace
            .slice(-12)
            .reverse()
            .map((e, i) => (
              <tr key={`${e.ts}-${i}`}>
                <td>{clock(e.ts)}</td>
                <td>{snap.projects.find((p) => p.id === e.projectId)?.name ?? e.projectId}</td>
                <td className="mono">{e.sessionId.slice(0, 8)}</td>
                <td>{e.text}</td>
              </tr>
            ))}
        </tbody>
      </table>

      <h3>{tr("Projeler ({n})", { n: snap.projects.length })}</h3>
      <table>
        <tbody>
          {snap.projects.map((p) => (
            <tr key={p.id} title={p.root}>
              <td>{p.name}</td>
              <td>{tr("{n} oturum", { n: p.sessionCount })}</td>
              <td>{p.lastActivity ? tr("{ago} önce", { ago: timeAgo(p.lastActivity) }) : "-"}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>{tr("Aktif oturumlar ({n})", { n: snap.activeSessions.length })}</h3>
      <table>
        <tbody>
          {snap.activeSessions.map((s) => (
            <tr key={s.id}>
              <td>{s.projectName}</td>
              <td className="mono">{s.id.slice(0, 8)}</td>
              <td>{tr(KIND_LABEL[s.lastKind ?? ""] ?? s.lastKind ?? "")}</td>
              <td>{tr("{ago} önce", { ago: timeAgo(s.lastEventAt) })}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>{tr("Bugünkü token ({day}): {n}", { day: snap.today, n: formatTokens(totalToday) })}</h3>
      <table>
        <thead>
          <tr>
            <th>{tr("Proje")}</th>
            <th>{tr("Girdi")}</th>
            <th>{tr("Çıktı")}</th>
            <th>{tr("Cache yazma")}</th>
            <th>{tr("Cache okuma")}</th>
          </tr>
        </thead>
        <tbody>
          {snap.todayTokens.map((t) => (
            <tr key={t.projectId}>
              <td>{t.projectName}</td>
              <td>{formatTokens(t.input)}</td>
              <td>{formatTokens(t.output)}</td>
              <td>{formatTokens(t.cacheCreate)}</td>
              <td>{formatTokens(t.cacheRead)}</td>
            </tr>
          ))}
        </tbody>
      </table>

      <h3>{tr("Son 50 olay")}</h3>
      <table className="events">
        <tbody>
          {snap.recentEvents.map((e) => (
            <tr key={e.id}>
              <td className="mono">{clock(e.ts)}</td>
              <td>{e.source === "hook" ? "🪝" : "📄"}</td>
              <td>{snap.projects.find((p) => p.id === e.projectId)?.name ?? "?"}</td>
              <td>{e.agentType ? `↳ ${e.agentType}` : e.sessionId.slice(0, 8)}</td>
              <td>{tr(KIND_LABEL[e.kind] ?? e.kind)}</td>
              <td>{e.tool ? `${e.tool.category}: ${e.tool.summary}` : (e.text ?? "")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
