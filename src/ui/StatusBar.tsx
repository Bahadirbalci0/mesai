import { tr } from "../i18n";
import { useEffect, useState } from "react";
import { clock } from "../format";
import { useLive } from "../store/live";

/** Top-left status bar (§10): active sessions, "✋ N onay bekliyor", clock. */
export function StatusBar({ onWaiting }: { onWaiting: () => void }) {
  const rows = useLive((s) => s.rows);
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const iv = window.setInterval(() => setNow(Date.now()), 15_000);
    return () => window.clearInterval(iv);
  }, []);
  const waiting = rows.filter((r) => r.group === "onay").length;
  const stuck = rows.filter((r) => r.group === "takili").length;
  return (
    <div className="statusbar" data-testid="statusbar">
      <span>{tr("👥 {n} aktif oturum", { n: rows.length })}</span>
      {waiting > 0 && (
        <button className="alert" onClick={onWaiting} data-testid="waiting-count">
          {tr("✋ {n} onay bekliyor", { n: waiting })}
        </button>
      )}
      {stuck > 0 && (
        <button className="warn-btn" onClick={onWaiting}>
          {tr("⚠️ {n} takılı", { n: stuck })}
        </button>
      )}
      <span className="muted">{clock(now).slice(0, 5)}</span>
    </div>
  );
}
