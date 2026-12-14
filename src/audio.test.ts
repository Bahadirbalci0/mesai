import { describe, expect, it } from "vitest";
import {
  DEFAULT_SOUND_PREFS,
  inQuietHours,
  packFor,
  shouldPlay,
  SOUND_EVENTS,
  type SoundEvent,
} from "./audio";

const at = (h: number, m = 0) => new Date(2026, 11, 15, h, m, 0, 0);
const all = { ...DEFAULT_SOUND_PREFS, enabled: [...SOUND_EVENTS] };

describe("sound rules (§5.7.11)", () => {
  it("by default only the permission sound is on", () => {
    const last = new Map<SoundEvent, number>();
    const played = SOUND_EVENTS.filter((e) => shouldPlay(e, DEFAULT_SOUND_PREFS, at(14), last));
    expect(played).toEqual(["permission"]);
  });

  it("during quiet hours only the permission sound plays (§13 Faz 9 acceptance)", () => {
    for (const d of [at(23, 30), at(2), at(7, 59)]) {
      expect(inQuietHours(all, d)).toBe(true);
      const played = SOUND_EVENTS.filter((e) => shouldPlay(e, all, d, new Map()));
      expect(played).toEqual(["permission"]);
    }
    // outside quiet hours everything enabled plays
    expect(SOUND_EVENTS.filter((e) => shouldPlay(e, all, at(8), new Map()))).toHaveLength(12);
    // a range inside one day, and equal ends = off
    expect(inQuietHours({ quietFrom: "12:00", quietTo: "13:00" }, at(12, 30))).toBe(true);
    expect(inQuietHours({ quietFrom: "12:00", quietTo: "13:00" }, at(13))).toBe(false);
    expect(inQuietHours({ quietFrom: "00:00", quietTo: "00:00" }, at(3))).toBe(false);
  });

  it("the same sound does not repeat within 300 ms; volume 0 is silent", () => {
    const last = new Map<SoundEvent, number>([["commit", at(14).getTime()]]);
    expect(shouldPlay("commit", all, new Date(at(14).getTime() + 299), last)).toBe(false);
    expect(shouldPlay("commit", all, new Date(at(14).getTime() + 300), last)).toBe(true);
    expect(shouldPlay("push", all, new Date(at(14).getTime() + 10), last)).toBe(true);
    expect(shouldPlay("permission", { ...all, volume: 0 }, at(14), new Map())).toBe(false);
  });

  it("a room can have its own pack", () => {
    const p = { ...all, pack: "klasik", roomPacks: { ev3d: "retro" } };
    expect(packFor(p, "ev3d")).toBe("retro");
    expect(packFor(p, "other")).toBe("klasik");
  });
});
