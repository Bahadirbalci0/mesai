import { useEffect, useMemo, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { clock, formatTokens, timeAgo } from "../format";
import type { Selection } from "../game/scene";
import { useLive } from "../store/live";
import type { AgentEvent, ProjectRow, SessionRow, TokenRow } from "../types";
import { Portrait } from "./Portrait";

type SessionDetail = {
  session: SessionRow | null;
  events: AgentEvent[];
  tokens: [number, number, number, number, number];
  subagents: { agentId: string; agentType: string; lastTs: number }[];
};
type RoomDetail = {
  project: ProjectRow | null;
  today: TokenRow | null;
  topTools: [string, number][];
  week: [string, number][];
};

const KIND: Record<string, string> = {
  prompt: "💭 istek",
  tool_start: "▶",
  tool_ok: "✓",
  tool_fail: "✗ hata",
  permission_wait: "✋ onay",
  session_start: "🚪 giriş",
  session_end: "🚪 çıkış",
  subagent_start: "🧑‍💻 alt ajan",
  subagent_stop: "📄 alt ajan bitti",
  compact_start: "🗜 sıkıştırma",
  compact_end: "🗜 bitti",
  idle: "☕ tur bitti",
  api_error: "⚡ API hatası",
  notification: "🔔",
};

/** Right panel (§5.6): a character's session, or a room. */
export function DetailPanel({
  sel,
  onClose,
}: {
  sel: NonNullable<Selection>;
  onClose: () => void;
}) {
  return (
    <div className="debug detail" data-testid="detail-panel">
      <h2>
        {sel.type === "char" ? "Karakter" : "Oda"}{" "}
        <button onClick={onClose} title="Kapat">
          ✕
        </button>
      </h2>
      {sel.type === "char" ? <CharDetail id={sel.sessionId} /> : <RoomView id={sel.projectId} />}
    </div>
  );
}

function CharDetail({ id }: { id: string }) {
  const row = useLive((s) => s.rows.find((r) => r.sessionId === id));
  const now = useLive((s) => s.now);
  const [d, setD] = useState<SessionDetail | null>(null);
  useEffect(() => {
    if (!inTauri) return;
    const load = () =>
      invoke<SessionDetail>("session_detail", { sessionId: id }).then(setD, () => {});
    load();
    const iv = window.setInterval(load, 5_000);
    return () => window.clearInterval(iv);
  }, [id]);
  const tok = d?.tokens;
  return (
    <>
      <div className="who">
        <Portrait sessionId={id} scale={4} />
        <div>
          <b>{row?.room ?? d?.session?.projectName ?? "?"}</b>
          <div className="mono muted">{id}</div>
          {d?.session && <div className="muted">Başlangıç: {clock(d.session.startedAt)}</div>}
        </div>
      </div>
      <h3>Şu anki iş</h3>
      <p>{row ? `${row.job || "—"} · ${timeAgo(row.since, now)}` : "Oturum ofiste değil"}</p>
      {tok && (
        <>
          <h3>Token (bu oturum)</h3>
          <p>
            girdi {formatTokens(tok[0])} · çıktı {formatTokens(tok[1])} · cache yazma{" "}
            {formatTokens(tok[2])} · cache okuma {formatTokens(tok[3])} · {tok[4]} mesaj
          </p>
        </>
      )}
      {!!d?.subagents.length && (
        <>
          <h3>Alt ajanlar</h3>
          <p>{d.subagents.map((s) => s.agentType || s.agentId.slice(0, 8)).join(", ")}</p>
        </>
      )}
      <h3>Son olaylar</h3>
      {!inTauri && <p className="muted">Olay geçmişi yalnızca masaüstü uygulamasında.</p>}
      <table>
        <tbody>
          {d?.events.map((e) => (
            <tr key={e.id}>
              <td className="mono">{clock(e.ts)}</td>
              <td>
                {KIND[e.kind] ?? e.kind}
                {e.agentType ? ` (${e.agentType})` : ""}
              </td>
              <td>
                {e.tool ? `${e.tool.category}: ${e.tool.summary || e.tool.name}` : (e.text ?? "")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

function RoomView({ id }: { id: string }) {
  const all = useLive((s) => s.rows);
  const rows = useMemo(() => all.filter((r) => r.projectId === id), [all, id]);
  const [d, setD] = useState<RoomDetail | null>(null);
  useEffect(() => {
    if (!inTauri) return;
    const load = () => invoke<RoomDetail>("room_detail", { projectId: id }).then(setD, () => {});
    load();
    const iv = window.setInterval(load, 10_000);
    return () => window.clearInterval(iv);
  }, [id]);
  const t = d?.today;
  const max = Math.max(1, ...(d?.week.map((w) => w[1]) ?? [1]));
  return (
    <>
      <p>
        <b>{d?.project?.name ?? rows[0]?.room ?? id}</b>
        {d?.project && <span className="mono muted"> · {d.project.root}</span>}
      </p>
      <h3>Aktif oturumlar ({rows.length})</h3>
      <table>
        <tbody>
          {rows.map((r) => (
            <tr key={r.sessionId}>
              <td>
                <Portrait sessionId={r.sessionId} />
              </td>
              <td className="mono">{r.sessionId.slice(0, 8)}</td>
              <td>{r.job || "—"}</td>
            </tr>
          ))}
        </tbody>
      </table>
      {t && (
        <>
          <h3>Bugünkü token: {formatTokens(t.input + t.output + t.cacheCreate + t.cacheRead)}</h3>
          <p className="muted">
            girdi {formatTokens(t.input)} · çıktı {formatTokens(t.output)} · cache yazma{" "}
            {formatTokens(t.cacheCreate)} · cache okuma {formatTokens(t.cacheRead)}
          </p>
        </>
      )}
      {!!d?.topTools.length && (
        <>
          <h3>En çok kullanılan araçlar (7 gün)</h3>
          <p>{d.topTools.map(([n, c]) => `${n} ${c}`).join(" · ")}</p>
        </>
      )}
      {d && (
        <>
          <h3>Son 7 gün</h3>
          <div className="week">
            {d.week.map(([day, v]) => (
              <div key={day} title={`${day}: ${formatTokens(v)}`}>
                <i style={{ height: `${Math.round((v / max) * 48)}px` }} />
                <span>{day.slice(8)}</span>
              </div>
            ))}
          </div>
        </>
      )}
    </>
  );
}
