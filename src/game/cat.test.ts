import { describe, expect, it } from "vitest";
import { buildingSize, layoutBuilding } from "./building";
import { BASKET, CatSim } from "./cat";
import { CharacterSim, DESKS } from "./sim";

const T0 = 1_000_000;

function office(night = false) {
  const rooms = layoutBuilding([
    { id: "p", name: "p", lastActivity: 2 },
    { id: "q", name: "q", lastActivity: 1 },
  ]);
  const size = buildingSize(rooms.length);
  const sim = new CharacterSim();
  const cat = new CatSim();
  let t = T0;
  const world = () => ({ rooms, chars: sim.list(), w: size.w, h: size.h, night });
  const ev = (kind: string, sid: string, pid = "p", extra: Record<string, unknown> = {}) =>
    sim.apply({ kind, sessionId: sid, projectId: pid, ...extra } as never, t);
  const wait = (ms: number) => {
    t += ms;
    sim.advance(t);
    cat.advance(t, world());
  };
  const tile = () => ({ x: Math.round(cat.x), y: Math.round(cat.y) });
  return { rooms, sim, cat, ev, wait, tile, now: () => t };
}

describe("office cat (§5.7.8)", () => {
  it("hides under the desk of a character in an error streak", () => {
    const o = office();
    o.ev("session_start", "s1");
    o.wait(10_000);
    o.sim.setAlert("s1", "errors", "3 hata", o.now());
    o.wait(30_000);
    const r = o.rooms.find((x) => x.id === "p")!;
    const d = DESKS[o.sim.chars.get("s1")!.desk!];
    expect(o.tile()).toEqual({ x: r.ox + d.x, y: r.oy + d.y });
    expect(o.cat.visibleAnim()).toBe("hide");
    expect(o.cat.mood).toBe("tedirgin");
  });

  it("goes to the character waiting for approval and meows once", () => {
    const o = office();
    let meows = 0;
    o.cat.onMeow = () => meows++;
    o.ev("session_start", "s1", "q");
    o.wait(10_000);
    o.ev("permission_wait", "s1", "q", { text: "git push" });
    o.wait(40_000);
    const r = o.rooms.find((x) => x.id === "q")!;
    const c = o.sim.chars.get("s1")!;
    const d = Math.abs(o.cat.x - (r.ox + c.x)) + Math.abs(o.cat.y - (r.oy + c.y));
    expect(d).toBeLessThanOrEqual(2);
    expect(o.cat.balloon()).toBe("miyav?");
    expect(meows).toBe(1);
    // answered: the cat goes back to its own business
    o.ev("tool_start", "s1", "q", { tool: { name: "Bash", category: "git", summary: "git push" } });
    o.wait(1000);
    expect(o.cat.balloon()).toBeNull();
  });

  it("sleeps in the lobby basket at night when nobody works", () => {
    const o = office(true);
    o.wait(1000);
    o.wait(60_000);
    expect(o.tile()).toEqual(BASKET);
    expect(o.cat.visibleAnim()).toBe("sleep");
  });

  it("jumps on push and purrs when petted", () => {
    const o = office();
    o.wait(1000);
    o.cat.jump(o.now());
    expect(o.cat.visibleAnim()).toBe("jump");
    o.cat.pet(o.now());
    expect(o.cat.balloon()).toBe("mrrr");
    expect(o.cat.pets).toBe(1);
    o.wait(3000);
    expect(o.cat.balloon()).toBeNull();
  });
});
