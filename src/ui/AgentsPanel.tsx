import { useEffect, useMemo, useState } from "react";
import { cleanDescription } from "../agentText";
import { inTauri, invoke } from "../bridge";

export type AgentInfo = {
  name: string;
  description: string | null;
  /** user | project | plugin | builtin */
  scope: string;
  source: string;
  path: string | null;
  model: string | null;
  tools: string | null;
  uses: number;
  lastUsed: number | null;
  recentTasks: string[];
};

const SCOPE: Record<string, string> = {
  project: "Proje",
  user: "Kişisel",
  plugin: "Eklenti",
  builtin: "Claude Code",
};

function ago(ts: number, now: number): string {
  const m = Math.max(0, Math.round((now - ts) / 60_000));
  if (m < 1) return "az önce";
  if (m < 60) return `${m} dk önce`;
  const h = Math.round(m / 60);
  if (h < 24) return `${h} sa önce`;
  return `${Math.round(h / 24)} gün önce`;
}

const DEMO: AgentInfo[] = [
  {
    name: "visual-qa",
    description:
      "İzometrik sahne, sprite, balon, panel veya kamera kodunda değişiklik yapıldıktan sonra görsel kalite ve regresyon kontrolü için kullan.",
    scope: "project",
    source: "ajan-ofisi",
    path: null,
    model: null,
    tools: null,
    uses: 6,
    lastUsed: null,
    recentTasks: ["Lobi görsel kontrolü", "Faz 10 sprite kontrolü"],
  },
  {
    name: "Explore",
    description: null,
    scope: "builtin",
    source: "",
    path: null,
    model: null,
    tools: null,
    uses: 3,
    lastUsed: null,
    recentTasks: ["Oda kodunu bul"],
  },
];

/** Every subagent Claude Code can use here, what it is for, how often it ran (30 days). */
export function AgentsPanel({ onClose, demo }: { onClose: () => void; demo?: boolean }) {
  const [list, setList] = useState<AgentInfo[] | null>(demo || !inTauri ? DEMO : null);
  const [err, setErr] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [open, setOpen] = useState<string | null>(null);
  const [now, setNow] = useState(0);

  useEffect(() => {
    if (demo || !inTauri) return;
    invoke<AgentInfo[]>("agents_list").then(
      (x) => {
        setNow(Date.now());
        setList(x);
      },
      (e) => setErr(String(e)),
    );
  }, [demo]);

  const shown = useMemo(() => {
    const k = q.trim().toLocaleLowerCase("tr");
    if (!list) return [];
    if (!k) return list;
    return list.filter((a) =>
      `${a.name} ${a.description ?? ""} ${a.source}`.toLocaleLowerCase("tr").includes(k),
    );
  }, [list, q]);

  const groups = useMemo(() => {
    const out: { title: string; items: AgentInfo[] }[] = [];
    for (const a of shown) {
      const title =
        a.scope === "project" || a.scope === "plugin"
          ? `${SCOPE[a.scope]} · ${a.source}`
          : (SCOPE[a.scope] ?? a.scope);
      const g = out.find((x) => x.title === title);
      if (g) g.items.push(a);
      else out.push({ title, items: [a] });
    }
    return out;
  }, [shown]);

  return (
    <div className="debug agents" data-testid="agents-panel">
      <h2>
        Ajanlar{" "}
        <button onClick={onClose} title="Kapat">
          ✕
        </button>
      </h2>
      <p className="muted">
        Claude Code'un bu bilgisayarda kullanabileceği alt ajanlar. Tanımlar .claude/agents
        klasörlerinden, kullanım son 30 günün oturum kayıtlarından okunur.
      </p>
      <input
        className="search"
        placeholder="Ajan ara…"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        aria-label="Ajan ara"
      />
      {err && <p className="err">Ajanlar okunamadı: {err}</p>}
      {!list && !err && <p className="muted">Okunuyor…</p>}
      {list && shown.length === 0 && <p className="muted">Ajan bulunamadı.</p>}
      {groups.map((g) => (
        <section key={g.title}>
          <h3>
            {g.title} <span className="muted">({g.items.length})</span>
          </h3>
          {g.items.map((a) => {
            const key = `${a.scope}:${a.source}:${a.name}`;
            const desc = a.description ? cleanDescription(a.description) : null;
            const long = !!desc && desc.length > 220;
            const isOpen = open === key;
            return (
              <div className="agent" key={key} data-testid={`agent-${a.name}`}>
                <div className="agent-head">
                  <span className="agent-name">{a.name}</span>
                  {a.model && <span className="chip">{a.model}</span>}
                  <span className="agent-use">
                    {a.uses > 0
                      ? `${a.uses} kez${a.lastUsed ? ` · en son ${ago(a.lastUsed, now)}` : ""}`
                      : "kullanılmadı"}
                  </span>
                </div>
                <p className="agent-desc">
                  {desc
                    ? long && !isOpen
                      ? `${desc.slice(0, 220).trimEnd()}…`
                      : desc
                    : "Claude Code'un yerleşik ajanı; tanım dosyası yok. Ne için çağrıldığını aşağıdaki son görevler gösteriyor."}
                  {long && (
                    <button className="link" onClick={() => setOpen(isOpen ? null : key)}>
                      {isOpen ? "daha az" : "devamı"}
                    </button>
                  )}
                </p>
                {a.recentTasks.length > 0 && (
                  <p className="agent-tasks">
                    <span className="muted">Son görevler:</span> {a.recentTasks.join(" · ")}
                  </p>
                )}
                {isOpen && a.tools && (
                  <p className="agent-tasks">
                    <span className="muted">Araçlar:</span> {a.tools}
                  </p>
                )}
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
