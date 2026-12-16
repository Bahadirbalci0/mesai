import { describe, expect, it } from "vitest";
import type { ToolCategory } from "../types";
import {
  BALLOON_FULL_MS,
  CHAT_RANGE,
  CHATTER,
  CharacterSim,
  COFFEE_AFTER_MS,
  LOBBY_AFTER_MS,
} from "./sim";
import { LOBBY_H, lobbyBlocked, lobbySeats } from "./building";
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

  it("events for a session never seen before spawn it; subagent events move only the subagent", () => {
    const { sim, ev, wait, at } = setup();
    ev("tool_start", { tool: { name: "Read", category: "read", summary: "x" } });
    wait(10_000);
    expect(at()).toEqual(acc("bookshelf"));
    ev("tool_start", { agentId: "a1", tool: { name: "Bash", category: "test", summary: "t" } });
    wait(10_000);
    expect(at()).toEqual(acc("bookshelf"));
    expect([...sim.chars.keys()].filter((k) => k.includes("#"))).toHaveLength(1);
  });

  it("spawnSeated places a running session at its desk instantly", () => {
    const sim = new CharacterSim();
    sim.spawnSeated("x", "p", T0);
    const c = sim.chars.get("x")!;
    expect({ x: c.x, y: c.y }).toEqual(acc("desk0"));
    expect(sim.animating()).toBe(false);
  });

  it("does not hang when a deadline is overdue while waiting for permission", () => {
    const { sim, ev, wait } = setup();
    ev("session_start");
    wait(10_000);
    ev("idle");
    ev("permission_wait");
    wait(COFFEE_AFTER_MS * 3); // coffee deadline passes while the hand is raised
    expect(sim.visibleAnim(sim.chars.get("s1")!)).toBe("raise_hand");
  });

  it("balloons: text for 3 s then icon only; permission and alerts stay", () => {
    const { sim, tool, ev, wait } = setup();
    ev("session_start");
    wait(10_000);
    tool("test", "npm test");
    const c = sim.chars.get("s1")!;
    expect(sim.balloonOf(c)).toMatchObject({ icon: "test", text: "npm test", full: true });
    wait(3_100);
    expect(sim.balloonOf(c)!.full).toBe(false);
    ev("permission_wait", { tool: { name: "Bash", category: "git", summary: "git push" } });
    wait(60_000);
    expect(sim.balloonOf(c)).toMatchObject({ icon: "hand", full: true, pulse: true });
    sim.setAlert("s1", "stuck", "Read 3 dk sürüyor", sim.now);
    expect(sim.balloonOf(c)).toMatchObject({ icon: "question", full: true });
    sim.setAlert("s1", "clear", "", sim.now);
    expect(sim.balloonOf(c)!.icon).toBe("hand");
  });

  it("answered permission drops the sticky balloon", () => {
    const sim = new CharacterSim();
    const t0 = 1_000_000;
    const ev = (kind: string, extra: Record<string, unknown>, ts: number) =>
      sim.apply({ kind, sessionId: "p1", projectId: "p", ...extra } as never, ts);
    ev("session_start", {}, t0);
    ev(
      "permission_wait",
      { tool: { name: "Bash", category: "git", summary: "git push" } },
      t0 + 1000,
    );
    const c = sim.chars.get("p1")!;
    expect(sim.balloonOf(c)).toMatchObject({ icon: "hand", text: "Onay: git push", pulse: true });
    ev("tool_ok", { tool: { name: "Bash", category: "git", summary: "git push" } }, t0 + 5000);
    expect(c.waiting).toBe(false);
    expect(sim.balloonOf(c)).toMatchObject({ text: "git push", sticky: false, pulse: false });
    expect(c.job).toBe("git push");
    sim.advance(t0 + 5000 + BALLOON_FULL_MS + 10);
    expect(sim.balloonOf(c)?.full).toBe(false);
  });

  it("subagents: own small characters next to the boss, report sheet, nested parent", () => {
    const sim = new CharacterSim();
    const t0 = 1_000_000;
    const ev = (kind: string, extra: Record<string, unknown>, ts: number) =>
      sim.apply({ kind, sessionId: "b", projectId: "p", ...extra } as never, ts);
    ev("session_start", {}, t0);
    ev("subagent_start", { agentId: "v", agentType: "visual-qa" }, t0 + 1000);
    ev("subagent_start", { agentId: "d", agentType: "data-qa" }, t0 + 1100);
    ev("subagent_start", { agentId: "e", agentType: "Explore" }, t0 + 1200);
    ev("subagent_start", { agentId: "g", agentType: "gp", parentAgentId: "e" }, t0 + 1300);
    sim.advance(t0 + 8000);
    const subs = sim.subagentsOf("b");
    expect(subs.map((c) => c.agentType).sort()).toEqual(["Explore", "data-qa", "gp", "visual-qa"]);
    expect(sim.chars.get("b#g")!.parentId).toBe("b#e");
    expect(sim.chars.get("b#v")!.parentId).toBe("b");
    // four different tiles, none on the boss
    const tiles = new Set([...subs, sim.chars.get("b")!].map((c) => `${c.x},${c.y}`));
    expect(tiles.size).toBe(5);
    // a subagent's tool goes to its own character, the boss stays
    const boss = sim.chars.get("b")!;
    const bx = boss.x;
    ev(
      "tool_start",
      { agentId: "v", tool: { name: "Read", category: "read", summary: "a.png" } },
      t0 + 9000,
    );
    sim.advance(t0 + 14_000);
    expect(sim.chars.get("b#v")!.place).toBe("kitaplık");
    expect(boss.x).toBe(bx);
    // stop → report sheet for 10 s, walks out
    ev("subagent_stop", { agentId: "v", text: "tamam" }, t0 + 15_000);
    expect(sim.papers.map((p) => [p.agentType, p.text])).toEqual([["visual-qa", "tamam"]]);
    sim.advance(t0 + 26_000);
    expect(sim.papers).toEqual([]);
    expect(sim.chars.has("b#v")).toBe(false);
    expect(sim.teams.get("b")!.find((r) => r.agentId === "v")!.end).toBe(t0 + 15_000);
    // end of turn: remaining subagents leave
    ev("idle", {}, t0 + 30_000);
    sim.advance(t0 + 45_000);
    expect(sim.subagentsOf("b")).toEqual([]);
    expect(sim.chars.has("b")).toBe(true);
  });
});

describe("idle life (§5.7.9)", () => {
  const SECRETS = [
    "gizli-anahtar-123",
    "rm -rf /tmp/proje",
    "müşteri listesi.xlsx",
    "def secret()",
  ];

  function office() {
    const s = setup();
    // two sessions in one room, with real content in prompts and tool summaries
    for (const sid of ["a", "b"]) {
      s.ev("session_start", {}, sid);
      s.ev("prompt", { text: SECRETS[0] }, sid);
      s.ev("tool_start", { tool: { name: "Bash", category: "shell", summary: SECRETS[1] } }, sid);
      s.ev("tool_ok", { tool: { name: "Bash", category: "shell", summary: SECRETS[1] } }, sid);
      s.ev("tool_start", { tool: { name: "Read", category: "read", summary: SECRETS[2] } }, sid);
      s.ev("tool_ok", { tool: { name: "Read", category: "read", summary: SECRETS[2] } }, sid);
      s.ev("idle", { text: SECRETS[3] }, sid);
    }
    return s;
  }

  it("idle characters stroll, meet and chat only with icons and fixed phrases", () => {
    const { sim, wait } = office();
    const allowed = new Set([...CHATTER.phrases, ...CHATTER.replies]);
    let chats = 0;
    for (let i = 0; i < 600; i++) {
      wait(500);
      for (const c of sim.list()) {
        const b = sim.balloonOf(c);
        for (const s of SECRETS) expect(b?.text ?? "").not.toContain(s);
        if (c.mode === "chat") {
          chats++;
          expect(allowed.has(b!.text)).toBe(true);
          expect(CHATTER.icons).toContain(b!.icon);
          const o = sim.chars.get(c.chatWith!)!;
          expect(o.mode).toBe("chat");
          expect(Math.abs(o.x - c.x) + Math.abs(o.y - c.y)).toBeLessThanOrEqual(CHAT_RANGE);
        }
      }
    }
    expect(chats).toBeGreaterThan(0);
    // they also moved around the room, not only to the coffee machine
    expect(sim.traceLog.some((t) => t.text === "odada dolaşıyor")).toBe(true);
  });

  it("a new event ends the chat and the character hurries back to work", () => {
    const { sim, ev, wait } = office();
    let n = 0;
    while (sim.chars.get("a")!.mode !== "chat" && n++ < 2000) wait(100);
    expect(sim.chars.get("a")!.mode).toBe("chat");
    ev("prompt", {}, "a");
    const a = sim.chars.get("a")!;
    expect(a.fast).toBe(true);
    expect(sim.chars.get("b")!.mode).not.toBe("chat");
    wait(6000);
    expect(a.mode).toBe("desk");
    expect(a.fast).toBe(false);
  });
});

describe("lobby break", () => {
  const withLobby = () => {
    const s = setup();
    s.sim.setLobby({
      w: 40,
      h: LOBBY_H,
      blocked: lobbyBlocked(40),
      seats: lobbySeats(40),
      entry: new Map([["p", { x: 13, y: LOBBY_H - 1 }]]),
    });
    return s;
  };

  it("an idle agent goes from the coffee machine down to a lobby seat", () => {
    const { sim, ev, wait } = withLobby();
    ev("session_start");
    wait(10_000);
    ev("idle");
    wait(COFFEE_AFTER_MS + 10_000);
    expect(sim.chars.get("s1")!.mode).toBe("coffee");
    expect(sim.chars.get("s1")!.lobby).toBe(false);
    wait(LOBBY_AFTER_MS + 20_000);
    const c = sim.chars.get("s1")!;
    expect(c.lobby).toBe(true);
    expect(c.mode).toBe("lounge");
    const seat = lobbySeats(40).find(
      (s) => (s.onto ?? s.access).x === c.x && (s.onto ?? s.access).y === c.y,
    );
    expect(seat).toBeDefined();
    expect(c.anim).toBe(seat!.anim);
  });

  it("new work calls it back to the room, and a permission request brings it to its desk", () => {
    const { sim, ev, tool, wait, at } = withLobby();
    ev("session_start");
    wait(10_000);
    ev("idle");
    wait(COFFEE_AFTER_MS + LOBBY_AFTER_MS + 30_000);
    expect(sim.chars.get("s1")!.lobby).toBe(true);
    tool("read");
    wait(20_000);
    expect(sim.chars.get("s1")!.lobby).toBe(false);
    expect(at()).toEqual(acc("bookshelf"));

    ev("idle");
    wait(COFFEE_AFTER_MS + LOBBY_AFTER_MS + 30_000);
    expect(sim.chars.get("s1")!.lobby).toBe(true);
    ev("permission_wait", { tool: { name: "Bash", category: "bash", summary: "git push" } });
    wait(20_000);
    expect(sim.chars.get("s1")!.lobby).toBe(false);
    expect(at()).toEqual(acc("desk0"));
    expect(sim.chars.get("s1")!.waiting).toBe(true);
  });

  it("an agent that ends its session in the lobby leaves from there", () => {
    const { sim, ev, wait } = withLobby();
    ev("session_start");
    wait(10_000);
    ev("idle");
    wait(COFFEE_AFTER_MS + LOBBY_AFTER_MS + 30_000);
    ev("session_end");
    wait(20_000);
    const c = sim.chars.get("s1");
    expect(!c || c.gone).toBe(true);
  });

  it("agents from different rooms share the lobby without sharing a seat", () => {
    const s = setup();
    s.sim.setLobby({
      w: 40,
      h: LOBBY_H,
      blocked: lobbyBlocked(40),
      seats: lobbySeats(40),
      entry: new Map([
        ["p", { x: 13, y: LOBBY_H - 1 }],
        ["q", { x: 33, y: LOBBY_H - 1 }],
      ]),
    });
    const evq = (kind: string, sid: string, projectId: string) =>
      s.sim.apply({ kind, sessionId: sid, projectId } as never, s.sim.now);
    for (const [sid, pid] of [
      ["a", "p"],
      ["b", "p"],
      ["c", "q"],
    ]) {
      evq("session_start", sid, pid);
    }
    s.wait(10_000);
    for (const [sid, pid] of [
      ["a", "p"],
      ["b", "p"],
      ["c", "q"],
    ])
      evq("idle", sid, pid);
    s.wait(COFFEE_AFTER_MS + LOBBY_AFTER_MS + 40_000);
    const cs = ["a", "b", "c"].map((id) => s.sim.chars.get(id)!);
    expect(cs.every((c) => c.lobby)).toBe(true);
    const spots = new Set(cs.map((c) => `${Math.round(c.x)},${Math.round(c.y)}`));
    expect(spots.size).toBe(3);
  });
});
