// Achievements room (§5.7.10): levels, badges (locked ones gray with their condition), reset.
import { locale, tr } from "../i18n";
import { useEffect, useState } from "react";
import { type AchSnapshot, type Badge, useAch } from "../achievements";
import { inTauri, invoke } from "../bridge";
import { useOffice } from "../store/office";

// Pixel badge icons from tools/sprites/props.py (16×16, shown at 2×); unknown ids get the medal emoji.
const BADGE_PNG = import.meta.glob<string>("../assets/sprites/badges/*.png", {
  eager: true,
  import: "default",
});
function BadgeIcon({ id, locked = false }: { id: string; locked?: boolean }) {
  const src = BADGE_PNG[`../assets/sprites/badges/${id}${locked ? "_locked" : ""}.png`];
  if (!src) return <span className="badge-icon">🏅</span>;
  return <img className="badge-icon px" src={src} width={32} height={32} alt="" />;
}

function Bar({ into, need }: { into: number; need: number }) {
  const pct = Math.max(0, Math.min(100, Math.round((into / Math.max(1, need)) * 100)));
  return (
    <div className="xpbar" title={`${into} / ${need} XP`}>
      <div style={{ width: `${pct}%` }} />
    </div>
  );
}

function BadgeCard({ b }: { b: Badge }) {
  const got = b.earnedAt !== null;
  return (
    <div className={`badge ${got ? "got" : "locked"}`} data-testid={`badge-${b.id}`}>
      <BadgeIcon id={b.id} locked={!got} />
      <div className="badge-name">{tr(b.name)}</div>
      <div className="badge-desc">{tr(b.desc)}</div>
      {got ? (
        <div className="badge-when">{new Date(b.earnedAt!).toLocaleDateString(locale())}</div>
      ) : (
        b.goal > 1 && (
          <div className="badge-when">
            {b.progress} / {b.goal}
          </div>
        )
      )}
    </div>
  );
}

export function AchievementsPanel({ onClose, demo }: { onClose: () => void; demo?: boolean }) {
  const snap = useAch((s) => s.snap);
  const rooms = useOffice((s) => s.rooms);
  const [confirm, setConfirm] = useState(false);
  useEffect(() => {
    if (demo || !inTauri) {
      void import("../../tests/fixtures/achievements/demo.json").then((m) =>
        useAch.getState().set(m.default as unknown as AchSnapshot),
      );
      return;
    }
    void invoke<AchSnapshot | null>("achievements_get").then((s) => s && useAch.getState().set(s));
  }, [demo]);

  if (!snap)
    return (
      <div className="debug ach" data-testid="achievements">
        <button className="ach-close" onClick={onClose} title={tr("Kapat")}>
          ✕
        </button>
        {tr("Yükleniyor…")}
      </div>
    );
  const earned = snap.badges.filter((b) => b.earnedAt !== null).length;
  const projects = Object.entries(snap.projects).sort((a, b) => b[1].xp - a[1].xp);
  return (
    <div className="debug ach" data-testid="achievements">
      <button className="close" onClick={onClose}>
        ✕
      </button>
      <h2>{tr("🏆 Başarımlar")}</h2>
      <div className="ach-level">
        <span className="lv" data-testid="global-level">
          {tr("Ofis Sv. {n}", { n: snap.global.level })}
        </span>
        <Bar into={snap.global.into} need={snap.global.need} />
        <span className="muted">
          {tr("{xp} XP · {a}/{b} rozet", {
            xp: snap.global.xp,
            a: earned,
            b: snap.badges.length,
          })}
        </span>
      </div>
      <h3>{tr("Rozetler")}</h3>
      <div className="badges">
        {snap.badges.map((b) => (
          <BadgeCard key={b.id} b={b} />
        ))}
      </div>
      <h3>{tr("Proje seviyeleri")}</h3>
      {projects.length === 0 && <p className="muted">{tr("Henüz XP yok.")}</p>}
      <table className="ach-projects">
        <tbody>
          {projects.map(([id, l]) => (
            <tr key={id}>
              <td>{rooms[id]?.name ?? id}</td>
              <td>{tr("Sv. {n}", { n: l.level })}</td>
              <td style={{ width: "45%" }}>
                <Bar into={l.into} need={l.need} />
              </td>
              <td className="muted">{l.xp} XP</td>
            </tr>
          ))}
        </tbody>
      </table>
      <h3>{tr("XP nasıl kazanılır?")}</h3>
      <p className="muted">
        {tr(
          "Başarılı araç +{a}, kırmızıdan yeşile test +{b}, commit +{c}, push +{d}, faz tamam +{e}, alt ajan görevi +{f}. Token harcamak XP vermez. Seviye için gereken XP: 100 × seviye^1,5.",
          {
            a: snap.rules.toolOk,
            b: snap.rules.testFixed,
            c: snap.rules.commit,
            d: snap.rules.push,
            e: snap.rules.phaseDone,
            f: snap.rules.subagentDone,
          },
        )}
      </p>
      {!demo &&
        inTauri &&
        (confirm ? (
          <div className="row">
            {tr("Tüm XP ve rozetler silinsin mi?")}{" "}
            <button
              onClick={() => {
                void invoke("achievements_reset");
                setConfirm(false);
              }}
            >
              {tr("Evet, sıfırla")}
            </button>
            <button onClick={() => setConfirm(false)}>{tr("Vazgeç")}</button>
          </div>
        ) : (
          <button onClick={() => setConfirm(true)}>{tr("Başarımları sıfırla")}</button>
        ))}
    </div>
  );
}

/** Pixel badge notification (bottom right), 5 s each. */
export function AchievementToasts() {
  const toasts = useAch((s) => s.toasts);
  useEffect(() => {
    if (!toasts.length) return;
    const t = window.setTimeout(() => useAch.getState().dismiss(toasts[0].id), 5000);
    return () => window.clearTimeout(t);
  }, [toasts]);
  return (
    <div className="toasts">
      {toasts.map((a) => (
        <div key={a.id} className="toast" data-testid="achievement-toast">
          <BadgeIcon id={a.id} />
          <div>
            <b>{tr("Yeni rozet: {name}", { name: tr(a.name) })}</b>
            <div className="muted">{tr(a.desc)}</div>
          </div>
        </div>
      ))}
    </div>
  );
}
