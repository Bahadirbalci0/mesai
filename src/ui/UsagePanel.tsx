import { locale, tr } from "../i18n";
import { useEffect, useMemo, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { formatTokens } from "../format";
import { getPref } from "../prefs";
import { estimateCost, type Prices } from "../usageCost";

type Kinds = { input: number; output: number; cacheCreate: number; cacheRead: number };
export type UsageReport = {
  days: string[];
  projects: {
    id: string;
    name: string;
    perDay: number[];
    kinds: Kinds;
    total: number;
    messages: number;
    sessions: number;
    subagents: number;
    cacheReadRatio: number;
    topTools: [string, number][];
  }[];
  heat: number[][];
  models: { model: string; kinds: Kinds }[];
  today: number;
  week: number;
  month: number;
};

// Categorical slots in fixed order (validated: dark mode on #181425, CVD ΔE ≥ 8); rest = "Diğer".
const SERIES = ["#0099db", "#d77643", "#b55088", "#3e8948"];
const OTHER = "#5a6988";
const DAYS_TR = [tr("Pzt"), tr("Sal"), tr("Çar"), tr("Per"), tr("Cum"), tr("Cmt"), tr("Paz")];

/** Token & usage panel (§8). */
export function UsagePanel({ onClose, demo }: { onClose: () => void; demo?: UsageReport }) {
  const [range, setRange] = useState(7);
  const [r, setR] = useState<UsageReport | null>(demo ?? null);
  const [err, setErr] = useState<string | null>(null);
  const [cost, setCost] = useState<{ on: boolean; prices: Prices }>({ on: false, prices: {} });

  useEffect(() => {
    if (demo || !inTauri) return;
    const load = () =>
      invoke<UsageReport>("usage_report", { days: range }).then(
        (x) => {
          setR(x);
          setErr(null);
        },
        (e) => setErr(String(e)),
      );
    void load();
    const iv = window.setInterval(load, 30_000);
    return () => window.clearInterval(iv);
  }, [range, demo]);
  useEffect(() => {
    void Promise.all([getPref("cost_enabled", "0"), getPref("cost_prices", "{}")]).then(
      ([on, p]) => {
        let prices: Prices = {};
        try {
          prices = JSON.parse(p) as Prices;
        } catch {
          /* invalid table: no estimate */
        }
        setCost({ on: on === "1", prices });
      },
    );
  }, []);

  const shown = useMemo(() => (r ? r.projects.filter((p) => p.total > 0) : []), [r]);
  const series = useMemo(() => {
    const top = shown
      .slice(0, SERIES.length)
      .map((p, i) => ({ id: p.id, name: p.name, color: SERIES[i], perDay: p.perDay }));
    const rest = shown.slice(SERIES.length);
    if (rest.length && r)
      top.push({
        id: "__other",
        name: tr("Diğer ({n})", { n: rest.length }),
        color: OTHER,
        perDay: r.days.map((_, i) => rest.reduce((s, p) => s + p.perDay[i], 0)),
      });
    return top;
  }, [shown, r]);

  const usd = r && cost.on ? estimateCost(r.models, cost.prices) : null;

  return (
    <div className="debug usage" data-testid="usage-panel">
      <h2>
        {tr("Token ve kullanım")}{" "}
        <button onClick={onClose} title={tr("Kapat")}>
          ✕
        </button>
      </h2>
      <div className="range" role="group" aria-label={tr("Zaman aralığı")}>
        {[
          [1, tr("Bugün")],
          [7, tr("7 gün")],
          [30, tr("30 gün")],
        ].map(([d, l]) => (
          <button key={d} className={range === d ? "on" : ""} onClick={() => setRange(d as number)}>
            {tr(l as string)}
          </button>
        ))}
      </div>
      {err && <p className="warn">{err}</p>}
      {!r && !err && (
        <p className="muted">
          {inTauri ? tr("Yükleniyor…") : tr("Kullanım verisi yalnızca masaüstü uygulamasında.")}
        </p>
      )}
      {r && (
        <>
          <div className="tiles">
            <Tile label={tr("Bugün")} value={r.today} />
            <Tile label={tr("Son 7 gün")} value={r.week} />
            <Tile label={tr("Son 30 gün")} value={r.month} />
            {cost.on && (
              <div className="tile">
                <span className="muted">
                  {tr("Tahmini API maliyeti ({range})", {
                    range: tr(range === 1 ? tr("bugün") : `${range} gün`),
                  })}
                </span>
                <b>{usd === null ? "—" : `$${usd.toFixed(2)}`}</b>
                {usd === null && <span className="muted">{tr("Fiyat tablosu boş")}</span>}
              </div>
            )}
          </div>
          <p className="muted">
            {tr(
              "Abonelikte token doğrudan ücret değildir; toplamlar girdi + çıktı + cache yazma + cache okumadır.",
            )}
          </p>
          <h3>{tr("Günlük token (proje bazında)")}</h3>
          <StackedBars days={r.days} series={series} />
          <h3>{tr("Projeler")}</h3>
          <table data-testid="usage-table">
            <thead>
              <tr>
                <th>{tr("Proje")}</th>
                <th>{tr("Oturum")}</th>
                <th>Token</th>
                <th>{tr("Cache okuma")}</th>
                <th>{tr("Alt ajan")}</th>
                <th>{tr("En çok kullanılan araçlar")}</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((p, i) => (
                <tr key={p.id} data-project={p.id}>
                  <td>
                    <i
                      className="swatch"
                      style={{ background: i < SERIES.length ? SERIES[i] : OTHER }}
                    />
                    {p.name}
                  </td>
                  <td>{p.sessions}</td>
                  <td title={p.total.toLocaleString(locale())}>{formatTokens(p.total)}</td>
                  <td>{tr("%{n}", { n: Math.round(p.cacheReadRatio * 100) })}</td>
                  <td>{p.subagents}</td>
                  <td className="muted">
                    {p.topTools.map(([n, c]) => `${n} ${c}`).join(" · ") || "—"}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
          <h3>{tr("Saat bazında ısı haritası")}</h3>
          <Heatmap heat={r.heat} />
        </>
      )}
    </div>
  );
}

function Tile({ label, value }: { label: string; value: number }) {
  return (
    <div className="tile">
      <span className="muted">{label}</span>
      <b title={value.toLocaleString(locale())}>{formatTokens(value)}</b>
    </div>
  );
}

type Series = { id: string; name: string; color: string; perDay: number[] };

function StackedBars({ days, series }: { days: string[]; series: Series[] }) {
  const [hover, setHover] = useState<number | null>(null);
  const totals = days.map((_, i) => series.reduce((s, x) => s + x.perDay[i], 0));
  const max = Math.max(1, ...totals);
  const W = 460;
  const H = 140;
  const gap = days.length > 14 ? 2 : 6;
  const bw = Math.max(3, Math.floor((W - 40) / days.length) - gap);
  const step = bw + gap;
  const y = (v: number) => (v / max) * (H - 20);
  return (
    <div className="chart" style={{ position: "relative" }}>
      <svg
        width={W}
        height={H + 18}
        role="img"
        aria-label={tr("Günlük token, proje bazında yığılmış")}
      >
        <line x1={36} x2={W} y1={H} y2={H} stroke="#3a4466" />
        <text x={32} y={14} textAnchor="end" className="axis">
          {formatTokens(max)}
        </text>
        <text x={32} y={H} textAnchor="end" className="axis">
          0
        </text>
        {days.map((d, i) => {
          let acc = 0;
          const x = 40 + i * step;
          return (
            <g key={d} onMouseEnter={() => setHover(i)} onMouseLeave={() => setHover(null)}>
              <rect x={x - gap / 2} y={0} width={step} height={H} fill="transparent" />
              {series.map((s, k) => {
                const h = y(s.perDay[i]);
                if (h <= 0) return null;
                const top = H - acc - h;
                acc += h;
                const isTop = series.slice(k + 1).every((o) => o.perDay[i] === 0);
                const hh = Math.max(1, h - 2); // 2px surface gap between segments
                return isTop ? (
                  <path
                    key={s.id}
                    d={`M${x},${top + hh} v${-Math.max(0, hh - 2)} q0,-2 2,-2 h${bw - 4} q2,0 2,2 v${Math.max(0, hh - 2)} z`}
                    fill={s.color}
                  />
                ) : (
                  <rect key={s.id} x={x} y={top + 2} width={bw} height={hh} fill={s.color} />
                );
              })}
              {(days.length <= 7 || i % 5 === (days.length % 5) - 1 || i === days.length - 1) && (
                <text x={x + bw / 2} y={H + 13} textAnchor="middle" className="axis">
                  {d.slice(8)}.{d.slice(5, 7)}
                </text>
              )}
            </g>
          );
        })}
      </svg>
      {hover !== null && (
        <div className="tip" style={{ left: Math.min(40 + hover * step, W - 170), top: 0 }}>
          <b>{days[hover].split("-").reverse().join(".")}</b> · {formatTokens(totals[hover])}
          {series
            .filter((s) => s.perDay[hover] > 0)
            .map((s) => (
              <div key={s.id}>
                <i className="swatch" style={{ background: s.color }} />
                {s.name}: {formatTokens(s.perDay[hover])}
              </div>
            ))}
        </div>
      )}
      {series.length > 1 && (
        <div className="legend">
          {series.map((s) => (
            <span key={s.id}>
              <i className="swatch" style={{ background: s.color }} />
              {s.name}
            </span>
          ))}
        </div>
      )}
    </div>
  );
}

function Heatmap({ heat }: { heat: number[][] }) {
  const [hover, setHover] = useState<[number, number] | null>(null);
  const max = Math.max(1, ...heat.flat());
  const C = 16;
  return (
    <div className="chart" style={{ position: "relative" }}>
      <svg
        width={40 + 24 * C}
        height={7 * C + 20}
        role="img"
        aria-label={tr("Haftanın günü ve saate göre token")}
      >
        {heat.map((row, d) => (
          <g key={d}>
            <text x={34} y={d * C + 12} textAnchor="end" className="axis">
              {tr(DAYS_TR[d])}
            </text>
            {row.map((v, h) => (
              <rect
                key={h}
                x={40 + h * C}
                y={d * C}
                width={C - 2}
                height={C - 2}
                rx={2}
                fill={v > 0 ? "#0099db" : "#262b44"}
                fillOpacity={v > 0 ? 0.2 + 0.8 * (v / max) : 1}
                onMouseEnter={() => setHover([d, h])}
                onMouseLeave={() => setHover(null)}
              />
            ))}
          </g>
        ))}
        {[0, 6, 12, 18, 23].map((h) => (
          <text key={h} x={40 + h * C + 7} y={7 * C + 12} textAnchor="middle" className="axis">
            {String(h).padStart(2, "0")}
          </text>
        ))}
      </svg>
      {hover && (
        <div
          className="tip"
          style={{ left: Math.min(40 + hover[1] * C, 300), top: hover[0] * C + 18 }}
        >
          {tr(DAYS_TR[hover[0]])} {String(hover[1]).padStart(2, "0")}:00 ·{" "}
          {formatTokens(heat[hover[0]][hover[1]])}
        </div>
      )}
      <p className="muted">{tr("Soluk hücre az, parlak hücre çok token.")}</p>
    </div>
  );
}
