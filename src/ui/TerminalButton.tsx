import { useState } from "react";
import { inTauri, invoke } from "../bridge";
import { resumeCommand } from "../resume";

type Outcome = "shown" | "closed" | "no_window";

/** Go to the session's terminal window; for a closed session, the command that resumes it. */
export function TerminalButton({ id, cwd }: { id: string; cwd: string }) {
  // keyed by session: the panel stays mounted when another character is picked
  const [res, setRes] = useState<{ id: string; out: Outcome | "error" } | null>(null);
  const [copied, setCopied] = useState<string | null>(null);
  const out = res?.id === id ? res.out : null;
  const cmd = resumeCommand(id, cwd);
  const go = () =>
    invoke<Outcome>("session_terminal", { sessionId: id }).then(
      (o) => setRes({ id, out: o }),
      () => setRes({ id, out: "error" }),
    );
  return (
    <div className="term">
      <button
        data-testid="go-terminal"
        disabled={!inTauri}
        title={inTauri ? undefined : "Yalnızca masaüstü uygulamasında"}
        onClick={() => void go()}
      >
        ⌨ Terminale git
      </button>
      {out === "no_window" && (
        <p className="muted">Oturum çalışıyor ama penceresi bulunamadı ya da öne getirilemedi.</p>
      )}
      {out === "error" && <p className="warn">Terminal aranırken hata oluştu.</p>}
      {out === "closed" && (
        <>
          <p className="muted">Oturum kapalı. Devam etmek için bir terminale yapıştır:</p>
          <p className="mono">{cmd}</p>
          <button
            onClick={() =>
              void navigator.clipboard.writeText(cmd).then(
                () => setCopied(id),
                () => {},
              )
            }
          >
            {copied === id ? "Kopyalandı" : "Kopyala"}
          </button>
        </>
      )}
    </div>
  );
}
