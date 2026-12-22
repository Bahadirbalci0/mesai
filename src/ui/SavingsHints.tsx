import { useEffect, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { contextWarning, useWarnLimits } from "../contextAdvice";
import { formatTokens } from "../format";
import { useLive } from "../store/live";

type Item = { label: string; count: number; tokens: number };
type WasteReport = {
  staleReads: number;
  staleTokens: number;
  staleFiles: Item[];
  bigOutputs: Item[];
};

/** Context fill of a session and what takes up room in it for nothing. */
export function SavingsHints({ id }: { id: string }) {
  const ctx = useLive((s) => s.contexts[id]);
  const limits = useWarnLimits();
  const [w, setW] = useState<WasteReport | null>(null);
  useEffect(() => {
    if (!inTauri) return;
    let gone = false;
    const load = () =>
      invoke<WasteReport | null>("session_waste", { sessionId: id }).then(
        (r) => !gone && setW(r),
        () => {},
      );
    void load();
    const iv = window.setInterval(load, 15_000);
    return () => {
      gone = true;
      window.clearInterval(iv);
    };
  }, [id]);
  const high = contextWarning(ctx, limits);
  if (!ctx && !w?.staleReads && !w?.bigOutputs.length) return null;
  const pct = ctx ? Math.round((ctx.used / Math.max(1, ctx.window)) * 100) : 0;
  return (
    <div data-testid="savings">
      <h3>Token tasarrufu</h3>
      {ctx && (
        <>
          <p>
            Bağlam: yaklaşık %{pct} ({formatTokens(ctx.used)} / {formatTokens(ctx.window)})
          </p>
          <div className={`ctxbar ${high ? "high" : ""}`}>
            <i style={{ width: `${Math.min(100, pct)}%` }} />
          </div>
        </>
      )}
      {high && (
        <p className="warn" data-testid="ctx-advice">
          Bağlam büyüdü; her istekte yeniden gönderiliyor. Aynı işe devam edeceksen{" "}
          <code>/compact</code>, yeni bir işe geçeceksen <code>/clear</code> yaz.
        </p>
      )}
      {!!w?.staleReads && (
        <>
          <p>
            Eskimiş okuma: {w.staleReads} adet, yaklaşık {formatTokens(w.staleTokens)} token
          </p>
          <p className="muted">
            Bu dosyalar sonradan değişti ya da yeniden okundu; eski kopyaları bağlamda duruyor.
          </p>
          <Items rows={w.staleFiles} />
        </>
      )}
      {!!w?.bigOutputs.length && (
        <>
          <p>En uzun çıktılar</p>
          <Items rows={w.bigOutputs} />
        </>
      )}
    </div>
  );
}

function Items({ rows }: { rows: Item[] }) {
  return (
    <table>
      <tbody>
        {rows.map((r, i) => (
          <tr key={i}>
            <td className="mono">{r.label}</td>
            <td>{r.count > 1 ? `${r.count}×` : ""}</td>
            <td>~{formatTokens(r.tokens)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
