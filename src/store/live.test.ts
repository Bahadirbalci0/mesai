import { describe, expect, it } from "vitest";
import { CharacterSim } from "../game/sim";
import { liveRows } from "./live";

describe("liveRows", () => {
  it("groups sessions: permission first, then stuck, working, done, idle", () => {
    const sim = new CharacterSim();
    const t0 = 1_000_000;
    const ev = (kind: string, sid: string, extra: Record<string, unknown> = {}, ts = t0) =>
      sim.apply({ kind, sessionId: sid, projectId: "p", ...extra } as never, ts);
    for (const s of ["a", "b", "c", "d", "e"]) ev("session_start", s);
    sim.advance(t0 + 10_000);
    const t = t0 + 10_000;
    ev("tool_start", "a", { tool: { name: "Read", category: "read", summary: "x.ts" } }, t);
    ev("permission_wait", "b", {}, t);
    ev("idle", "c", {}, t);
    sim.setAlert("d", "stuck", "Read 3 dk sürüyor", t);
    const rows = liveRows(sim.list(), t + 1000, () => "oda");
    expect(rows.map((r) => [r.sessionId, r.group])).toEqual([
      ["b", "onay"],
      ["d", "takili"],
      ["a", "calisiyor"],
      ["c", "bitti"],
      ["e", "bosta"],
    ]);
    expect(rows.find((r) => r.sessionId === "a")!.job).toBe("x.ts");
    expect(rows.find((r) => r.sessionId === "d")!.job).toBe("Read 3 dk sürüyor");
  });
});
