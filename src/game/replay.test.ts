import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { eventsBetween, parseReplay, readReplayOptions } from "./replay";

describe("replay", () => {
  it("parses tolerant and sorted", () => {
    const ev = parseReplay(
      '{"t":2,"kind":"idle","sessionId":"s","projectId":"p"}\nbozuk\n{"t":1,"kind":"prompt","sessionId":"s","projectId":"p"}\n',
    );
    expect(ev.map((e) => e.t)).toEqual([1, 2]);
  });

  it("demo fixture has three projects", () => {
    const ev = parseReplay(readFileSync("tests/fixtures/hook-events/demo.jsonl", "utf8"));
    expect(new Set(ev.map((e) => e.projectId)).size).toBe(3);
    expect(eventsBetween(ev, -1, 1).length).toBe(3);
  });

  it("reads url options", () => {
    expect(readReplayOptions("?replay=demo&freeze=12.5&speed=4")).toEqual({
      name: "demo",
      speed: 4,
      freeze: 12.5,
      hour: null,
    });
    expect(readReplayOptions("?x=1")).toBeNull();
  });
});
