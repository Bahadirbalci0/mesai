// Daily Office Gazette (§5.7.7): today's issue, archive arrows, "Şimdi bas".
import { locale, tr } from "../i18n";
import { useCallback, useEffect, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { formatTokens } from "../format";

type News = { kind: string; text: string };
export type Issue = {
  day: string;
  createdAt: number;
  headline: News;
  items: News[];
  stats: {
    sessions: number;
    tokens: number;
    messages: number;
    commits: number;
    pushes: number;
    prompts: number;
    tools: number;
  };
};
type Page = { issue: Issue | null; days: string[] };

const TODAY = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

function dateTr(day: string): string {
  const [y, m, d] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(locale(), {
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date(y, m - 1, d, 12));
}

const KIND_LABEL: Record<string, string> = {
  phase_done: "İlerleme",
  badge: "Başarımlar",
  git: "Depolar",
  marathon: "Maraton",
  busiest: "Odalar",
  agent: "Alt ajanlar",
  tests: "Test tezgâhı",
  work: "Ofis",
  quiet: "Ofis",
};

export function GazettePanel({ onClose, demo }: { onClose: () => void; demo?: boolean }) {
  const [day, setDay] = useState("");
  const [page, setPage] = useState<Page>({ issue: null, days: [] });
  const [busy, setBusy] = useState(false);

  const load = useCallback(
    (d: string) => {
      if (demo || !inTauri) {
        void import("../../tests/fixtures/gazette/demo.json").then((m) => {
          const p = m.default as unknown as Page;
          setPage(d && d !== p.issue?.day ? { issue: null, days: p.days } : p);
        });
        return;
      }
      void invoke<Page>("gazette_get", { day: d }).then(setPage, () => {});
    },
    [demo],
  );
  useEffect(() => load(day), [day, load]);

  const shown = day || page.issue?.day || TODAY();
  const i = page.days.indexOf(shown);
  const prev =
    i > 0 ? page.days[i - 1] : i < 0 ? page.days.filter((d) => d < shown).pop() : undefined;
  const next = i >= 0 && i < page.days.length - 1 ? page.days[i + 1] : undefined;
  const isToday = shown === TODAY() || (demo && !day);
  const issue = page.issue;

  const printNow = () => {
    if (demo || !inTauri) return load("");
    setBusy(true);
    void invoke<Page>("gazette_print")
      .then(
        (p) => {
          setDay("");
          setPage(p);
        },
        () => {},
      )
      .finally(() => setBusy(false));
  };

  return (
    <div className="debug gazette" data-testid="gazette-panel">
      <h2>
        <button disabled={!prev} onClick={() => prev && setDay(prev)} title={tr("Önceki sayı")}>
          ◀
        </button>
        <button disabled={!next} onClick={() => next && setDay(next)} title={tr("Sonraki sayı")}>
          ▶
        </button>
        {isToday && (
          <button onClick={printNow} disabled={busy} data-testid="print-now">
            {busy ? tr("Basılıyor…") : tr("Şimdi bas")}
          </button>
        )}
        <button onClick={onClose} title={tr("Kapat")}>
          ✕
        </button>
      </h2>
      <div className="paper">
        <div className="masthead">{tr("OFİS GAZETESİ")}</div>
        <div className="dateline" data-testid="gazette-date">
          {dateTr(shown)}
          {i >= 0 && ` · ${tr("Sayı {n}", { n: i + 1 })}`}
        </div>
        {issue ? (
          <>
            <h1 className="headline" data-testid="headline">
              {issue.headline.text}
            </h1>
            <div className="columns">
              {issue.items.map((n, k) => (
                <article key={k} data-kind={n.kind}>
                  <h4>{tr(KIND_LABEL[n.kind] ?? tr("Haber"))}</h4>
                  <p>{n.text}</p>
                </article>
              ))}
            </div>
            <aside className="economy" data-testid="economy">
              <h4>{tr("Ekonomi")}</h4>
              <p>
                {tr("{a} token · {b} mesaj · {c} oturum", {
                  a: formatTokens(issue.stats.tokens),
                  b: issue.stats.messages,
                  c: issue.stats.sessions,
                })}
              </p>
            </aside>
          </>
        ) : (
          <p className="empty" data-testid="no-issue">
            {isToday
              ? tr(
                  "Bugünün gazetesi henüz basılmadı. Ayarlanan saatte (varsayılan 23:00) basılır; beklemek istemezsen “Şimdi bas”.",
                )
              : tr("Bu güne ait sayı yok.")}
          </p>
        )}
      </div>
    </div>
  );
}
