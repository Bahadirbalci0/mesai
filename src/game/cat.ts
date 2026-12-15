// The office cat (§5.7.8): one cat for the whole building, a small priority behaviour tree.
// Pure and deterministic (world tiles, simulation time), so replays freeze the same way.
import { LOBBY_H, lobbyDecor, type PlacedRoom } from "./building";
import { findPath, key, nearestFree, type Tile } from "./path";
import { blockedTiles, ROOM_H, ROOM_W, STATIONS } from "./room";
import { rand, type Character } from "./sim";

export type CatAnim = "walk" | "sit" | "sleep" | "hide" | "jump" | "rub";
export type CatMood = "sakin" | "meşgul" | "tedirgin";

export type CatWorld = {
  rooms: PlacedRoom[];
  chars: Character[];
  /** Building size in tiles. */
  w: number;
  h: number;
  /** Night (lights out everywhere unless someone works). */
  night: boolean;
};

/** Lobby basket and the newspaper stand (stand is not walkable). */
export const BASKET: Tile = { x: 6, y: 2 };
export const STAND: Tile = { x: 2, y: 2 };
export const TROPHY: Tile = { x: 9, y: 1 };
/** Elevator to the Archive floor (§5.3), two tiles on the lobby's back edge. */
export const ELEVATOR: Tile = { x: 3, y: 0 };

const SPEED = 3; // tiles / s
const STEP_MS = 50;
const PET_MS = 2000;
const JUMP_MS = 1200;
const RUB_MS = 6000;
const DESKS = STATIONS.filter((s) => s.kind === "desk");
const ROOM_BLOCKED = blockedTiles();

type Goal = { key: string; tile: Tile; anim: CatAnim; meow?: boolean; until?: number; face?: Tile };

export class CatSim {
  x = BASKET.x;
  y = BASKET.y;
  path: Tile[] = [];
  anim: CatAnim = "sleep";
  dir: "left" | "right" = "right";
  mood: CatMood = "sakin";
  /** Where the cat is heading, and what it does there. */
  goal: Goal | null = null;
  /** Wander plan (sleep spot / rub) expires at this time. */
  planUntil = 0;
  petUntil = 0;
  jumpUntil = 0;
  pets = 0;
  t = 0;
  /** Called once each time the cat starts meowing at a waiting character. */
  onMeow: (() => void) | null = null;
  private meowed = "";
  private placed = false;
  private blockedCache = "";
  private blocked = new Set<string>();

  pet(ts: number) {
    this.petUntil = ts + PET_MS;
    this.pets++;
  }

  jump(ts: number) {
    this.jumpUntil = ts + JUMP_MS;
  }

  /** Balloon text over the cat, if any. */
  balloon(): string | null {
    if (this.t < this.petUntil) return "mrrr";
    if (this.goal?.meow && !this.path.length) return "miyav?";
    return null;
  }

  visibleAnim(): CatAnim {
    if (this.t < this.jumpUntil) return "jump";
    if (this.path.length) return "walk";
    return this.anim;
  }

  animating(): boolean {
    return this.path.length > 0 || this.t < this.jumpUntil || this.t < this.petUntil;
  }

  nextDeadline(): number | null {
    const c = [this.planUntil, this.petUntil, this.jumpUntil].filter((d) => d > this.t);
    return c.length ? Math.min(...c) : null;
  }

  advance(to: number, world: CatWorld) {
    if (!this.placed) {
      // first frame: the cat already is where it wants to be
      this.t = to;
      this.decide(world);
      if (this.goal) {
        this.x = this.goal.tile.x;
        this.y = this.goal.tile.y;
        this.path = [];
        this.arrive();
      }
      this.placed = true;
      return;
    }
    // after a long sleep (computer suspended) only the last minute matters
    if (to - this.t > 60_000) this.t = to - 60_000;
    while (this.t < to) {
      const dt = Math.min(STEP_MS, to - this.t);
      this.t += dt;
      if (this.path.length) this.walk(dt);
      else if (this.t >= this.planUntil || !this.goal) this.decide(world);
      // re-check priorities a few times a second (cheap)
      if (Math.floor(this.t / 250) !== Math.floor((this.t - dt) / 250)) this.decide(world);
      if (!this.path.length && to - this.t > STEP_MS * 4) {
        // nothing moves: jump to the next thing that can happen
        const nd = this.nextDeadline();
        const next = Math.min(to, nd ?? to, Math.ceil((this.t + 1) / 250) * 250);
        this.t = Math.max(this.t, next - STEP_MS);
      }
    }
  }

  private grid(world: CatWorld): Set<string> {
    const sig = `${world.w}x${world.h}:${world.rooms.map((r) => `${r.ox},${r.oy}`).join(";")}`;
    if (sig === this.blockedCache) return this.blocked;
    const b = new Set<string>([key(STAND), key(TROPHY), key(ELEVATOR), `${ELEVATOR.x + 1},0`]);
    for (const d of lobbyDecor(world.w)) for (const [x, y] of d.tiles) b.add(`${x},${y}`);
    for (const r of world.rooms) {
      for (const t of ROOM_BLOCKED) {
        const [x, y] = t.split(",").map(Number);
        b.add(`${r.ox + x},${r.oy + y}`);
      }
      // the two back walls: the cat comes in from the front only
      for (let y = -1; y < ROOM_H; y++) b.add(`${r.ox - 1},${r.oy + y}`);
      for (let x = -1; x < ROOM_W; x++) b.add(`${r.ox + x},${r.oy - 1}`);
    }
    this.blocked = b;
    this.blockedCache = sig;
    return b;
  }

  private world(c: Character, rooms: PlacedRoom[]): Tile | null {
    const r = rooms.find((x) => x.id === c.projectId);
    return r ? { x: r.ox + Math.round(c.x), y: r.oy + Math.round(c.y) } : null;
  }

  /** The behaviour tree: alarm > waiting > night > plan (rub / sleep spot). */
  private decide(world: CatWorld) {
    const mains = world.chars.filter((c) => !c.agentId && !c.gone);
    const scared = mains.find((c) => c.alert?.kind === "errors");
    const waiting = mains.find((c) => c.waiting);
    const working = mains.filter(
      (c) => c.mode === "working" || (c.mode === "walking" && c.arrive?.mode === "working"),
    );
    this.mood = scared || waiting ? "tedirgin" : working.length ? "meşgul" : "sakin";
    const blocked = this.grid(world);
    let g: Goal | null = null;
    if (scared) {
      const r = world.rooms.find((x) => x.id === scared.projectId);
      const d = DESKS[scared.desk ?? 0];
      if (r && d)
        g = { key: `hide:${scared.id}`, tile: { x: r.ox + d.x, y: r.oy + d.y }, anim: "hide" };
    } else if (waiting) {
      const at = this.world(waiting, world.rooms);
      const near = at && this.freeNear(at, blocked, world);
      if (near) g = { key: `wait:${waiting.id}`, tile: near, anim: "sit", meow: true, face: at! };
    } else if (world.night && !working.length) {
      g = { key: "basket", tile: BASKET, anim: "sleep" };
    }
    if (g) {
      this.setGoal(g, blocked, world);
      return;
    }
    // keep the current plan until it expires (or its target leaves)
    if (this.goal && this.t < this.planUntil && !/^(hide|wait|basket)/.test(this.goal.key)) {
      if (
        !this.goal.key.startsWith("rub:") ||
        working.some((c) => `rub:${c.id}` === this.goal!.key)
      )
        return;
    }
    const r = rand(`cat@${Math.floor(this.t / 1000)}`);
    if (working.length && r < 0.4) {
      const c = working[Math.floor(rand(`cat-who@${this.t}`) * working.length)];
      const at = this.world(c, world.rooms);
      const near = at && this.freeNear(at, blocked, world);
      if (near) {
        this.setGoal(
          { key: `rub:${c.id}`, tile: near, anim: "rub", face: at!, until: this.t + RUB_MS },
          blocked,
          world,
        );
        return;
      }
    }
    const rooms = world.rooms;
    if (!rooms.length) {
      this.setGoal(
        { key: "basket", tile: BASKET, anim: "sleep", until: this.t + 40_000 },
        blocked,
        world,
      );
      return;
    }
    const room = rooms[Math.floor(rand(`cat-room@${this.t}`) * rooms.length)];
    const used = new Set(world.chars.filter((c) => c.projectId === room.id).map((c) => c.desk));
    const free = DESKS.map((d, i) => ({ d, i })).filter(({ i }) => !used.has(i));
    const spot =
      free.length && rand(`cat-spot@${this.t}`) < 0.5
        ? // on the keyboard of an empty desk
          { x: room.ox + free[0].d.x, y: room.oy + free[0].d.y }
        : // in the sun by the window (right back wall, above the telescope)
          { x: room.ox + 1, y: room.oy + 1 };
    const until = this.t + 25_000 + rand(`cat-nap@${this.t}`) * 25_000;
    this.setGoal(
      { key: `nap:${room.id}:${spot.x},${spot.y}`, tile: spot, anim: "sleep", until },
      blocked,
      world,
    );
  }

  private freeNear(t: Tile, blocked: Set<string>, world: CatWorld): Tile | null {
    const taken = new Set([key(t)]);
    for (const c of world.chars) {
      const w = this.world(c, world.rooms);
      if (w) taken.add(key(w));
    }
    return nearestFree({ x: t.x + 1, y: t.y }, blocked, taken, world.w, world.h);
  }

  private setGoal(g: Goal, blocked: Set<string>, world: CatWorld) {
    if (this.goal?.key === g.key) return;
    this.goal = g;
    this.planUntil = g.until ?? Infinity;
    const from = { x: Math.round(this.x), y: Math.round(this.y) };
    // a desk top / under a desk is furniture: walk to the tile in front, then hop on
    const onFurniture = blocked.has(key(g.tile));
    const dest = onFurniture
      ? (nearestFree(g.tile, blocked, new Set(), world.w, world.h) ?? g.tile)
      : g.tile;
    const path = findPath(from, dest, blocked, world.w, world.h);
    if (onFurniture) path.push(g.tile);
    this.path = path;
    if (!path.length) this.arrive();
  }

  private walk(dt: number) {
    let budget = (SPEED * dt) / 1000;
    while (budget > 0 && this.path.length) {
      const n = this.path[0];
      const dx = n.x - this.x;
      const dy = n.y - this.y;
      if (dx - dy > 0.01) this.dir = "right";
      else if (dx - dy < -0.01) this.dir = "left";
      const d = Math.abs(dx) + Math.abs(dy);
      if (d <= budget) {
        this.x = n.x;
        this.y = n.y;
        this.path.shift();
        budget -= d;
      } else {
        this.x += Math.sign(dx) * Math.min(Math.abs(dx), budget);
        this.y += Math.sign(dy) * Math.min(Math.abs(dy), budget);
        budget = 0;
      }
    }
    if (!this.path.length) this.arrive();
  }

  private arrive() {
    const g = this.goal;
    if (!g) return;
    this.anim = g.anim;
    if (g.face) this.dir = g.face.x - this.x - (g.face.y - this.y) >= 0 ? "right" : "left";
    if (g.meow && this.meowed !== g.key) {
      this.meowed = g.key;
      this.onMeow?.();
    }
    if (!g.meow) this.meowed = "";
  }
}

/** The lobby is the strip in front of the rooms; its height, for callers. */
export const LOBBY_TILES = LOBBY_H;
