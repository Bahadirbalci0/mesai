import { describe, expect, it } from "vitest";
import { buildingSize, GAP, layoutBuilding, visibleRooms } from "./building";
import { ROOM_W } from "./room";

const r = (name: string, lastActivity: number) => ({ id: name, name, lastActivity });

describe("building", () => {
  it("puts the most recent room first and wraps rows", () => {
    const p = layoutBuilding([r("a", 1), r("b", 3), r("c", 2), r("d", 0)]);
    expect(p.map((x) => x.name)).toEqual(["b", "c", "a", "d"]);
    expect(p[0].ox).toBe(0);
    expect(p[1].ox).toBe(ROOM_W + GAP);
    expect(p[3].ox).toBe(0);
    expect(p[3].oy).toBeGreaterThan(p[0].oy);
  });

  it("rooms never overlap", () => {
    const p = layoutBuilding(Array.from({ length: 7 }, (_, i) => r(`p${i}`, i)));
    for (const a of p)
      for (const b of p)
        if (a !== b)
          expect(
            a.ox + 10 <= b.ox || b.ox + 10 <= a.ox || a.oy + 8 <= b.oy || b.oy + 8 <= a.oy,
          ).toBe(true);
  });

  it("sizes and archive", () => {
    expect(buildingSize(3).w).toBe(3 * ROOM_W + 2 * GAP);
    const now = 100 * 86_400_000;
    expect(visibleRooms([r("eski", 0), r("yeni", now)], now).map((x) => x.name)).toEqual(["yeni"]);
  });
});
