// Room settings (§1.4, §10): archive period, the user's room names and colours, current floor.
import { getPref } from "./prefs";

export type RoomOverride = { name?: string; color?: number; hidden?: boolean };

/** Projects inside a temporary folder (Windows %TEMP%, /tmp): throw-away or test sessions. Their
 *  transcripts stay, they just never get a room. Room ids are lower-case roots with `/`. */
export function isTempRoom(id: string): boolean {
  const p = id.toLowerCase().replace(/\\/g, "/");
  return /\/appdata\/local\/temp\//.test(p) || /^(\/private)?\/(var\/)?tmp\//.test(p);
}

/** Rooms the office shows: not hidden by the user, not in a temporary folder. */
export function shownRoom(id: string): boolean {
  return !roomPrefs.overrides[id]?.hidden && !isTempRoom(id);
}

export const roomPrefs = {
  /** Showing the Archive floor instead of the office. */
  archive: false,
  /** Rooms idle for longer than this many days go down to the Archive floor. */
  days: 14,
  overrides: {} as Record<string, RoomOverride>,
};

export const ARCHIVE_DAYS_DEFAULT = 14;

/** Tolerant parse of the stored overrides JSON (bad entries are skipped). */
export function parseOverrides(raw: string): Record<string, RoomOverride> {
  const out: Record<string, RoomOverride> = {};
  try {
    const v = JSON.parse(raw) as unknown;
    if (!v || typeof v !== "object") return out;
    for (const [id, o] of Object.entries(v as Record<string, unknown>)) {
      if (!o || typeof o !== "object") continue;
      const { name, color, hidden } = o as { name?: unknown; color?: unknown; hidden?: unknown };
      const r: RoomOverride = {};
      if (typeof name === "string" && name.trim()) r.name = name.trim().slice(0, 40);
      if (typeof color === "number" && Number.isInteger(color) && color >= 0 && color <= 0xffffff)
        r.color = color;
      if (hidden === true) r.hidden = true;
      if (r.name || r.color !== undefined || r.hidden) out[id] = r;
    }
  } catch {
    // keep defaults
  }
  return out;
}

export function parseDays(raw: string): number {
  const n = Number.parseInt(raw, 10);
  return Number.isFinite(n) && n >= 1 && n <= 365 ? n : ARCHIVE_DAYS_DEFAULT;
}

export async function loadRoomPrefs() {
  roomPrefs.days = parseDays(await getPref("archive_days", String(ARCHIVE_DAYS_DEFAULT)));
  roomPrefs.overrides = parseOverrides(await getPref("room_overrides", "{}"));
}
