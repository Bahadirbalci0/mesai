// Character simulation (§5.4): one character per main session, pure logic, no Pixi.
// Time is explicit (ms) so replay/freeze frames are deterministic.
import { lang, tr } from "../i18n";
import chatterEn from "./chatter.en.json";
import chatter from "./chatter.tr.json";
import type { AgentEvent, ToolCategory } from "../types";
import { findPath, key, nearestFree, type Tile } from "./path";
import type { LobbySeat } from "./building";
import type { IconName } from "./pixelFont";
import {
  blockedTiles,
  ROOM_CENTER,
  ROOM_H,
  ROOM_W,
  STATIONS,
  stationFor,
  type Station,
} from "./room";

export type Dir = "NE" | "NW" | "SE" | "SW";
export type Anim =
  | "idle"
  | "walk"
  | "sit"
  | "sit_type"
  | "read"
  | "search"
  | "press_button"
  | "look"
  | "write_board"
  | "raise_hand"
  | "error"
  | "drink"
  | "wave"
  | "cheer";

export type Balloon = { icon: IconName; text: string; since: number; sticky: boolean };
export type AlertKind = "stuck" | "errors";

/** Seconds a balloon shows its text before shrinking to the icon (§5.5). */
export const BALLOON_FULL_MS = 3000;

export function iconFor(category: ToolCategory): IconName {
  const m: Partial<Record<ToolCategory, IconName>> = {
    read: "read",
    search: "search",
    edit: "edit",
    shell: "shell",
    test: "test",
    git: "git",
    install: "install",
    web: "web",
    mcp: "mcp",
    agent: "agent",
    skill: "skill",
    task: "task",
  };
  return m[category] ?? "other";
}

type Mode =
  | "walking"
  | "working"
  | "desk"
  | "error"
  | "coffee"
  | "wander"
  | "chat"
  | "leaving"
  /** Going down to the lobby / sitting there / walking back up to the room. */
  | "toLobby"
  | "lounge"
  | "toRoom";

/** Modes of a character with nothing to do (§5.7.9): they may wander and chat. */
const IDLE_MODES: ReadonlySet<Mode> = new Set<Mode>([
  "coffee",
  "wander",
  "chat",
  "toLobby",
  "lounge",
]);

type Arrive = {
  mode: Mode;
  anim: Anim;
  place: string;
  face: Tile | null;
  /** Last step onto a furniture tile (a lobby sofa) that paths otherwise avoid. */
  onto?: Tile | null;
};

/** The lobby as the characters see it (set by the scene; null: no lobby, e.g. tests). */
export type LobbyWorld = {
  w: number;
  h: number;
  blocked: ReadonlySet<string>;
  seats: LobbySeat[];
  /** Lobby tile where a room's characters come out (its door side). */
  entry: Map<string, Tile>;
};

export type Character = {
  /** Map key: the session id for a main character, `${sessionId}#${agentId}` for a subagent. */
  id: string;
  sessionId: string;
  /** Subagent (§5.4): small character with an agent_type label, standing by its parent. */
  agentId: string | null;
  agentType: string;
  /** Map key of the parent (boss) character; null for main characters. */
  parentId: string | null;
  /** Arrival order among the session's subagents (name tags alternate height by it). */
  slot: number;
  projectId: string;
  /** Continuous tile position inside the room, or in the lobby while `lobby` is set. */
  x: number;
  y: number;
  lobby: boolean;
  /** Where to go once back in the room (the job that called the character back). */
  back: { target: Tile; arrive: Arrive; own: boolean } | null;
  /** Idle break moves to the lobby at this time. */
  lobbyAt: number | null;
  dir: Dir;
  anim: Anim;
  mode: Mode;
  path: Tile[];
  /** What happens on arrival. */
  arrive: Arrive | null;
  /** Station / place name the character is at or heading to (Turkish label). */
  place: string;
  desk: number | null;
  waiting: boolean;
  toolDone: boolean;
  until: number | null;
  idleSince: number | null;
  gone: boolean;
  balloon: Balloon | null;
  alert: { kind: AlertKind; text: string; since: number } | null;
  /** When the current activity started (for "waiting for 3 min"). */
  since: number;
  /** Short description of the current job (tool summary, "düşünüyor"…). */
  job: string;
  /** Last Stop (finished turn), for the "Bitti" group. */
  doneAt: number | null;
  /** Last tool failure, for the "Takılı / hata" group. */
  failAt: number | null;
  /** Context bin (§5.7.6): compaction running / last finished (bin shows empty after it). */
  compacting: boolean;
  compactedAt: number | null;
  /** Push celebration (§5.7.5): both arms up until this time. */
  cheerUntil: number | null;
  /** Idle life (§5.7.9): next stroll, current chat partner, chat end, last chat, hurry back. */
  wanderAt: number | null;
  chatWith: string | null;
  chatUntil: number | null;
  lastChat: number;
  fast: boolean;
};

export const CHAT_RANGE = 3;
export const CHAT_COOLDOWN_MS = 20_000;
export const CHATTER = chatter as { icons: IconName[]; phrases: string[]; replies: string[] };

/** Deterministic pseudo-random in [0, 1) from a string (same replay → same office life). */
export function rand(seed: string): number {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) h = Math.imul(h ^ seed.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}

/** Tile the context bin of desk `i` stands on (right of the desk), in room coordinates. */
export function binTile(desk: number | null): Tile | null {
  if (desk === null) return null;
  const d = DESKS[desk];
  return d ? { x: d.x + 1, y: d.y } : null;
}

/** One subagent run, for the boss's "Ekip" section (§5.7.12). */
export type TeamEntry = {
  id: string;
  agentId: string;
  agentType: string;
  parentId: string;
  start: number;
  end: number | null;
};

/** Report sheet a finished subagent leaves on the boss's desk (§5.4): visible 10 s. */
export type Paper = {
  id: string;
  sessionId: string;
  projectId: string;
  x: number;
  y: number;
  agentType: string;
  text: string;
  until: number;
};
export const PAPER_MS = 10_000;

export type TraceEntry = { ts: number; sessionId: string; projectId: string; text: string };

type Ev = Pick<AgentEvent, "kind" | "sessionId" | "projectId"> &
  Partial<Pick<AgentEvent, "agentId" | "agentType" | "tool" | "text">> & {
    /** Parent subagent for nested runs, when the source knows it (replay fixtures). */
    parentAgentId?: string;
  };

const SPEED = 4; // tiles per second
const STEP_MS = 50;
export const LINGER_MS = 1500;
export const ERROR_MS = 1000;
export const COFFEE_AFTER_MS = 60_000;
/** After this much more idle time at the coffee machine the agent goes down to the lobby. */
export const LOBBY_AFTER_MS = 60_000;
const DOOR = STATIONS.find((s) => s.kind === "door")!;
export const DESKS = STATIONS.filter((s) => s.kind === "desk");
const COFFEE = STATIONS.find((s) => s.kind === "coffee")!;
const WHITEBOARD = STATIONS.find((s) => s.id === "whiteboard")!;
const BLOCKED = blockedTiles();

export const PLACE: Record<string, string> = {
  desk: "masa",
  bookshelf: "kitaplık",
  cabinet: "dosya dolabı",
  testbench: "test tezgâhı",
  server: "sunucu rafı",
  telescope: "teleskop",
  workshop: "atölye",
  bigscreen: "büyük ekran",
  skillshelf: "el kitapları rafı",
  whiteboard: "beyaz tahta",
  coffee: "kahve makinesi",
  door: "kapı",
};

export function animFor(category: ToolCategory): Anim {
  switch (category) {
    case "edit":
      return "sit_type";
    case "read":
    case "skill":
      return "read";
    case "search":
      return "search";
    case "test":
    case "shell":
    case "install":
    case "git":
      return "press_button";
    case "task":
      return "write_board";
    default:
      return "look"; // web, mcp, agent, other
  }
}

/** Animations that change over time (need a running frame loop). */
export const ANIMATED: ReadonlySet<Anim> = new Set<Anim>([
  "walk",
  "sit_type",
  "read",
  "search",
  "press_button",
  "look",
  "write_board",
  "raise_hand",
  "error",
  "drink",
  "wave",
  "cheer",
]);

function dirOf(dx: number, dy: number): Dir | null {
  if (dx > 0) return "SE";
  if (dx < 0) return "NW";
  if (dy > 0) return "SW";
  if (dy < 0) return "NE";
  return null;
}

/** Tile of the station nearest to its access tile (what the character faces). */
function faceTile(s: Station): Tile {
  let best = { x: s.x, y: s.y };
  let bd = Infinity;
  for (let dx = 0; dx < s.w; dx++)
    for (let dy = 0; dy < s.h; dy++) {
      const d = Math.abs(s.x + dx - s.access.x) + Math.abs(s.y + dy - s.access.y);
      if (d < bd) {
        bd = d;
        best = { x: s.x + dx, y: s.y + dy };
      }
    }
  return best;
}

export class CharacterSim {
  readonly chars = new Map<string, Character>();
  readonly teams = new Map<string, TeamEntry[]>();
  papers: Paper[] = [];
  private t = 0;
  private trace: TraceEntry[] = [];
  onTrace: ((e: TraceEntry) => void) | null = null;
  overrides?: Record<string, string>;
  private lobbyWorld: LobbyWorld | null = null;

  /** The scene tells the simulation where the lobby is (null: idle agents stay in their room). */
  setLobby(l: LobbyWorld | null) {
    this.lobbyWorld = l;
    if (l) return;
    // no lobby any more: whoever is down there is back in the room at the door
    for (const c of this.chars.values())
      if (c.lobby) {
        c.lobby = false;
        c.x = DOOR.x;
        c.y = DOOR.y;
        c.path = [];
        this.goDesk(c, "sit");
      }
  }

  get now() {
    return this.t;
  }

  get traceLog(): readonly TraceEntry[] {
    return this.trace;
  }

  list(): Character[] {
    return [...this.chars.values()];
  }

  // ---------- events ----------

  apply(e: Ev, ts: number) {
    this.sync(ts);
    if (e.agentId) {
      this.applySub(e);
      return;
    }
    if (e.kind === "session_end") {
      const c = this.chars.get(e.sessionId);
      if (c && c.mode !== "leaving") {
        for (const o of this.chars.values())
          if (o.agentId && o.sessionId === c.sessionId && o.mode !== "leaving") this.leave(o);
        this.leave(c);
      }
      return;
    }
    const c = this.ensure(e);
    if (c.mode === "leaving") return;
    this.handle(c, e);
  }

  /** Subagent events (§5.4): start → small character walks in next to its parent; its own tool
   * events move it; stop → leaves a report sheet on the boss's desk and walks out. */
  private applySub(e: Ev) {
    const boss = this.ensure(e);
    if (boss.mode === "leaving") return;
    const id = `${e.sessionId}#${e.agentId}`;
    const team = this.teams.get(e.sessionId) ?? [];
    this.teams.set(e.sessionId, team);
    if (e.kind === "subagent_stop") {
      const run = team.find((r) => r.id === id && r.end === null);
      if (run) run.end = this.t;
      const c = this.chars.get(id);
      if (!c || c.mode === "leaving") return;
      const home = this.homeTile(boss);
      const desk = boss.desk !== null ? faceTile(DESKS[boss.desk]) : home;
      this.papers.push({
        id,
        sessionId: e.sessionId,
        projectId: c.projectId,
        x: desk.x,
        y: desk.y,
        agentType: c.agentType,
        text: e.text ?? "",
        until: this.t + PAPER_MS,
      });
      this.log(c, tr("rapor bıraktı"));
      this.leave(c);
      return;
    }
    let c = this.chars.get(id);
    if (!c || c.mode === "leaving") {
      const parentKey = e.parentAgentId ? `${e.sessionId}#${e.parentAgentId}` : e.sessionId;
      const parentId = this.chars.has(parentKey) ? parentKey : e.sessionId;
      c = this.create(id, e.sessionId, boss.projectId, {
        agentId: e.agentId!,
        agentType: e.agentType || e.agentId!.slice(0, 8),
        parentId,
      });
      team.push({
        id,
        agentId: e.agentId!,
        agentType: c.agentType,
        parentId,
        start: this.t,
        end: null,
      });
      this.log(c, tr("kapıdan girdi"));
      this.goDesk(c, "idle");
    }
    if (e.kind === "subagent_start" || e.kind === "session_start") return;
    this.handle(c, e);
  }

  private handle(c: Character, e: Ev) {
    // a real event ends idle life: stop chatting and hurry back (§5.7.9)
    if (
      IDLE_MODES.has(c.mode) ||
      (c.mode === "walking" && c.arrive && IDLE_MODES.has(c.arrive.mode))
    ) {
      this.endChat(c);
      c.wanderAt = null;
      c.fast = true;
    }
    if (c.waiting && e.kind !== "permission_wait" && e.kind !== "notification") {
      // permission answered: the sticky "Onay: …" balloon turns into a normal one and shrinks
      c.waiting = false;
      if (c.balloon?.sticky) {
        const text = c.balloon.text.replace(/^Onay: /, "");
        c.balloon = { ...c.balloon, text, sticky: false, since: this.t };
        c.job = text;
      }
    }
    if (e.kind !== "notification") {
      c.doneAt = null;
      c.lobbyAt = null;
    }
    switch (e.kind) {
      case "prompt":
        c.idleSince = null;
        this.say(c, "think", tr("düşünüyor"));
        this.goDesk(c, "sit_type");
        break;
      case "tool_start": {
        c.idleSince = null;
        c.toolDone = false;
        const cat = e.tool?.category ?? "other";
        this.say(c, iconFor(cat), e.tool?.summary || e.tool?.name || "");
        if (cat === "edit") this.goDesk(c, "sit_type", "working");
        else
          this.goStation(c, stationFor(cat, e.tool?.summary ?? "", this.overrides), animFor(cat));
        break;
      }
      case "tool_ok":
        c.toolDone = true;
        if (c.mode === "working" && !c.arrive) this.startLinger(c);
        break;
      case "tool_fail":
      case "api_error":
        c.failAt = this.t;
        this.say(c, "bolt", e.kind === "api_error" ? tr("API hatası") : tr("hata"));
        this.fail(c);
        break;
      case "permission_wait": {
        c.waiting = true;
        const what = e.tool?.summary || e.tool?.name;
        this.say(c, "hand", what ? tr("Onay: {what}", { what }) : tr("Onay bekliyor"), true);
        if (c.lobby || c.mode === "toLobby" || c.arrive?.mode === "toLobby") {
          c.fast = true;
          this.goDesk(c, "sit");
        } else this.stopAtTile(c);
        break;
      }
      case "idle":
        // the turn is over: any subagent still around is done too
        for (const o of this.chars.values())
          if (!c.agentId && o.agentId && o.sessionId === c.sessionId && o.mode !== "leaving") {
            const run = this.teams.get(c.sessionId)?.find((r) => r.id === o.id && r.end === null);
            if (run) run.end = this.t;
            this.leave(o);
          }
        if (c.agentId) break;
        c.idleSince = this.t;
        c.doneAt = this.t;
        c.balloon = null;
        c.job = tr("bitti");
        c.since = this.t;
        this.goDesk(c, "sit");
        break;
      case "interrupt":
        c.balloon = null;
        this.goDesk(c, "sit");
        break;
      case "compact_start": {
        // §5.7.6: the character presses the context bin next to its desk
        c.toolDone = false;
        c.compacting = true;
        this.say(c, "compact", tr("bağlam sıkıştırılıyor"));
        const bin = binTile(c.desk);
        if (bin && !c.agentId) {
          const d = DESKS[c.desk!];
          this.goTo(
            c,
            d.access,
            { mode: "working", anim: "press_button", place: "çöp kutusu", face: bin },
            true,
          );
        } else this.goStation(c, WHITEBOARD, "write_board");
        break;
      }
      case "compact_end":
        c.compacting = false;
        c.compactedAt = this.t;
        this.goDesk(c, "sit_type");
        break;
      default:
        break; // session_start, notification, task_*, subagent_* without agent id
    }
  }

  /** Subagents of a session (direct and nested). */
  subagentsOf(sessionId: string): Character[] {
    return this.list().filter((c) => c.agentId && c.sessionId === sessionId && !c.gone);
  }

  /** Put an already-running session at its desk without the walk-in (app start). */
  spawnSeated(sessionId: string, projectId: string, ts: number) {
    if (this.chars.has(sessionId)) return;
    this.sync(ts);
    const c = this.create(sessionId, sessionId, projectId);
    const home = this.homeTile(c);
    c.x = home.x;
    c.y = home.y;
    c.dir = "NE";
    c.mode = "desk";
    c.anim = "sit";
    c.place = PLACE.desk;
    c.idleSince = this.t;
  }

  // ---------- time ----------

  advance(to: number) {
    // An empty office has no clock: the first event sets it. (Otherwise a frame drawn before a
    // replay finished loading would push the clock past every fixture event.)
    if (this.chars.size === 0) {
      this.t = 0;
      return;
    }
    while (this.t < to) {
      if (this.anyWalking()) {
        const dt = Math.min(STEP_MS, to - this.t);
        this.t += dt;
        for (const c of this.chars.values()) this.walk(c, dt);
      } else {
        const nd = this.nextDeadline();
        if (nd === null || nd > to) {
          this.t = to;
          break;
        }
        if (nd <= this.t) {
          // an overdue deadline that cannot fire yet (e.g. waiting for the user): don't spin
          this.fireTimers();
          if (this.nextDeadline() === nd) {
            this.t = to;
            break;
          }
          continue;
        }
        this.t = nd;
      }
      this.fireTimers();
    }
    for (const [id, c] of this.chars) if (c.gone) this.chars.delete(id);
  }

  private sync(ts: number) {
    this.advance(Math.max(ts, this.t));
    if (this.t === 0) this.t = ts;
  }

  anyWalking(): boolean {
    for (const c of this.chars.values()) if (c.path.length) return true;
    return false;
  }

  /** True when something on screen changes over time. */
  animating(): boolean {
    for (const c of this.chars.values())
      if (c.path.length || ANIMATED.has(this.visibleAnim(c))) return true;
    return false;
  }

  visibleAnim(c: Character): Anim {
    if (c.path.length) return "walk";
    if (c.waiting) return "raise_hand";
    if (c.cheerUntil !== null && this.t < c.cheerUntil) return "cheer";
    return c.anim;
  }

  /** Push celebration: the room's main characters raise both arms for `ms`. */
  cheer(projectId: string, ts: number, ms = 3000) {
    this.advance(ts);
    for (const c of this.chars.values())
      if (c.projectId === projectId && !c.agentId && !c.gone) c.cheerUntil = ts + ms;
  }

  nextDeadline(): number | null {
    let best: number | null = null;
    for (const c of this.chars.values()) {
      const cands = [
        c.until,
        c.idleSince !== null && c.mode === "desk" ? c.idleSince + COFFEE_AFTER_MS : null,
        c.cheerUntil !== null && c.cheerUntil > this.t ? c.cheerUntil : null,
        c.wanderAt,
        c.chatUntil,
        c.lobbyAt,
      ];
      for (const d of cands) if (d !== null && (best === null || d < best)) best = d;
    }
    for (const p of this.papers) if (best === null || p.until < best) best = p.until;
    return best;
  }

  private fireTimers() {
    if (this.papers.some((p) => this.t >= p.until))
      this.papers = this.papers.filter((p) => this.t < p.until);
    this.idleLife();
    for (const c of this.chars.values()) {
      if (c.until !== null && this.t >= c.until && !c.path.length) {
        c.until = null;
        if (c.mode === "working" || c.mode === "error") this.goDesk(c, "sit");
      }
      if (
        c.mode === "desk" &&
        !c.agentId &&
        !c.path.length &&
        !c.waiting &&
        c.idleSince !== null &&
        this.t >= c.idleSince + COFFEE_AFTER_MS
      ) {
        c.idleSince = null;
        c.lobbyAt = this.t + LOBBY_AFTER_MS;
        c.job = tr("kahve molası");
        this.goTo(c, COFFEE.access, {
          mode: "coffee",
          anim: "drink",
          place: PLACE.coffee,
          face: faceTile(COFFEE),
        });
      }
      if (c.lobbyAt !== null && this.t >= c.lobbyAt) {
        // chatting or still walking: try again a moment later
        if (c.mode === "chat" || c.path.length) c.lobbyAt = this.t + 3000;
        else {
          c.lobbyAt = null;
          if (
            this.lobbyWorld &&
            !c.agentId &&
            !c.lobby &&
            !c.waiting &&
            !c.alert &&
            (c.mode === "coffee" || c.mode === "wander")
          )
            this.goLobby(c);
        }
      }
    }
  }

  /** Idle break (§5.7.9): out of the door, down to a seat in the lobby. */
  private goLobby(c: Character) {
    c.job = tr("lobide mola");
    c.wanderAt = null;
    this.goTo(c, DOOR.access, { mode: "toLobby", anim: "walk", place: "lobi", face: null }, true);
    c.mode = "toLobby";
  }

  private lobbyEntry(c: Character): Tile {
    const l = this.lobbyWorld!;
    const e = l.entry.get(c.projectId) ?? { x: 0, y: l.h - 1 };
    return nearestFree(e, l.blocked, new Set(), l.w, l.h) ?? e;
  }

  /** A free seat in the lobby, picked deterministically (different agents spread out). */
  private freeSeat(c: Character): LobbySeat | null {
    const l = this.lobbyWorld!;
    const taken = this.taken(c);
    const free = l.seats.filter(
      (s) => !taken.has(key(s.access)) && !(s.onto && taken.has(key(s.onto))),
    );
    if (!free.length) return null;
    return free[Math.floor(rand(`${c.id}seat${this.t}`) * free.length)];
  }

  private goSeat(c: Character) {
    const s = this.freeSeat(c);
    if (s) {
      this.goTo(
        c,
        s.access,
        { mode: "lounge", anim: s.anim, place: s.place, face: s.face, onto: s.onto },
        true,
      );
      return;
    }
    const l = this.lobbyWorld!;
    const t = this.freeTileNear(
      {
        x: Math.floor(rand(`${c.id}lx${this.t}`) * l.w),
        y: Math.floor(rand(`${c.id}ly${this.t}`) * l.h),
      },
      c,
    );
    if (t) this.goTo(c, t, { mode: "lounge", anim: "idle", place: "lobide", face: null });
    else {
      c.mode = "lounge";
      c.anim = "idle";
    }
  }

  private walk(c: Character, dt: number) {
    let budget = (SPEED * (c.fast ? 2 : 1) * dt) / 1000;
    while (budget > 0 && c.path.length) {
      const n = c.path[0];
      const dx = n.x - c.x;
      const dy = n.y - c.y;
      const d = Math.abs(dx) + Math.abs(dy);
      c.dir = dirOf(Math.sign(dx), Math.sign(dy)) ?? c.dir;
      if (d <= budget) {
        c.x = n.x;
        c.y = n.y;
        c.path.shift();
        budget -= d;
      } else {
        c.x += Math.sign(dx) * Math.min(Math.abs(dx), budget);
        c.y += Math.sign(dy) * Math.min(Math.abs(dy), budget);
        budget = 0;
      }
    }
    if (!c.path.length && c.arrive) this.onArrive(c);
  }

  private onArrive(c: Character) {
    const a = c.arrive!;
    c.arrive = null;
    c.fast = false;
    c.mode = a.mode;
    if (a.mode === "coffee" || a.mode === "wander")
      c.wanderAt = this.t + 6000 + rand(`${c.id}@${this.t}`) * 6000;
    if (a.mode === "lounge") c.wanderAt = this.t + 15000 + rand(`${c.id}@${this.t}`) * 15000;
    if (a.mode === "toLobby") {
      if (!this.lobbyWorld) {
        this.goDesk(c, "sit");
        return;
      }
      c.lobby = true;
      const e = this.lobbyEntry(c);
      c.x = e.x;
      c.y = e.y;
      this.log(c, tr("lobiye indi"));
      this.goSeat(c);
      return;
    }
    if (a.mode === "toRoom") {
      c.lobby = false;
      c.x = DOOR.x;
      c.y = DOOR.y;
      this.log(c, tr("odasına döndü"));
      const b = c.back;
      c.back = null;
      c.fast = true;
      if (b) this.goTo(c, b.target, b.arrive, b.own);
      else this.goDesk(c, "sit");
      return;
    }
    c.anim = a.anim;
    if (a.face) c.dir = dirOf(Math.sign(a.face.x - c.x), Math.sign(a.face.y - c.y)) ?? c.dir;
    if (a.mode === "leaving") {
      c.gone = true;
      this.log(c, tr("kapıdan çıktı"));
      return;
    }
    this.log(c, tr(a.place));
    if (a.mode === "working" && c.toolDone) this.startLinger(c);
    if (a.mode === "error") c.until = this.t + ERROR_MS;
  }

  // ---------- helpers ----------

  private create(
    id: string,
    sessionId: string,
    projectId: string,
    sub?: { agentId: string; agentType: string; parentId: string },
  ): Character {
    const c: Character = {
      id,
      sessionId,
      agentId: sub?.agentId ?? null,
      agentType: sub?.agentType ?? "",
      parentId: sub?.parentId ?? null,
      slot: sub ? this.list().filter((o) => o.agentId && o.sessionId === sessionId).length : 0,
      projectId,
      x: DOOR.x,
      y: DOOR.y,
      lobby: false,
      back: null,
      lobbyAt: null,
      dir: "NW",
      anim: "idle",
      mode: "desk",
      path: [],
      arrive: null,
      place: PLACE.door,
      desk: null,
      waiting: false,
      toolDone: false,
      until: null,
      idleSince: null,
      gone: false,
      balloon: null,
      alert: null,
      since: this.t,
      job: "",
      doneAt: null,
      failAt: null,
      compacting: false,
      compactedAt: null,
      cheerUntil: null,
      wanderAt: null,
      chatWith: null,
      chatUntil: null,
      lastChat: -Infinity,
      fast: false,
    };
    if (!sub) {
      const used = new Set(
        this.list()
          .filter((o) => o.projectId === projectId && o.mode !== "leaving")
          .map((o) => o.desk),
      );
      const free = DESKS.findIndex((_, i) => !used.has(i));
      c.desk = free >= 0 ? free : null;
    }
    this.chars.set(id, c);
    return c;
  }

  private ensure(e: Ev): Character {
    const have = this.chars.get(e.sessionId);
    if (have) return have;
    const c = this.create(e.sessionId, e.sessionId, e.projectId);
    this.log(c, tr("kapıdan girdi"));
    this.goDesk(c, "sit");
    return c;
  }

  private homeTile(c: Character): Tile {
    if (c.agentId) {
      // next to the boss's place, never on it
      const boss = this.chars.get(c.sessionId);
      const at = boss ? this.homeTile(boss) : ROOM_CENTER;
      // prefer tiles in front of the desk (nearer the viewer) so desks never hide them
      const taken = this.taken(c);
      for (const [dx, dy] of [
        [0, 1],
        [1, 1],
        [-1, 1],
        [1, 0],
        [0, 2],
        [1, 2],
        [-1, 2],
        [2, 1],
        [-1, 0],
        [2, 0],
      ]) {
        const t = { x: at.x + dx, y: at.y + dy };
        if (t.x < 0 || t.y < 0 || t.x >= ROOM_W || t.y >= ROOM_H) continue;
        if (!BLOCKED.has(key(t)) && !taken.has(key(t))) return t;
      }
      return this.freeTileNear({ x: at.x, y: at.y + 1 }, c) ?? at;
    }
    if (c.desk !== null) return DESKS[c.desk].access;
    // more than four sessions: stand somewhere near the middle
    return this.freeTileNear(ROOM_CENTER, c) ?? ROOM_CENTER;
  }

  private goDesk(c: Character, anim: Anim, mode: Mode = "desk") {
    if (c.agentId) {
      const boss = this.chars.get(c.sessionId);
      const face = boss ? { x: Math.round(boss.x), y: Math.round(boss.y) } : null;
      const sitAnim: Anim = anim === "sit" || anim === "sit_type" ? "idle" : anim;
      this.goTo(c, this.homeTile(c), { mode, anim: sitAnim, place: "patronun yanı", face }, true);
      return;
    }
    const face = c.desk !== null ? faceTile(DESKS[c.desk]) : null;
    this.goTo(c, this.homeTile(c), { mode, anim, place: PLACE.desk, face }, true);
  }

  private goStation(c: Character, s: Station, anim: Anim) {
    this.goTo(c, s.access, {
      mode: "working",
      anim,
      place: PLACE[s.kind] ?? s.id,
      face: faceTile(s),
    });
  }

  private say(c: Character, icon: IconName, text: string, sticky = false) {
    c.balloon = { icon, text, since: this.t, sticky };
    c.job = text;
    c.since = this.t;
  }

  /** Watchdog alert from the backend (§5.7.3): ❓ stuck, ⚠️ error streak, or clear. */
  setAlert(sessionId: string, kind: AlertKind | "clear", text: string, ts: number) {
    const c = this.chars.get(sessionId);
    if (!c) return;
    this.sync(ts);
    c.alert = kind === "clear" ? null : { kind, text, since: this.t };
  }

  /** What the balloon shows now: alert > permission > latest activity. Null = none. */
  balloonOf(c: Character): (Balloon & { full: boolean; pulse: boolean }) | null {
    if (c.alert) {
      const icon: IconName = c.alert.kind === "stuck" ? "question" : "warn";
      return {
        icon,
        text: c.alert.text,
        since: c.alert.since,
        sticky: true,
        full: true,
        pulse: true,
      };
    }
    const b = c.balloon;
    if (!b || c.mode === "leaving") return null;
    if (c.mode === "chat") return { ...b, full: true, pulse: false };
    if (c.mode === "coffee")
      return { icon: "coffee", text: "", since: b.since, sticky: false, full: false, pulse: false };
    if (c.mode === "wander") return null;
    const full = b.sticky || this.t - b.since < BALLOON_FULL_MS;
    return { ...b, full, pulse: b.sticky && c.waiting };
  }

  // ---------- idle life (§5.7.9) ----------

  /** Strolls and chats of characters with nothing to do. Content is only icons + fixed phrases. */
  private idleLife() {
    const chars = [...this.chars.values()];
    for (const c of chars) {
      if (c.mode === "chat" && c.chatUntil !== null && this.t >= c.chatUntil) {
        this.endChat(c);
      }
    }
    // two idle neighbours start chatting
    const free = (c: Character) =>
      !c.agentId &&
      !c.gone &&
      !c.waiting &&
      !c.alert &&
      !c.path.length &&
      (c.mode === "coffee" || c.mode === "wander" || c.mode === "lounge") &&
      this.t - c.lastChat >= CHAT_COOLDOWN_MS;
    for (const a of chars) {
      if (!free(a)) continue;
      for (const b of chars) {
        if (b === a || !free(b)) continue;
        if (a.lobby !== b.lobby || (!a.lobby && b.projectId !== a.projectId)) continue;
        if (Math.abs(a.x - b.x) + Math.abs(a.y - b.y) > CHAT_RANGE) continue;
        this.startChat(a, b);
        break;
      }
    }
    for (const c of chars) {
      if (c.wanderAt === null || this.t < c.wanderAt || c.path.length) continue;
      if (c.mode !== "coffee" && c.mode !== "wander" && c.mode !== "lounge") {
        c.wanderAt = null;
        continue;
      }
      c.wanderAt = null;
      if (c.lobby) {
        // in the lobby: now and then another seat, otherwise stay put
        if (rand(`${c.id}%${this.t}`) < 0.4) this.goSeat(c);
        else c.wanderAt = this.t + 12000 + rand(`${c.id}w${this.t}`) * 12000;
        continue;
      }
      const r = rand(`${c.id}#${this.t}`);
      if (r < 0.2) {
        c.job = tr("kahve molası");
        this.goTo(c, COFFEE.access, {
          mode: "coffee",
          anim: "drink",
          place: PLACE.coffee,
          face: faceTile(COFFEE),
        });
      } else {
        const t = this.freeTileNear(
          {
            x: Math.floor(rand(`${c.id}x${this.t}`) * ROOM_W),
            y: Math.floor(rand(`${c.id}y${this.t}`) * ROOM_H),
          },
          c,
        );
        c.job = tr("dolaşıyor");
        if (t)
          this.goTo(c, t, { mode: "wander", anim: "idle", place: "odada dolaşıyor", face: null });
        else c.wanderAt = this.t + 5000;
      }
    }
  }

  private startChat(a: Character, b: Character) {
    const len = 4000 + Math.round(rand(`${a.id}~${b.id}@${this.t}`) * 2000);
    const pick = <T>(xs: T[], s: string) => xs[Math.floor(rand(s) * xs.length)];
    for (const [c, o, first] of [
      [a, b, true],
      [b, a, false],
    ] as const) {
      c.mode = "chat";
      c.chatWith = o.id;
      c.chatUntil = this.t + len;
      c.wanderAt = null;
      c.dir = dirOf(Math.sign(Math.round(o.x - c.x)), Math.sign(Math.round(o.y - c.y))) ?? c.dir;
      c.anim = first ? "wave" : "idle";
      c.job = tr("sohbet ediyor");
      const icon = pick(CHATTER.icons, `${c.id}i${this.t}`);
      const text = first
        ? pick((lang() === "en" ? chatterEn : CHATTER).phrases, `${c.id}p${this.t}`)
        : pick((lang() === "en" ? chatterEn : CHATTER).replies, `${c.id}r${this.t}`);
      c.balloon = { icon, text, since: this.t, sticky: false };
    }
    this.log(a, tr("sohbet: {who}", { who: b.id }));
  }

  private endChat(c: Character) {
    const o = c.chatWith ? this.chars.get(c.chatWith) : undefined;
    for (const x of [c, o]) {
      if (!x || x.mode !== "chat") continue;
      x.mode = x.lobby ? "lounge" : "wander";
      x.anim = "idle";
      x.chatWith = null;
      x.chatUntil = null;
      x.lastChat = this.t;
      x.balloon = null;
      x.wanderAt = this.t + 2000 + rand(`${x.id}e${this.t}`) * 3000;
    }
  }

  private startLinger(c: Character) {
    c.until = this.t + LINGER_MS;
  }

  private fail(c: Character) {
    c.until = null;
    this.log(c, tr("hata"));
    if (c.path.length) {
      c.path = [c.path[0]];
      c.arrive = { mode: "error", anim: "error", place: c.place, face: null };
    } else {
      c.mode = "error";
      c.anim = "error";
      c.until = this.t + ERROR_MS;
    }
  }

  private leave(c: Character) {
    c.waiting = false;
    c.until = null;
    c.idleSince = null;
    this.goTo(
      c,
      DOOR.access,
      { mode: "leaving", anim: "walk", place: PLACE.door, face: null },
      true,
    );
    c.mode = "leaving";
  }

  /** Occupied tiles in the room, by other characters (where they are and where they go). */
  private taken(c: Character): Set<string> {
    const out = new Set<string>();
    for (const o of this.chars.values()) {
      if (o === c || o.gone || o.lobby !== c.lobby) continue;
      if (!c.lobby && o.projectId !== c.projectId) continue;
      const dest = o.path.length
        ? o.path[o.path.length - 1]
        : { x: Math.round(o.x), y: Math.round(o.y) };
      out.add(key(dest));
    }
    return out;
  }

  private freeTileNear(t: Tile, c: Character): Tile | null {
    const g = this.grid(c);
    return nearestFree(t, g.blocked, this.taken(c), g.w, g.h);
  }

  private grid(c: Character): { blocked: ReadonlySet<string>; w: number; h: number } {
    const l = this.lobbyWorld;
    return c.lobby && l ? l : { blocked: BLOCKED, w: ROOM_W, h: ROOM_H };
  }

  private goTo(c: Character, target: Tile, arrive: Arrive, own = false) {
    if (c.lobby && this.lobbyWorld && arrive.mode !== "lounge" && arrive.mode !== "toRoom") {
      // called back from the lobby: walk to the lobby's room side first, then on from the door
      if (arrive.mode !== "leaving") c.back = { target, arrive, own };
      target = this.lobbyEntry(c);
      if (arrive.mode !== "leaving")
        arrive = { mode: "toRoom", anim: "walk", place: "odasına dönüyor", face: null };
      own = true;
    }
    // own tiles (desk, door) are never "taken" by others' claims in a way that matters
    const dest = own ? target : (this.freeTileNear(target, c) ?? target);
    c.until = null;
    const from = c.path.length ? c.path[0] : { x: Math.round(c.x), y: Math.round(c.y) };
    const prefix = c.path.length ? [c.path[0]] : [];
    const g = this.grid(c);
    const rest = findPath(from, dest, g.blocked, g.w, g.h);
    c.path = [...prefix, ...rest];
    if (arrive.onto) c.path.push(arrive.onto);
    c.place = arrive.place;
    if (!c.path.length) {
      c.arrive = arrive;
      this.onArrive(c);
    } else {
      c.arrive = arrive;
      c.mode = arrive.mode === "leaving" ? "leaving" : "walking";
    }
  }

  private stopAtTile(c: Character) {
    if (!c.path.length) return;
    const next = c.path[0];
    c.path = [next];
    c.arrive = {
      mode: c.arrive?.mode ?? "desk",
      anim: c.arrive?.anim ?? "idle",
      place: c.place,
      face: null,
    };
  }

  private log(c: Character, text: string) {
    const who = c.agentId ? `${c.sessionId} › ${c.agentType}` : c.sessionId;
    const e = { ts: this.t, sessionId: who, projectId: c.projectId, text };
    this.trace.push(e);
    if (this.trace.length > 200) this.trace.shift();
    this.onTrace?.(e);
  }
}
