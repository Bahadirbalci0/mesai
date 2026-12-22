import { tr } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { clock, formatTokens, timeAgo } from "../format";
import type { Selection } from "../game/scene";
import { useLive } from "../store/live";
import { type PhaseStatus, useBoards } from "../boards";
import type { AgentEvent, ProjectRow, SessionRow, TokenRow } from "../types";
import { Portrait } from "./Portrait";
import { SavingsHints } from "./SavingsHints";
import { Delegate } from "./Delegate";
import { TerminalButton } from "./TerminalButton";
import { getPref } from "../prefs";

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
        {sel.type === "char"
          ? tr("Karakter")
          : sel.type === "room"
            ? tr("Oda")
            : sel.type === "board"
              ? tr("Proje panosu")
              : tr("Rapor")}{" "}
        <button onClick={onClose} title={tr("Kapat")}>
          ✕
        </button>
      </h2>
      {sel.type === "char" && <CharDetail id={sel.sessionId} />}
      {sel.type === "room" && <RoomView id={sel.projectId} />}
      {sel.type === "board" && <BoardView id={sel.projectId} />}
      {sel.type === "paper" && (
        <>
          <p>{tr("{agent} alt ajanının bıraktığı rapor", { agent: sel.agentType })}</p>
          <p data-testid="paper-text">
            {sel.text || tr("Özet yok (alt ajan son mesaj göndermedi).")}
          </p>
        </>
      )}
    </div>
  );
}

function CharDetail({ id }: { id: string }) {
  const row = useLive((s) => s.rows.find((r) => r.sessionId === id));
  const now = useLive((s) => s.now);
  const [d, setD] = useState<SessionDetail | null>(null);
  const [hidePrompts, setHidePrompts] = useState(false);
  useEffect(() => {
    void getPref("privacy_hide_prompts", "0").then((v) => setHidePrompts(v === "1"));
  }, []);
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
          {d?.session && (
            <div className="muted">
              {tr("Başlangıç: {time}", { time: clock(d.session.startedAt) })}
            </div>
          )}
        </div>
      </div>
      <TerminalButton id={id} cwd={d?.session?.cwd ?? ""} />
      <h3>{tr("Şu anki iş")}</h3>
      <p>{row ? `${row.job || "—"} · ${timeAgo(row.since, now)}` : tr("Oturum ofiste değil")}</p>
      {tok && (
        <>
          <h3>{tr("Token (bu oturum)")}</h3>
          <p>
            {tr("girdi {a} · çıktı {b} · cache yazma {c} · cache okuma {d}", {
              a: formatTokens(tok[0]),
              b: formatTokens(tok[1]),
              c: formatTokens(tok[2]),
              d: formatTokens(tok[3]),
            })}{" "}
            · {tr("{n} mesaj", { n: tok[4] })}
          </p>
        </>
      )}
      <Delegate id={id} />
      <SavingsHints id={id} />
      <Team id={id} history={d?.subagents ?? []} />
      <h3>{tr("Son olaylar")}</h3>
      {!inTauri && <p className="muted">{tr("Olay geçmişi yalnızca masaüstü uygulamasında.")}</p>}
      <table>
        <tbody>
          {d?.events.map((e) => (
            <tr key={e.id}>
              <td className="mono">{clock(e.ts)}</td>
              <td>
                {tr(KIND[e.kind] ?? e.kind)}
                {e.agentType ? ` (${e.agentType})` : ""}
              </td>
              <td>
                {e.tool
                  ? `${e.tool.category}: ${e.tool.summary || e.tool.name}`
                  : e.kind === "prompt" && hidePrompts
                    ? tr("••• gizli")
                    : (e.text ?? "")}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}

const PHASE_ICON: Record<PhaseStatus, string> = { done: "✅", active: "🔄", waiting: "⏳" };
const PHASE_TEXT: Record<PhaseStatus, string> = {
  done: "bitti",
  active: "sürüyor",
  waiting: "bekliyor",
};

/** Phase list, open issues and git state of a room (§5.7.4–5.7.5). */
function BoardView({ id }: { id: string }) {
  const b = useBoards((s) => s.boards[id]);
  const name = id.split("/").filter(Boolean).pop() ?? id;
  const p = b?.progress;
  const g = b?.git;
  return (
    <div data-testid="board-view">
      <p>
        <b>{name}</b>
        {p && <span className="mono muted"> · {p.file}</span>}
      </p>
      {p ? (
        <>
          <h3>{tr("Fazlar: {a}/{b} bitti", { a: p.done, b: p.total })}</h3>
          <table data-testid="phase-list">
            <tbody>
              {p.phases.map((f) => (
                <tr key={f.name} data-status={f.status}>
                  <td>{PHASE_ICON[f.status]}</td>
                  <td>
                    <b>{tr("Faz {n}", { n: f.name })}</b>
                  </td>
                  <td className="muted">{tr(PHASE_TEXT[f.status])}</td>
                  <td className="note">{f.note}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>{tr("Açık sorunlar ({n})", { n: p.issues.length })}</h3>
          {p.issues.length ? (
            <ul className="issues" data-testid="issues">
              {p.issues.map((x, i) => (
                <li key={i}>{x}</li>
              ))}
            </ul>
          ) : (
            <p className="muted">{tr("Açık sorun yok.")}</p>
          )}
        </>
      ) : (
        <p className="muted">{tr("Bu projede ilerleme dosyası yok.")}</p>
      )}
      {g && (
        <>
          <h3>Git</h3>
          <table data-testid="git-info">
            <tbody>
              <tr>
                <td>{tr("Dal")}</td>
                <td className="mono">{g.branch}</td>
              </tr>
              <tr>
                <td>{tr("Commit'lenmemiş")}</td>
                <td>{tr("{n} dosya", { n: g.dirty })}</td>
              </tr>
              <tr>
                <td>Upstream</td>
                <td>
                  {g.upstream
                    ? tr("↑{a} ileri · ↓{b} geri", { a: g.ahead, b: g.behind })
                    : tr("yok")}
                </td>
              </tr>
              {g.head && (
                <tr>
                  <td>{tr("Son commit")}</td>
                  <td>
                    {g.subject} <span className="muted">· {timeAgo(g.ts)}</span>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </>
      )}
    </div>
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
      <h3>{tr("Aktif oturumlar ({n})", { n: rows.length })}</h3>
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
          <h3>
            {tr("Bugünkü token: {n}", {
              n: formatTokens(t.input + t.output + t.cacheCreate + t.cacheRead),
            })}
          </h3>
          <p className="muted">
            {tr("girdi {a} · çıktı {b} · cache yazma {c} · cache okuma {d}", {
              a: formatTokens(t.input),
              b: formatTokens(t.output),
              c: formatTokens(t.cacheCreate),
              d: formatTokens(t.cacheRead),
            })}
          </p>
        </>
      )}
      {!!d?.topTools.length && (
        <>
          <h3>{tr("En çok kullanılan araçlar (7 gün)")}</h3>
          <p>{d.topTools.map(([n, c]) => `${n} ${c}`).join(" · ")}</p>
        </>
      )}
      {d && (
        <>
          <h3>{tr("Son 7 gün")}</h3>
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

/** "Ekip" (§5.7.12): active and today's subagents, duration and result. */
function Team({
  id,
  history,
}: {
  id: string;
  history: { agentId: string; agentType: string; lastTs: number }[];
}) {
  const runs = useLive((s) => s.teams[id]);
  const now = useLive((s) => s.now);
  const day = new Date(now);
  day.setHours(0, 0, 0, 0);
  const seen = new Set((runs ?? []).map((r) => r.agentId));
  const older = history.filter((h) => !seen.has(h.agentId) && h.lastTs >= day.getTime());
  if (!runs?.length && !older.length) return null;
  const dur = (ms: number) =>
    ms < 60_000 ? `${Math.round(ms / 1000)} ${tr("sn")}` : `${Math.round(ms / 60_000)} ${tr("dk")}`;
  return (
    <>
      <h3>{tr("Ekip")}</h3>
      <table data-testid="team">
        <tbody>
          {[...(runs ?? [])]
            .sort((a, b) => Number(a.end !== null) - Number(b.end !== null) || b.start - a.start)
            .map((r) => (
              <tr key={r.id + r.start}>
                <td>
                  <Portrait sessionId={r.id} />
                </td>
                <td>
                  {r.agentType}
                  {r.parentId !== id && (
                    <span className="muted"> {tr("(alt ajanın alt ajanı)")}</span>
                  )}
                </td>
                <td>{dur((r.end ?? now) - r.start)}</td>
                <td>{r.end === null ? tr("⚙️ çalışıyor") : tr("✅ bitti")}</td>
              </tr>
            ))}
          {older.map((h) => (
            <tr key={h.agentId}>
              <td />
              <td>{h.agentType || h.agentId.slice(0, 8)}</td>
              <td className="muted">{clock(h.lastTs)}</td>
              <td className="muted">{tr("bugün")}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </>
  );
}
