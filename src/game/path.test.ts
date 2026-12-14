import { describe, expect, it } from "vitest";
import { findPath, nearestFree } from "./path";
import { blockedTiles, ROOM_H, ROOM_W, STATIONS } from "./room";

describe("findPath", () => {
  it("walks around furniture and never steps on blocked tiles", () => {
    const blocked = blockedTiles();
    const door = STATIONS.find((s) => s.id === "door")!.access;
    const shelf = STATIONS.find((s) => s.id === "bookshelf")!.access;
    const p = findPath(door, shelf, blocked, ROOM_W, ROOM_H);
    expect(p[p.length - 1]).toEqual(shelf);
    expect(p.length).toBe(Math.abs(door.x - shelf.x) + Math.abs(door.y - shelf.y));
    for (const t of p) expect(blocked.has(`${t.x},${t.y}`)).toBe(false);
    for (let i = 1; i < p.length; i++)
      expect(Math.abs(p[i].x - p[i - 1].x) + Math.abs(p[i].y - p[i - 1].y)).toBe(1);
  });

  it("every station access tile is reachable from the door", () => {
    const blocked = blockedTiles();
    const door = STATIONS.find((s) => s.id === "door")!.access;
    for (const s of STATIONS) {
      if (s.id === "door") continue;
      expect(findPath(door, s.access, blocked, ROOM_W, ROOM_H).length, s.id).toBeGreaterThan(0);
    }
  });

  it("returns [] for blocked or same goal", () => {
    const blocked = new Set(["2,2"]);
    expect(findPath({ x: 0, y: 0 }, { x: 2, y: 2 }, blocked, 5, 5)).toEqual([]);
    expect(findPath({ x: 1, y: 1 }, { x: 1, y: 1 }, blocked, 5, 5)).toEqual([]);
  });

  it("nearestFree skips taken tiles", () => {
    const t = nearestFree({ x: 1, y: 1 }, new Set(), new Set(["1,1"]), 5, 5);
    expect(t).not.toEqual({ x: 1, y: 1 });
    expect(Math.abs(t!.x - 1) + Math.abs(t!.y - 1)).toBe(1);
  });
});
