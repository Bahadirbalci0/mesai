// Sound packs (§5.7.11). Built-in packs are WAV files from scripts/gen_sounds.py; a user pack
// lives in the app data folder. A missing file plays nothing. Defaults: only "onay bekliyor".
import { inTauri, invoke } from "./bridge";
import { getPref, setPref } from "./prefs";

export const SOUND_EVENTS = [
  "tool_start",
  "tool_ok",
  "tool_fail",
  "permission",
  "done",
  "commit",
  "push",
  "subagent_in",
  "subagent_out",
  "achievement",
  "phase_done",
  "cat",
] as const;
export type SoundEvent = (typeof SOUND_EVENTS)[number];

export const SOUND_LABELS: Record<SoundEvent, string> = {
  tool_start: "Araç başladı",
  tool_ok: "Araç bitti",
  tool_fail: "Araç hatası",
  permission: "Onay bekliyor",
  done: "Tur bitti",
  commit: "Commit",
  push: "Push",
  subagent_in: "Alt ajan geldi",
  subagent_out: "Alt ajan gitti",
  achievement: "Rozet",
  phase_done: "Faz tamam",
  cat: "Kedi",
};

export const BUILTIN_PACKS: Record<string, string> = {
  klasik: "Klasik 8-bit",
  yumusak: "Yumuşak",
  retro: "Retro ofis",
  sessiz: "Sessiz",
};

const builtin = import.meta.glob("./assets/sounds/*/*.{wav,ogg,mp3}", {
  eager: true,
  query: "?url",
  import: "default",
}) as Record<string, string>;

/** pack → event → url */
const urls = new Map<string, Partial<Record<SoundEvent, string>>>();
for (const [path, url] of Object.entries(builtin)) {
  const m = /sounds\/([^/]+)\/([a-z_]+)\.\w+$/.exec(path);
  if (!m) continue;
  const p = urls.get(m[1]) ?? {};
  p[m[2] as SoundEvent] = url;
  urls.set(m[1], p);
}

export type SoundPrefs = {
  pack: string;
  /** Room → pack (overrides `pack`). */
  roomPacks: Record<string, string>;
  /** 0..100 */
  volume: number;
  enabled: SoundEvent[];
  /** Quiet hours "HH:MM"; equal = off. */
  quietFrom: string;
  quietTo: string;
};

export const DEFAULT_SOUND_PREFS: SoundPrefs = {
  pack: "klasik",
  roomPacks: {},
  volume: 70,
  enabled: ["permission"],
  quietFrom: "23:00",
  quietTo: "08:00",
};

const minutes = (hhmm: string) => {
  const [h, m] = hhmm.split(":").map(Number);
  return (h || 0) * 60 + (m || 0);
};

/** Inside quiet hours (the range may wrap past midnight)? */
export function inQuietHours(p: Pick<SoundPrefs, "quietFrom" | "quietTo">, d: Date): boolean {
  const a = minutes(p.quietFrom);
  const b = minutes(p.quietTo);
  if (a === b) return false;
  const t = d.getHours() * 60 + d.getMinutes();
  return a < b ? t >= a && t < b : t >= a || t < b;
}

export const REPEAT_MS = 300;

/** Pure decision: should `ev` play now? (quiet hours: only the permission sound; no repeat < 300 ms) */
export function shouldPlay(
  ev: SoundEvent,
  p: SoundPrefs,
  now: Date,
  last: Map<SoundEvent, number>,
): boolean {
  if (p.volume <= 0 || !p.enabled.includes(ev)) return false;
  if (ev !== "permission" && inQuietHours(p, now)) return false;
  const prev = last.get(ev);
  if (prev !== undefined && now.getTime() - prev < REPEAT_MS) return false;
  return true;
}

export function packFor(p: SoundPrefs, projectId?: string): string {
  return (projectId && p.roomPacks[projectId]) || p.pack;
}

let prefs: SoundPrefs = { ...DEFAULT_SOUND_PREFS };
const last = new Map<SoundEvent, number>();
const cache = new Map<string, HTMLAudioElement>();

export async function loadSoundPrefs(): Promise<SoundPrefs> {
  const raw = await getPref("ui_sound_prefs", "");
  try {
    prefs = { ...DEFAULT_SOUND_PREFS, ...(raw ? (JSON.parse(raw) as Partial<SoundPrefs>) : {}) };
  } catch {
    prefs = { ...DEFAULT_SOUND_PREFS };
  }
  await loadUserPacks();
  return prefs;
}
if (typeof localStorage !== "undefined") void loadSoundPrefs();

export function soundPrefs(): SoundPrefs {
  return prefs;
}

export function saveSoundPrefs(p: SoundPrefs) {
  prefs = p;
  setPref("ui_sound_prefs", JSON.stringify(p));
}

/** Packs to choose from: built-in + user packs. */
export function packNames(): Record<string, string> {
  const out: Record<string, string> = { ...BUILTIN_PACKS };
  for (const k of urls.keys()) if (!(k in out)) out[k] = k;
  return out;
}

async function loadUserPacks() {
  if (!inTauri) return;
  try {
    const packs =
      await invoke<{ name: string; files: { event: string; mime: string; b64: string }[] }[]>(
        "sound_packs_list",
      );
    for (const p of packs) {
      const m: Partial<Record<SoundEvent, string>> = {};
      for (const f of p.files) m[f.event as SoundEvent] = `data:${f.mime};base64,${f.b64}`;
      urls.set(p.name, m);
    }
  } catch {
    // no user packs
  }
}

/** Add a user pack from files named after events (permission.ogg, commit.wav …). */
export async function addSoundPack(name: string, files: File[]): Promise<number> {
  const items: { event: string; ext: string; b64: string }[] = [];
  for (const f of files) {
    const m = /^([a-z_]+)\.(wav|ogg|mp3)$/i.exec(f.name);
    if (!m || !SOUND_EVENTS.includes(m[1].toLowerCase() as SoundEvent)) continue;
    const buf = new Uint8Array(await f.arrayBuffer());
    let s = "";
    for (let i = 0; i < buf.length; i += 0x8000)
      s += String.fromCharCode(...buf.subarray(i, i + 0x8000));
    items.push({ event: m[1].toLowerCase(), ext: m[2].toLowerCase(), b64: btoa(s) });
  }
  if (!items.length) return 0;
  await invoke("sound_pack_add", { name, files: items });
  await loadUserPacks();
  return items.length;
}

export function playSound(ev: SoundEvent, projectId?: string) {
  const now = new Date();
  if (!shouldPlay(ev, prefs, now, last)) return;
  last.set(ev, now.getTime());
  const url = urls.get(packFor(prefs, projectId))?.[ev];
  if (!url) return; // missing file: silence
  let a = cache.get(url);
  if (!a) {
    a = new Audio(url);
    cache.set(url, a);
  }
  const node = a.cloneNode() as HTMLAudioElement;
  node.volume = Math.max(0, Math.min(1, prefs.volume / 100));
  void node.play().catch(() => {});
}
