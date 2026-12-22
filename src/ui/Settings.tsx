// Settings (§10, Faz 11): every option in one panel, in tabs.
import { LANGS, lang, tr } from "../i18n";
import { useEffect, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { P } from "../game/palette";
import { WARN_DEFAULTS } from "../contextAdvice";
import { getPref, setPref } from "../prefs";
import {
  ARCHIVE_DAYS_DEFAULT,
  isTempRoom,
  parseDays,
  parseOverrides,
  type RoomOverride,
} from "../roomPrefs";
import { useOffice } from "../store/office";
import {
  CatSettings,
  ConnectionSettings,
  GazetteSettings,
  Notifications,
  SoundSettings,
  UsageSettings,
} from "./HookSettings";

const TABS = [
  ["genel", "Genel"],
  ["baglanti", "Bağlantı"],
  ["uyarilar", "Uyarılar"],
  ["odalar", "Odalar"],
  ["sesler", "Sesler"],
  ["kedi", "Kedi ve gazete"],
  ["kullanim", "Kullanım"],
] as const;
type Tab = (typeof TABS)[number][0];

export function SettingsPanel({ onClose }: { onClose: () => void }) {
  const [tab, setTab] = useState<Tab>("genel");
  return (
    <div className="debug settings" data-testid="settings">
      <h2>
        {tr("Ayarlar")} <button onClick={onClose}>{tr("Kapat")}</button>
      </h2>
      <div className="tabs" role="tablist">
        {TABS.map(([id, label]) => (
          <button
            key={id}
            role="tab"
            aria-selected={tab === id}
            className={tab === id ? "on" : ""}
            data-testid={`tab-${id}`}
            onClick={() => setTab(id)}
          >
            {tr(label)}
          </button>
        ))}
      </div>
      {tab === "genel" && <GeneralSettings />}
      {tab === "baglanti" && (
        <div data-testid="hook-settings">
          <ConnectionSettings />
        </div>
      )}
      {tab === "uyarilar" && (
        <>
          <ThresholdSettings />
          <Notifications />
        </>
      )}
      {tab === "odalar" && <RoomSettings />}
      {tab === "sesler" && <SoundSettings />}
      {tab === "kedi" && (
        <>
          <CatSettings />
          <GazetteSettings />
        </>
      )}
      {tab === "kullanim" && <UsageSettings />}
    </div>
  );
}

/** A boolean preference stored as "1" / "0". */
function usePrefBool(key: string, fallback: boolean): [boolean, (v: boolean) => void] {
  const [v, setV] = useState(fallback);
  useEffect(() => {
    void getPref(key, fallback ? "1" : "0").then((x) => setV(x !== "0"));
  }, [key, fallback]);
  return [
    v,
    (n) => {
      setV(n);
      setPref(key, n ? "1" : "0");
    },
  ];
}

/** A string preference; `save` runs only for valid values. */
function usePref(key: string, fallback: string): [string, (v: string, save?: boolean) => void] {
  const [v, setV] = useState(fallback);
  useEffect(() => {
    void getPref(key, fallback).then(setV);
  }, [key, fallback]);
  return [
    v,
    (n, save = true) => {
      setV(n);
      if (save) setPref(key, n);
    },
  ];
}

function GeneralSettings() {
  const [auto, setAuto] = useState<boolean | null>(null);
  const [autoErr, setAutoErr] = useState<string | null>(null);
  useEffect(() => {
    if (inTauri) invoke<boolean>("autostart_get").then(setAuto, (e) => setAutoErr(String(e)));
  }, []);
  const [focus, setFocus] = usePrefBool("ui_autofocus", true);
  const [hidePrompts, setHidePrompts] = usePrefBool("privacy_hide_prompts", false);
  const [days, setDays] = usePref("archive_days", String(ARCHIVE_DAYS_DEFAULT));
  const [mode, setMode] = usePref("ui_mini_mode", "auto");
  const [miniRoom, setMiniRoom] = usePref("ui_mini_room", "");
  const [opacity, setOpacity] = usePref("ui_mini_opacity", "100");
  const rooms = useOffice((s) => s.rooms);
  return (
    <>
      <h3>{tr("Dil")}</h3>
      <label className="row">
        <select
          value={lang()}
          aria-label="Dil / Language"
          data-testid="lang"
          onChange={(e) => setPref("ui_lang", e.target.value)}
        >
          {Object.entries(LANGS).map(([k, name]) => (
            <option key={k} value={k}>
              {name}
            </option>
          ))}
        </select>
      </label>
      <p className="muted">
        {tr("Uygulama seçtiğin dilde yeniden yüklenir. Basılmış gazeteler eski dilinde kalır.")}
      </p>

      <h3>{tr("Başlangıç")}</h3>
      <label className="row">
        <input
          type="checkbox"
          data-testid="autostart"
          disabled={auto === null}
          checked={!!auto}
          onChange={(e) => {
            const on = e.target.checked;
            invoke("autostart_set", { on }).then(
              () => setAuto(on),
              (err) => setAutoErr(String(err)),
            );
          }}
        />
        {tr("Windows açılınca Mesai'yi başlat (pencere açılmaz, tepside bekler)")}
      </label>
      {!inTauri && <p className="muted">{tr("Yalnızca masaüstü uygulamasında çalışır.")}</p>}
      {autoErr && <p className="warn">⚠ {autoErr}</p>}

      <h3>{tr("Kamera")}</h3>
      <label className="row">
        <input type="checkbox" checked={focus} onChange={(e) => setFocus(e.target.checked)} />
        {tr("Onay isteyen odaya kamerayı otomatik kaydır")}
      </label>

      <h3>{tr("Arşiv katı")}</h3>
      <label className="row">
        {tr("Şu kadar gün etkinlik olmayan odalar Arşiv katına insin:")}
        <input
          type="number"
          min={1}
          max={365}
          value={days}
          data-testid="archive-days"
          onChange={(e) => {
            const ok = parseDays(e.target.value) === Number(e.target.value);
            setDays(e.target.value, ok);
          }}
        />
        {tr("gün ")}
      </label>
      <p className="muted">
        {tr("Lobideki asansöre tıklayınca Arşiv katına inersin, tekrar tıklayınca dönersin.")}
      </p>

      <h3>{tr("Gizlilik")}</h3>
      <label className="row">
        <input
          type="checkbox"
          data-testid="hide-prompts"
          checked={hidePrompts}
          onChange={(e) => setHidePrompts(e.target.checked)}
        />
        {tr(
          'Prompt metinlerini gösterme (detay panelinde "gizli" yazar; veriler yalnızca bu bilgisayarda)',
        )}
      </label>

      <h3>{tr("Mini pencere")}</h3>
      <label className="row">
        {tr("Gösterilen:")}
        <select value={mode} onChange={(e) => setMode(e.target.value)} data-testid="mini-mode">
          <option value="auto">{tr("Otomatik (onay bekleyen, yoksa son aktif oda)")}</option>
          <option value="room">{tr("Sabit oda")}</option>
          <option value="board">{tr("Bina")}</option>
        </select>
      </label>
      {mode === "room" && (
        <label className="row">
          {tr("Oda:")}
          <select value={miniRoom} onChange={(e) => setMiniRoom(e.target.value)}>
            <option value="">—</option>
            {Object.values(rooms).map((r) => (
              <option key={r.id} value={r.id}>
                {r.name}
              </option>
            ))}
          </select>
        </label>
      )}
      <label className="row">
        {tr("Saydamlık:")}
        <input
          type="range"
          min={30}
          max={100}
          step={10}
          value={Number(opacity) || 100}
          onChange={(e) => setOpacity(e.target.value)}
        />
        {tr("%{n}", { n: opacity })}
      </label>
      <p className="muted">{tr("Mini pencere: Ctrl+Alt+O veya tepsi menüsü.")}</p>
    </>
  );
}

/** Stuck-agent thresholds (§5.6), whole minutes; applied without a restart. */
const THRESHOLDS = [
  ["wd_tool_min", "Bir araç çağrısı şu kadar sürerse ❓ göster", 3, "dk"],
  ["wd_shell_min", "Kabuk komutu (Bash) için eşik", 15, "dk"],
  ["wd_prompt_min", "İstek cevapsız kalırsa uyar", 5, "dk"],
  ["wd_err_count", "Hata serisi: şu kadar hata", 3, "adet"],
  ["wd_err_window_min", "… şu süre içinde", 2, "dk"],
  ["wd_ghost_min", "Sessiz oturumu kapalı say", 30, "dk"],
] as const;

/** When to suggest /compact or /clear; whichever is reached first. */
const CONTEXT_LIMITS = [
  ["ctx_warn_pct", "Bağlam şu kadar dolunca uyar", WARN_DEFAULTS.pct, "%"],
  ["ctx_warn_k", "… ya da şu kadar token olunca", WARN_DEFAULTS.k, "bin"],
] as const;

function ThresholdSettings() {
  return (
    <>
      <h3>{tr("Token tasarrufu")}</h3>
      <table className="thresholds">
        <tbody>
          {CONTEXT_LIMITS.map(([key, label, def, unit]) => (
            <ThresholdRow key={key} k={key} label={label} def={def} unit={unit} />
          ))}
        </tbody>
      </table>
      <h3>{tr("Takılı ajan eşikleri")}</h3>
      <table className="thresholds">
        <tbody>
          {THRESHOLDS.map(([key, label, def, unit]) => (
            <ThresholdRow key={key} k={key} label={label} def={def} unit={unit} />
          ))}
        </tbody>
      </table>
      <p className="muted">{tr("Değişiklikler hemen uygulanır.")}</p>
    </>
  );
}

function ThresholdRow(p: { k: string; label: string; def: number; unit: string }) {
  const [v, setV] = usePref(p.k, String(p.def));
  const min = p.k === "wd_err_count" ? 2 : 1;
  const max = p.k === "ctx_warn_pct" ? 100 : p.k === "ctx_warn_k" ? 1000 : 600;
  return (
    <tr>
      <td>{tr(p.label)}</td>
      <td>
        <input
          type="number"
          min={min}
          max={max}
          value={v}
          data-testid={p.k}
          onChange={(e) => {
            const n = Number(e.target.value);
            setV(e.target.value, Number.isInteger(n) && n >= min && n <= max);
          }}
        />{" "}
        {tr(p.unit)}
      </td>
    </tr>
  );
}

/** Room colours the user can pick: palette colours only (§6.3). */
const ROOM_SWATCHES = [16, 12, 0, 27, 14, 4, 28, 15, 9, 23].map((i) => P[i]);
const hex = (n: number) => `#${n.toString(16).padStart(6, "0")}`;

/** Room names and colours (§1.4); stored in `room_overrides`. */
function RoomSettings() {
  const rooms = useOffice((s) => s.rooms);
  const [ov, setOv] = useState<Record<string, RoomOverride>>({});
  useEffect(() => {
    void getPref("room_overrides", "{}").then((r) => setOv(parseOverrides(r)));
  }, []);
  const save = (next: Record<string, RoomOverride>) => {
    setOv(next);
    setPref("room_overrides", JSON.stringify(next));
  };
  const update = (id: string, o: RoomOverride) => {
    const next = { ...ov, [id]: { ...ov[id], ...o } };
    if (!next[id].name) delete next[id].name;
    if (next[id].color === undefined) delete next[id].color;
    if (!next[id].hidden) delete next[id].hidden;
    if (!next[id].name && next[id].color === undefined && !next[id].hidden) delete next[id];
    save(next);
  };
  const list = Object.values(rooms)
    .filter((r) => !isTempRoom(r.id))
    .sort((a, b) => b.lastActivity - a.lastActivity);
  const temp = Object.values(rooms).filter((r) => isTempRoom(r.id)).length;
  return (
    <>
      <h3>{tr("Odalar")}</h3>
      {list.length === 0 && <p className="muted">{tr("Henüz oda yok.")}</p>}
      <table className="rooms">
        <tbody>
          {list.map((r) => (
            <tr key={r.id} data-testid={`room-${r.id}`}>
              <td className="mono" title={r.id}>
                {r.name}
              </td>
              <td>
                <input
                  placeholder={r.name}
                  defaultValue={ov[r.id]?.name ?? ""}
                  maxLength={40}
                  onBlur={(e) => update(r.id, { name: e.target.value.trim() || undefined })}
                />
              </td>
              <td>
                <label title={tr("Ofiste gösterme (kayıtlar silinmez)")}>
                  <input
                    type="checkbox"
                    data-testid={`hide-${r.id}`}
                    checked={!!ov[r.id]?.hidden}
                    onChange={(e) => update(r.id, { hidden: e.target.checked || undefined })}
                  />{" "}
                  {tr("Gizle")}
                </label>
              </td>
              <td className="swatches">
                {ROOM_SWATCHES.map((c) => (
                  <button
                    key={c}
                    className={ov[r.id]?.color === c ? "sw on" : "sw"}
                    style={{ background: hex(c) }}
                    title={hex(c)}
                    onClick={() => update(r.id, { color: ov[r.id]?.color === c ? undefined : c })}
                  />
                ))}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className="muted">
        {tr(
          "Boş ad: klasör adı kullanılır. Renge tekrar tıklayınca varsayılana döner. Gizlenen oda ofiste görünmez; oturum kayıtları silinmez.",
        )}
      </p>
      {temp > 0 && (
        <p className="muted">
          {tr(
            "Geçici klasörlerdeki {n} oturum (test ve deneme oturumları) oda olarak gösterilmiyor.",
            {
              n: temp,
            },
          )}
        </p>
      )}
    </>
  );
}
