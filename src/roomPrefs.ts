// Room settings (§1.4, §10): archive period, the user's room names and colours, current floor.
import { getPref } from "./prefs";

export type RoomOverride = { name?: string; color?: number };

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
      const { name, color } = o as { name?: unknown; color?: unknown };
      const r: RoomOverride = {};
      if (typeof name === "string" && name.trim()) r.name = name.trim().slice(0, 40);
      if (typeof color === "number" && Number.isInteger(color) && color >= 0 && color <= 0xffffff)
        r.color = color;
      if (r.name || r.color !== undefined) out[id] = r;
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
