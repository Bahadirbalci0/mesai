import { tr } from "../i18n";
import { useEffect, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { delegatePrompt } from "../delegate";

/** "Bu ajana iş ver": the prompt that makes another session hand this one a task. Claude Code
 *  delivers the message itself, under the permission rules of the receiving session. */
export function Delegate({ id }: { id: string }) {
  const [found, setFound] = useState<{ id: string; name: string | null } | null>(null);
  const [task, setTask] = useState("");
  const [copied, setCopied] = useState(false);
  useEffect(() => {
    if (!inTauri) return;
    let gone = false;
    const load = () =>
      invoke<string | null>("session_name", { sessionId: id }).then(
        (name) => !gone && setFound({ id, name }),
        () => {},
      );
    void load();
    const iv = window.setInterval(load, 10_000);
    return () => {
      gone = true;
      window.clearInterval(iv);
    };
  }, [id]);
  const name = found?.id === id ? found.name : null;
  if (!name) return null;
  return (
    <div className="give" data-testid="delegate">
      <h3>{tr("Bu ajana iş ver")}</h3>
      <p className="muted">
        {tr("Oturum adı:")} <b>{name}</b>.{" "}
        {tr("İşi yaz, kopyala ve işi verecek diğer Claude Code oturumuna yapıştır.")}
      </p>
      <textarea
        rows={3}
        value={task}
        placeholder={tr("Örn. testleri çalıştır, hataları listele")}
        onChange={(e) => {
          setTask(e.target.value);
          setCopied(false);
        }}
      />
      <button
        disabled={!task.trim()}
        onClick={() =>
          void navigator.clipboard.writeText(delegatePrompt(name, task)).then(
            () => setCopied(true),
            () => {},
          )
        }
      >
        {copied ? tr("Kopyalandı") : tr("Kopyala")}
      </button>
    </div>
  );
}
