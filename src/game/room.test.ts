import { describe, expect, it } from "vitest";
import { blockedTiles, ROOM_H, ROOM_W, STATIONS, stationFor } from "./room";

describe("room", () => {
  it("stations fit inside the room and do not overlap", () => {
    const seen = new Set<string>();
    for (const s of STATIONS) {
      expect(s.x >= 0 && s.y >= 0 && s.x + s.w <= ROOM_W && s.y + s.h <= ROOM_H).toBe(true);
      for (let dx = 0; dx < s.w; dx++)
        for (let dy = 0; dy < s.h; dy++) {
          const k = `${s.x + dx},${s.y + dy}`;
          expect(seen.has(k)).toBe(false);
          seen.add(k);
        }
    }
  });

  it("access tiles are walkable", () => {
    const blocked = blockedTiles();
    for (const s of STATIONS) expect(blocked.has(`${s.access.x},${s.access.y}`)).toBe(false);
  });

  it("maps categories to stations, unknown MCP to the big screen", () => {
    expect(stationFor("read").id).toBe("bookshelf");
    expect(stationFor("test").id).toBe("testbench");
    expect(stationFor("mcp", "blender").id).toBe("workshop");
    expect(stationFor("mcp", "hic-gorulmemis").id).toBe("bigscreen");
    expect(stationFor("other").id).toBe("bigscreen");
    expect(stationFor("skill").id).toBe("skillshelf");
  });
});
