import { GROUPS, useLive } from "../store/live";
import { formatTokens, timeAgo } from "../format";
import { contextWarning, useWarnLimits } from "../contextAdvice";
import { Portrait } from "./Portrait";

/** "Seni bekleyenler" (§5.7.1): sessions grouped by what they need from you. */
export function WaitingPanel({
  onPick,
  autoFocus,
  setAutoFocus,
  onClose,
}: {
  onPick: (sessionId: string) => void;
  autoFocus: boolean;
  setAutoFocus: (v: boolean) => void;
  onClose: () => void;
}) {
  const { rows, now, blink, contexts } = useLive();
  const limits = useWarnLimits();
  return (
    <div className="waiting" data-testid="waiting-panel">
      <div className="waiting-head">
        <b>Seni bekleyenler</b>
        <button onClick={onClose} title="Paneli daralt">
          ◀
        </button>
      </div>
      {GROUPS.map((g) => {
        const list = rows.filter((r) => r.group === g.id);
        if (!list.length) return null;
        return (
          <section key={g.id} data-group={g.id}>
            <h4>
              {g.label} <span className="muted">{list.length}</span>
            </h4>
            {list.map((r) => (
              <button
                key={r.sessionId}
                className={`wrow ${blink === r.sessionId ? "blink" : ""}`}
                onClick={() => onPick(r.sessionId)}
                title={r.sessionId}
              >
                <Portrait sessionId={r.sessionId} />
                <span className="wroom">{r.room}</span>
                <span className="wjob">{r.job || "—"}</span>
                <span className="muted">{timeAgo(r.since, now)}</span>
                {contextWarning(contexts[r.sessionId], limits) && (
                  <span className="wctx" data-testid="ctx-warning">
                    🗑 Bağlam {formatTokens(contexts[r.sessionId].used)}: /compact veya /clear
                  </span>
                )}
              </button>
            ))}
          </section>
        );
      })}
      {!rows.length && <p className="muted">Şu an çalışan oturum yok.</p>}
      <label className="wopt">
        <input
          type="checkbox"
          checked={autoFocus}
          onChange={(e) => setAutoFocus(e.target.checked)}
        />
        Onay isteyen odaya kamerayı otomatik kaydır
      </label>
    </div>
  );
}
