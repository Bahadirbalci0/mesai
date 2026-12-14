import { useCallback, useEffect, useState } from "react";
import { inTauri, invoke } from "../bridge";
import { clock } from "../format";
import { getPref, setPref } from "../prefs";
import { setSoundEnabled } from "../audio";

type HookStatus = {
  settingsPath: string;
  port?: number;
  installedCount: number;
  expectedCount: number;
  installedOtherPort: number;
  tokenEnvOk: boolean;
  lastHookEventAt?: number;
  auto: boolean;
  error?: string;
};

type Preview = { path: string; exists: boolean; diff: string; changed: boolean };

export function HookSettings({ onClose }: { onClose: () => void }) {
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
      .then(setMsg, (e) => setMsg(`Hata: ${e}`))
      .finally(() => {
        setBusy(false);
        setPreview(null);
        load();
      });
  };

  const installed = status && status.installedCount === status.expectedCount;

  return (
    <div className="debug settings" data-testid="hook-settings">
      <h2>
        Claude Code bağlantısı <button onClick={onClose}>Kapat</button>
      </h2>
      {!inTauri && <p>Yalnızca masaüstü uygulamasında çalışır.</p>}
      {status && (
        <table>
          <tbody>
            <tr>
              <td>Durum</td>
              <td>
                {installed
                  ? "Hook'lar kurulu ✓"
                  : `Kurulu değil (${status.installedCount}/${status.expectedCount})`}
              </td>
            </tr>
            <tr>
              <td>Sunucu portu</td>
              <td>{status.port ?? "çalışmıyor"} (yalnızca 127.0.0.1)</td>
            </tr>
            <tr>
              <td>Token ortam değişkeni</td>
              <td>{status.tokenEnvOk ? "ayarlı ✓" : "ayarlı değil"}</td>
            </tr>
            <tr>
              <td>Son hook olayı</td>
              <td>{status.lastHookEventAt ? clock(status.lastHookEventAt) : "-"}</td>
            </tr>
            <tr>
              <td>Ayar dosyası</td>
              <td className="mono">{status.settingsPath}</td>
            </tr>
          </tbody>
        </table>
      )}
      {status && status.installedOtherPort > 0 && (
        <p className="warn">⚠ Hook'lar farklı bir porta kurulu. Yeniden kurarak güncelle.</p>
      )}
      {status?.error && <p className="warn">⚠ {status.error}</p>}
      {status && (
        <label className="row" title="Windows'ta kapalı porta bağlantı ~2 sn sürdüğü için önerilir">
          <input
            type="checkbox"
            checked={status.auto}
            onChange={(e) =>
              invoke("hooks_set_auto", { on: e.target.checked }).then(load, (err) =>
                setMsg(String(err)),
              )
            }
          />
          Uygulama kapanınca hook'ları kaldır, açılınca yeniden kur (Claude Code yavaşlamasın)
        </label>
      )}
      <div className="row">
        <button onClick={() => showPreview(true)}>Hook'ları kur…</button>
        <button onClick={() => showPreview(false)}>Hook'ları kaldır…</button>
      </div>
      {preview && (
        <>
          <h3>
            Önizleme: {preview.install ? "kurulum" : "kaldırma"} — {preview.p.path}
          </h3>
          {preview.p.changed ? (
            <>
              <p className="muted">
                Önce yedek alınır (settings.json.ajan-ofisi-yedek-…). Diğer ayarlara dokunulmaz.
              </p>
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
                  Onayla ve yaz
                </button>
                <button onClick={() => setPreview(null)}>Vazgeç</button>
              </div>
            </>
          ) : (
            <p>Değişiklik yok.</p>
          )}
        </>
      )}
      {msg && <p className="msg">{msg}</p>}
      <Notifications />
      <GazetteSettings />
      <UsageSettings />
    </div>
  );
}

/** Windows notification toggles (§10): permission requests, error streaks. */
function Notifications() {
  const [perm, setPerm] = useState(true);
  const [errs, setErrs] = useState(true);
  useEffect(() => {
    void getPref("notify_permission", "1").then((v) => setPerm(v !== "0"));
    void getPref("notify_errors", "1").then((v) => setErrs(v !== "0"));
  }, []);
  return (
    <>
      <h3>Bildirimler</h3>
      <label className="row">
        <input
          type="checkbox"
          checked={perm}
          onChange={(e) => {
            setPerm(e.target.checked);
            setPref("notify_permission", e.target.checked ? "1" : "0");
          }}
        />
        Claude Code onay isteyince Windows bildirimi göster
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
        Hata serisinde (2 dk içinde 3 hata) bildirim göster
      </label>
    </>
  );
}

/** Gazette print time + notification (§5.7.7), celebration sounds (§5.7.5). */
function GazetteSettings() {
  const [time, setTime] = useState("23:00");
  const [notify, setNotify] = useState(true);
  const [sound, setSound] = useState(true);
  useEffect(() => {
    void getPref("gazette_time", "23:00").then(setTime);
    void getPref("notify_gazette", "1").then((v) => setNotify(v !== "0"));
    void getPref("ui_sound", "1").then((v) => setSound(v !== "0"));
  }, []);
  return (
    <>
      <h3>Gazete ve kutlamalar</h3>
      <label className="row">
        Gazete her gün şu saatte basılsın:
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
        Gazete basılınca Windows bildirimi göster
      </label>
      <label className="row">
        <input
          type="checkbox"
          checked={sound}
          onChange={(e) => {
            setSound(e.target.checked);
            setSoundEnabled(e.target.checked);
            setPref("ui_sound", e.target.checked ? "1" : "0");
          }}
        />
        Commit zili ve push roketi sesi
      </label>
    </>
  );
}

/** Context windows per model (§5.7.6) and the optional API cost estimate (§8). */
function UsageSettings() {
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
      setMsg("Kaydedildi.");
    } catch {
      setMsg('Geçersiz JSON: { "model-adı": değer } biçiminde olmalı.');
    }
  };
  return (
    <>
      <h3>Bağlam penceresi (çöp kutusu)</h3>
      <p className="muted">
        Model → token. Tam ad ya da önek (ör. <code>claude-opus</code>). Listede olmayan model 200k
        sayılır.
      </p>
      <textarea
        className="mono"
        rows={3}
        value={ctx}
        placeholder='{ "claude-opus-5-5": 200000 }'
        onChange={(e) => setCtx(e.target.value)}
        onBlur={() => save("ctx_windows", ctx)}
      />
      <h3>Tahmini API maliyeti</h3>
      <label className="row">
        <input
          type="checkbox"
          checked={costOn}
          onChange={(e) => {
            setCostOn(e.target.checked);
            setPref("cost_enabled", e.target.checked ? "1" : "0");
          }}
        />
        Kullanım panelinde tahmini maliyeti göster (aboneliklerde token doğrudan ücret değildir)
      </label>
      {costOn && (
        <>
          <p className="muted">
            Milyon token başına USD:{" "}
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
