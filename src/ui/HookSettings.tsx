import { tr } from "../i18n";
import { useCallback, useEffect, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { clock } from "../format";
import { getPref, setPref } from "../prefs";
import {
  addSoundPack,
  loadSoundPrefs,
  packNames,
  saveSoundPrefs,
  SOUND_EVENTS,
  SOUND_LABELS,
  type SoundPrefs,
  soundPrefs,
} from "../audio";
import { useOffice } from "../store/office";

type HookStatus = {
  settingsPath: string;
  port?: number;
  installedCount: number;
  expectedCount: number;
  installedOtherPort: number;
  tokenEnvOk: boolean;
  lastHookEventAt?: number;
  auto: boolean;
  autoDeclined: boolean;
  error?: string;
};

type Preview = { path: string; exists: boolean; diff: string; changed: boolean };

/** Claude Code hook connection (§4): status, preview-and-backup install / removal. */
export function ConnectionSettings() {
  const [status, setStatus] = useState<HookStatus | null>(null);
  const [preview, setPreview] = useState<{ install: boolean; p: Preview } | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => {
    invoke<HookStatus>("hooks_status").then(setStatus, (e) => setMsg(String(e)));
  }, []);
  useEffect(() => {
    if (inTauri) load();
  }, [load]);

  const showPreview = (install: boolean) => {
    setMsg(null);
    invoke<Preview>("hooks_preview", { install }).then(
      (p) => setPreview({ install, p }),
      (e) => setMsg(String(e)),
    );
  };

  const apply = () => {
    if (!preview) return;
    setBusy(true);
    invoke<string>("hooks_apply", { install: preview.install })
      .then(setMsg, (e) => setMsg(tr("Hata: {e}", { e: String(e) })))
      .finally(() => {
        setBusy(false);
        setPreview(null);
        load();
      });
  };

  const installed = status && status.installedCount === status.expectedCount;

  return (
    <>
      {!inTauri && <p>{tr("Yalnızca masaüstü uygulamasında çalışır.")}</p>}
      {status && (
        <table>
          <tbody>
            <tr>
              <td>{tr("Durum")}</td>
              <td>
                {installed
                  ? tr("Hook'lar kurulu ✓")
                  : tr("Kurulu değil ({a}/{b})", {
                      a: status.installedCount,
                      b: status.expectedCount,
                    })}
              </td>
            </tr>
            <tr>
              <td>{tr("Sunucu portu")}</td>
              <td>
                {tr("{port} (yalnızca 127.0.0.1)", { port: status.port ?? tr("çalışmıyor") })}
              </td>
            </tr>
            <tr>
              <td>{tr("Token ortam değişkeni")}</td>
              <td>{status.tokenEnvOk ? tr("ayarlı ✓") : tr("ayarlı değil")}</td>
            </tr>
            <tr>
              <td>{tr("Son hook olayı")}</td>
              <td>{status.lastHookEventAt ? clock(status.lastHookEventAt) : "-"}</td>
            </tr>
            <tr>
              <td>{tr("Ayar dosyası")}</td>
              <td className="mono">{status.settingsPath}</td>
            </tr>
          </tbody>
        </table>
      )}
      {status && status.installedOtherPort > 0 && (
        <p className="warn">
          {tr("⚠ Hook'lar farklı bir porta kurulu. Yeniden kurarak güncelle.")}
        </p>
      )}
      {status?.error && <p className="warn">⚠ {status.error}</p>}
      {status && (
        <label
          className="row"
          title={tr("Windows'ta kapalı porta bağlantı ~2 sn sürdüğü için önerilir")}
        >
          <input
            type="checkbox"
            checked={status.auto}
            onChange={(e) =>
              invoke("hooks_set_auto", { on: e.target.checked }).then(load, (err) =>
                setMsg(String(err)),
              )
            }
          />
          {tr(
            "Uygulama kapanınca hook'ları kaldır, açılınca yeniden kur (Claude Code yavaşlamasın)",
          )}
        </label>
      )}
      <div className="row">
        <button onClick={() => showPreview(true)}>{tr("Hook'ları kur…")}</button>
        <button onClick={() => showPreview(false)}>{tr("Hook'ları kaldır…")}</button>
      </div>
      {preview && (
        <>
          <h3>
            {tr(
              preview.install
                ? tr("Önizleme: kurulum — {path}")
                : tr("Önizleme: kaldırma — {path}"),
              { path: preview.p.path },
            )}
          </h3>
          {preview.p.changed ? (
            <>
              <p className="muted">
                {tr(
                  "Önce yedek alınır (settings.json.ajan-ofisi-yedek-…). Diğer ayarlara dokunulmaz.",
                )}
              </p>
              {preview.install && !status?.autoDeclined && (
                <p className="muted">
                  {tr(
                    "Uygulama kapanınca hook'lar kaldırılır, açılınca yeniden kurulur. Bunu istemezsen kurduktan sonra bu ekrandan kapatabilirsin.",
                  )}
                </p>
              )}
              <pre className="diff">
                {preview.p.diff.split("\n").map((l, i) => (
                  <div
                    key={i}
                    className={l.startsWith("+") ? "add" : l.startsWith("-") ? "del" : ""}
                  >
                    {l}
                  </div>
                ))}
              </pre>
              <div className="row">
                <button disabled={busy} onClick={apply}>
                  {tr("Onayla ve yaz")}
                </button>
                <button onClick={() => setPreview(null)}>{tr("Vazgeç")}</button>
              </div>
            </>
          ) : (
            <p>{tr("Değişiklik yok.")}</p>
          )}
        </>
      )}
      {msg && <p className="msg">{msg}</p>}
    </>
  );
}

/** Windows notification toggles (§10): permission requests, error streaks, session end. */
export function Notifications() {
  const [perm, setPerm] = useState(true);
  const [errs, setErrs] = useState(true);
  const [done, setDone] = useState(false);
  useEffect(() => {
    void getPref("notify_session_end", "0").then((v) => setDone(v === "1"));
    void getPref("notify_permission", "1").then((v) => setPerm(v !== "0"));
    void getPref("notify_errors", "1").then((v) => setErrs(v !== "0"));
  }, []);
  return (
    <>
      <h3>{tr("Bildirimler")}</h3>
      <label className="row">
        <input
          type="checkbox"
          checked={perm}
          onChange={(e) => {
            setPerm(e.target.checked);
            setPref("notify_permission", e.target.checked ? "1" : "0");
          }}
        />
        {tr("Claude Code onay isteyince Windows bildirimi göster")}
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={errs}
          onChange={(e) => {
            setErrs(e.target.checked);
            setPref("notify_errors", e.target.checked ? "1" : "0");
          }}
        />
        {tr("Hata serisinde bildirim göster")}
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={done}
          onChange={(e) => {
            setDone(e.target.checked);
            setPref("notify_session_end", e.target.checked ? "1" : "0");
          }}
        />
        {tr("Oturum bitince bildirim göster")}
      </label>
    </>
  );
}

/** Gazette print time + notification (§5.7.7). */
export function GazetteSettings() {
  const [time, setTime] = useState("23:00");
  const [notify, setNotify] = useState(true);
  useEffect(() => {
    void getPref("gazette_time", "23:00").then(setTime);
    void getPref("notify_gazette", "1").then((v) => setNotify(v !== "0"));
  }, []);
  return (
    <>
      <h3>{tr("Gazete")}</h3>
      <label className="row">
        {tr("Gazete her gün şu saatte basılsın:")}
        <input
          type="time"
          value={time}
          onChange={(e) => {
            setTime(e.target.value);
            if (/^\d{2}:\d{2}$/.test(e.target.value)) setPref("gazette_time", e.target.value);
          }}
        />
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={notify}
          onChange={(e) => {
            setNotify(e.target.checked);
            setPref("notify_gazette", e.target.checked ? "1" : "0");
          }}
        />
        {tr("Gazete basılınca Windows bildirimi göster")}
      </label>
    </>
  );
}

/** Context windows per model (§5.7.6) and the optional API cost estimate (§8). */
export function UsageSettings() {
  const [ctx, setCtx] = useState("");
  const [costOn, setCostOn] = useState(false);
  const [prices, setPrices] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  useEffect(() => {
    void getPref("ctx_windows", "{}").then(setCtx);
    void getPref("cost_enabled", "0").then((v) => setCostOn(v === "1"));
    void getPref("cost_prices", "{}").then(setPrices);
  }, []);
  const save = (key: string, text: string) => {
    try {
      const v = JSON.parse(text || "{}") as unknown;
      if (typeof v !== "object" || v === null || Array.isArray(v)) throw new Error();
      setPref(key, JSON.stringify(v));
      setMsg(tr("Kaydedildi."));
    } catch {
      setMsg(tr('Geçersiz JSON: { "model-adı": değer } biçiminde olmalı.'));
    }
  };
  return (
    <>
      <h3>{tr("Bağlam penceresi (çöp kutusu)")}</h3>
      <p className="muted">
        {tr(
          "Model → token. Tam ad ya da önek (ör. claude-opus). Listede olmayan Claude 5 modelleri 1M, diğerleri 200k sayılır.",
        )}
      </p>
      <textarea
        className="mono"
        rows={3}
        value={ctx}
        placeholder='{ "claude-opus-5-5": 200000 }'
        onChange={(e) => setCtx(e.target.value)}
        onBlur={() => save("ctx_windows", ctx)}
      />
      <h3>{tr("Tahmini API maliyeti")}</h3>
      <label className="row">
        <input
          type="checkbox"
          checked={costOn}
          onChange={(e) => {
            setCostOn(e.target.checked);
            setPref("cost_enabled", e.target.checked ? "1" : "0");
          }}
        />
        {tr(
          "Kullanım panelinde tahmini maliyeti göster (aboneliklerde token doğrudan ücret değildir)",
        )}
      </label>
      {costOn && (
        <>
          <p className="muted">
            {tr("Milyon token başına USD:")}{" "}
            <code>
              {'{ "model": { "input": 0, "output": 0, "cacheWrite": 0, "cacheRead": 0 } }'}
            </code>
          </p>
          <textarea
            className="mono"
            rows={4}
            value={prices}
            onChange={(e) => setPrices(e.target.value)}
            onBlur={() => save("cost_prices", prices)}
          />
        </>
      )}
      {msg && <p className="msg">{msg}</p>}
    </>
  );
}

/** Sound packs, volume, per-event switches, quiet hours, room packs (§5.7.11). */
export function SoundSettings() {
  const [p, setP] = useState<SoundPrefs>(soundPrefs());
  const [packs, setPacks] = useState(packNames());
  const [msg, setMsg] = useState<string | null>(null);
  const rooms = useOffice((s) => s.rooms);
  useEffect(() => {
    void loadSoundPrefs().then((x) => {
      setP(x);
      setPacks(packNames());
    });
  }, []);
  const put = (x: SoundPrefs) => {
    setP(x);
    saveSoundPrefs(x);
  };
  return (
    <>
      <h3>{tr("Sesler")}</h3>
      <label className="row">
        {tr("Ses paketi:")}
        <select value={p.pack} onChange={(e) => put({ ...p, pack: e.target.value })}>
          {Object.entries(packs).map(([k, v]) => (
            <option key={k} value={k}>
              {tr(v)}
            </option>
          ))}
        </select>
        {tr("Ses düzeyi:")}
        <input
          type="range"
          min={0}
          max={100}
          value={p.volume}
          onChange={(e) => put({ ...p, volume: Number(e.target.value) })}
        />
        {p.volume}
      </label>
      <div className="sound-events">
        {SOUND_EVENTS.map((ev) => (
          <label key={ev}>
            <input
              type="checkbox"
              checked={p.enabled.includes(ev)}
              onChange={(e) =>
                put({
                  ...p,
                  enabled: e.target.checked
                    ? [...p.enabled, ev]
                    : p.enabled.filter((x) => x !== ev),
                })
              }
            />
            {tr(SOUND_LABELS[ev])}
          </label>
        ))}
      </div>
      <label className="row">
        {tr("Sessiz saatler (yalnızca onay sesi çalar):")}
        <input
          type="time"
          value={p.quietFrom}
          onChange={(e) => put({ ...p, quietFrom: e.target.value })}
        />
        –
        <input
          type="time"
          value={p.quietTo}
          onChange={(e) => put({ ...p, quietTo: e.target.value })}
        />
      </label>
      <details>
        <summary>{tr("Odaya göre ses paketi")}</summary>
        {Object.values(rooms).map((r) => (
          <label key={r.id} className="row">
            {r.name}:
            <select
              value={p.roomPacks[r.id] ?? ""}
              onChange={(e) => {
                const roomPacks = { ...p.roomPacks };
                if (e.target.value) roomPacks[r.id] = e.target.value;
                else delete roomPacks[r.id];
                put({ ...p, roomPacks });
              }}
            >
              <option value="">{tr("(genel paket)")}</option>
              {Object.entries(packs).map(([k, v]) => (
                <option key={k} value={k}>
                  {tr(v)}
                </option>
              ))}
            </select>
          </label>
        ))}
      </details>
      {inTauri && (
        <label className="row">
          {tr("Ses paketi ekle (dosya adları olay adı olmalı, ör. permission.wav, commit.ogg):")}
          <input
            type="file"
            multiple
            accept=".wav,.ogg,.mp3"
            onChange={(e) => {
              const files = [...(e.target.files ?? [])];
              if (!files.length) return;
              const name = window.prompt(tr("Paket adı:"), tr("Benim paketim"));
              if (!name) return;
              void addSoundPack(name, files).then(
                (n) => {
                  setPacks(packNames());
                  setMsg(
                    n
                      ? tr("{n} ses eklendi.", { n })
                      : tr("Tanınan dosya yok (ör. permission.wav)."),
                  );
                },
                (err) => setMsg(tr("Eklenemedi: {e}", { e: String(err) })),
              );
            }}
          />
        </label>
      )}
      {msg && <p className="muted">{msg}</p>}
    </>
  );
}

/** The office cat's name (§5.7.8). */
export function CatSettings() {
  const [name, setName] = useState("Tekir");
  useEffect(() => {
    void getPref("ui_cat_name", "Tekir").then(setName);
  }, []);
  return (
    <>
      <h3>{tr("Ofis kedisi")}</h3>
      <label className="row">
        {tr("Adı:")}
        <input
          value={name}
          maxLength={20}
          onChange={(e) => {
            setName(e.target.value);
            const v = e.target.value.trim() || "Tekir";
            setPref("ui_cat_name", v);
          }}
        />
      </label>
    </>
  );
}
