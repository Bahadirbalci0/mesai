import { describe, expect, it } from "vitest";
import type { ToolCategory } from "../types";
import { CharacterSim, COFFEE_AFTER_MS } from "./sim";
import { STATIONS } from "./room";

const acc = (id: string) => STATIONS.find((s) => s.id === id)!.access;
const T0 = 1_000_000;

function setup() {
  const sim = new CharacterSim();
  let t = T0;
  const ev = (kind: string, extra: Record<string, unknown> = {}, sid = "s1", dt = 0) => {
    t += dt;
    sim.apply({ kind, sessionId: sid, projectId: "p", ...extra } as never, t);
  };
  const tool = (category: ToolCategory, summary = "", sid = "s1") =>
    ev("tool_start", { tool: { name: "X", category, summary } }, sid);
  const wait = (ms: number) => {
    t += ms;
    sim.advance(t);
  };
  const at = (sid = "s1") => {
    const c = sim.chars.get(sid)!;
    return { x: c.x, y: c.y };
  };
  return { sim, ev, tool, wait, at };
}

describe("CharacterSim", () => {
  it("enters through the door and sits at its own desk", () => {
    const { sim, ev, wait, at } = setup();
    ev("session_start");
    expect(at()).toEqual(acc("door"));
    wait(10_000);
    expect(at()).toEqual(acc("desk0"));
    expect(sim.chars.get("s1")!.anim).toBe("sit");
  });

  it("read → bookshelf, edit → desk, test → test bench (§13 Faz 4 acceptance)", () => {
    const { sim, ev, tool, wait, at } = setup();
    ev("session_start");
    wait(10_000);
    tool("read", "schema.ts");
    wait(5_000);
    expect(at()).toEqual(acc("bookshelf"));
    expect(sim.chars.get("s1")!.anim).toBe("read");
    ev("tool_ok");
    tool("edit", "schema.ts");
    wait(5_000);
    expect(at()).toEqual(acc("desk0"));
    expect(sim.chars.get("s1")!.anim).toBe("sit_type");
    ev("tool_ok");
    tool("test", "npm test");
    wait(5_000);
    expect(at()).toEqual(acc("testbench"));
    expect(sim.chars.get("s1")!.anim).toBe("press_button");
  });

  it("goes back to the desk after the tool finishes (linger) and exits on session_end", () => {
    const { sim, ev, tool, wait, at } = setup();
    ev("session_start");
    wait(10_000);
    tool("search");
    wait(5_000);
    ev("tool_ok");
    wait(500);
    expect(at()).toEqual(acc("cabinet")); // still lingering
    wait(6_000);
    expect(at()).toEqual(acc("desk0"));
    ev("session_end");
    expect(sim.chars.get("s1")!.mode).toBe("leaving");
    wait(10_000);
    expect(sim.chars.has("s1")).toBe(false);
    expect(sim.traceLog[sim.traceLog.length - 1].text).toBe("kapıdan çıktı");
  });

  it("rapid tool calls: goes only to the latest station, quick repeats stay put", () => {
    const { sim, tool, ev, wait, at } = setup();
    ev("session_start");
    wait(10_000);
    tool("read");
    wait(100);
    tool("search");
    wait(100);
    tool("web");
    wait(6_000);
    expect(at()).toEqual(acc("telescope"));
    const visits = sim.traceLog.filter((e) => e.text === "kitaplık" || e.text === "dosya dolabı");
    expect(visits).toEqual([]);
    ev("tool_ok");
    wait(300);
    tool("web");
    wait(300);
    expect(at()).toEqual(acc("telescope"));
  });

  it("fail → error for a second, then desk", () => {
    const { sim, ev, tool, wait, at } = setup();
    ev("session_start");
    wait(10_000);
    tool("test");
    wait(5_000);
    ev("tool_fail");
    expect(sim.chars.get("s1")!.anim).toBe("error");
    wait(500);
    expect(sim.chars.get("s1")!.anim).toBe("error");
    wait(6_000);
    expect(at()).toEqual(acc("desk0"));
  });

  it("permission_wait raises a hand until the next event", () => {
    const { sim, ev, wait } = setup();
    ev("session_start");
    wait(10_000);
    ev("permission_wait");
    const c = sim.chars.get("s1")!;
    expect(sim.visibleAnim(c)).toBe("raise_hand");
    wait(30_000);
    expect(sim.visibleAnim(c)).toBe("raise_hand");
    ev("tool_start", { tool: { name: "Bash", category: "git", summary: "git push" } });
    expect(c.waiting).toBe(false);
  });

  it("idle for 60 s → coffee; prompt → back to desk", () => {
    const { sim, ev, wait, at } = setup();
    ev("session_start");
    wait(10_000);
    ev("idle");
    wait(COFFEE_AFTER_MS - 1000);
    expect(at()).toEqual(acc("desk0"));
    wait(10_000);
    expect(at()).toEqual(acc("coffee"));
    expect(sim.chars.get("s1")!.anim).toBe("drink");
    ev("prompt");
    wait(10_000);
    expect(at()).toEqual(acc("desk0"));
  });

  it("two sessions get different desks and never share a station tile", () => {
    const { tool, ev, wait, at } = setup();
    ev("session_start", {}, "a");
    ev("session_start", {}, "b");
    wait(10_000);
    expect(at("a")).not.toEqual(at("b"));
    tool("read", "", "a");
    tool("read", "", "b");
    wait(6_000);
    expect(at("a")).toEqual(acc("bookshelf"));
    expect(at("b")).not.toEqual(acc("bookshelf"));
    expect(
      Math.abs(at("b").x - acc("bookshelf").x) + Math.abs(at("b").y - acc("bookshelf").y),
    ).toBe(1);
  });

  it("unknown tools and brand-new MCP servers go to the big screen, without code changes", () => {
    const { tool, ev, wait, at } = setup();
    ev("session_start");
    wait(10_000);
    tool("mcp", "hic-gorulmemis-sunucu");
    wait(6_000);
    expect(at()).toEqual(acc("bigscreen"));
    tool("other", "GelecekAraci");
    wait(6_000);
    expect(at()).toEqual(acc("bigscreen"));
    tool("mcp", "blender");
    wait(6_000);
    expect(at()).toEqual(acc("workshop"));
  });

  it("events for a session never seen before spawn it; subagent events do not move it", () => {
    const { sim, ev, wait, at } = setup();
    ev("tool_start", { tool: { name: "Read", category: "read", summary: "x" } });
    wait(10_000);
    expect(at()).toEqual(acc("bookshelf"));
    ev("tool_start", { agentId: "a1", tool: { name: "Bash", category: "test", summary: "t" } });
    wait(10_000);
    expect(sim.chars.size).toBe(1);
  });

  it("spawnSeated places a running session at its desk instantly", () => {
    const sim = new CharacterSim();
    sim.spawnSeated("x", "p", T0);
    const c = sim.chars.get("x")!;
    expect({ x: c.x, y: c.y }).toEqual(acc("desk0"));
    expect(sim.animating()).toBe(false);
  });
});
