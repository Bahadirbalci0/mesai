// Building scene: layers, depth sorting, camera input, render-on-demand.
import { tr } from "../i18n";
import { Application, Container, Graphics } from "pixi.js";
import {
  buildingSize,
  LOBBY_H,
  layoutBuilding,
  lobbyBlocked,
  lobbyDecor,
  lobbySeats,
  type PlacedRoom,
  type RoomInfo,
} from "./building";
import type { Tile } from "./path";
import { type Camera, fit, pan, zoomAt } from "./camera";
import { frameAt, lookFor } from "./characterArt";
import { formatTokens } from "../format";
import type { Board, Celebration } from "../boards";
import { ambientTint, nightFactor, roomLightsOn } from "./daynight";
import { CatSim, ELEVATOR, TROPHY } from "./cat";
import { footprintDepth, toScreen, toTile, WALL_TILES, TILE_H } from "./iso";
import { C, hashColor } from "./palette";
import { ellipsize, measure } from "./pixelFont";
import {
  drawAgentLabel,
  drawBalloon,
  drawBanner,
  drawBell,
  drawBin,
  drawConfetti,
  drawNewsStand,
  drawProjectBoard,
  drawRocket,
  drawTokenBoard,
  drawPaper,
  drawBuildingFloor,
  drawCat,
  drawCharacter,
  drawDecor,
  drawHeart,
  drawLevelPlaque,
  drawTrophyCase,
  drawRoomAlarm,
  drawRoomShell,
  drawStation,
  lobbySign,
  drawElevator,
  roomPlate,
} from "./art";
import { ROOM_H, ROOM_PROPS, ROOM_W, STATIONS } from "./room";
import { binTile } from "./sim";
import type { Character, CharacterSim, LobbyWorld } from "./sim";

/** `color`: the user's room colour (Ayarlar → Odalar); otherwise one from the room id. */
export type SceneRoom = RoomInfo & { activeSessions: number; color?: number };
/** Subagent name tags: neighbours alternate between two heights so tags never overlap. */
const LABEL_H = 13;
const labelOffset = (level: number) => 16 + level * LABEL_H;

export type Selection =
  | { type: "char"; sessionId: string }
  | { type: "room"; projectId: string }
  | { type: "paper"; agentType: string; text: string }
  | { type: "board"; projectId: string }
  | { type: "gazette" }
  | { type: "trophies" }
  | { type: "elevator" }
  | { type: "cat" }
  | null;

/** How long each celebration plays (ms). */
export const CELEBRATION_MS = { commit: 2500, push: 3500, phase_done: 5000 } as const;
const DESK_STATIONS = STATIONS.filter((s) => s.kind === "desk");
const DOOR_Y = STATIONS.find((s) => s.kind === "door")!.y;
const DOOR_X = STATIONS.find((s) => s.kind === "door")!.x;

/** A character's building tile: lobby coordinates are the building's own (the lobby is row 0). */
function worldOf(c: Character, r: PlacedRoom): Tile {
  return c.lobby ? { x: c.x, y: c.y } : { x: r.ox + c.x, y: r.oy + c.y };
}

const ROOM_COLORS = [C.blue, C.green, C.rust, C.plum, C.forest, C.wood, C.pink, C.deepTeal];

export class OfficeScene {
  readonly world = new Container();
  private floorLayer = new Container();
  private objectLayer = new Container({ sortableChildren: true });
  private overlayLayer = new Container();
  private placed: PlacedRoom[] = [];
  private cam: Camera = { zoom: 2, x: 0, y: 0 };
  private renderQueued = false;
  private userTouchedCamera = false;
  private hourOverride: number | null = null;
  private rooms: SceneRoom[] = [];
  private cleanup: (() => void)[] = [];
  // characters
  private sim: CharacterSim | null = null;
  private clock: () => number = () => Date.now();
  private frozen = false;
  private views = new Map<string, { g: Graphics; drawn: string; placed: string }>();
  /** Stations whose screens / LEDs animate while someone works there (Faz 10). */
  private stationViews = new Map<
    string,
    { g: Graphics; s: (typeof STATIONS)[number]; r: PlacedRoom; frame: number }
  >();
  private balloons = new Map<string, { g: Graphics; drawn: string; bx: number; by: number }>();
  private alarms = new Map<string, Graphics>();
  private labels = new Map<string, { g: Graphics; drawn: string }>();
  private paperViews = new Map<string, Graphics>();
  private lines = new Graphics();
  /** Character under the mouse (or tapped: pinned for 3 s) and when the lines started to fade. */
  private hoverId: string | null = null;
  private pinnedUntil = 0;
  private fadeFrom: { id: string; at: number } | null = null;
  private linesDrawn = "";
  private linesKey = "";
  private labelLevel = new Map<string, number>();
  /** Context fill per session (§5.7.6) and today's tokens per room (§8 wall board). */
  private context = new Map<string, { used: number; window: number; ts: number }>();
  private roomTokens = new Map<string, number>();
  private bins = new Map<string, { g: Graphics; drawn: string; sessionId: string }>();
  private boards = new Map<string, { g: Graphics; drawn: string }>();
  private jitterTimer = 0;
  /** Phase + git boards per room (§5.7.4–5.7.5), celebrations, the lobby newspaper stand. */
  private projectBoards = new Map<string, Board>();
  private boardViews = new Map<string, { g: Graphics; key: string }>();
  private effects: (Celebration & { id: number; g: Graphics | null; drawn: string })[] = [];
  private effectSeq = 0;
  private stand: Graphics | null = null;
  /** Office cat (§5.7.8), trophy case and level plaques (§5.7.10). */
  readonly cat = new CatSim();
  private catG: Graphics | null = null;
  private catBalloon: Graphics | null = null;
  private catDrawn = "";
  private heartAt = -Infinity;
  private trophy: Graphics | null = null;
  private elevatorG: Graphics | null = null;
  /** Showing the Archive floor (rooms idle for longer than the archive period). */
  archiveFloor = false;
  /** Rooms waiting on the Archive floor (for the elevator tooltip). */
  archivedCount = 0;
  private roomColor = new Map<string, number | undefined>();
  private levels: { global: number; earned: number; projects: Map<string, number> } = {
    global: 1,
    earned: 0,
    projects: new Map(),
  };
  private plaques = new Map<string, { g: Graphics; level: number }>();
  /** The cat was petted / meowed (App plays sounds and counts the pet). */
  onCat: ((what: "pet" | "meow") => void) | null = null;
  catName = "Tekir";
  /** Tooltip for things under the mouse that are not characters (bin). */
  onTooltip: ((text: string | null, x: number, y: number) => void) | null = null;
  /** 0 = every animation frame; otherwise a frame budget in ms (mini window: 66 ≈ 15 fps). */
  /** Minimum ms between animation frames. The simulation steps every 50 ms, so drawing faster
   *  than 20 fps only burns CPU (§12 idle budget); the mini window uses 66. */
  frameMs = 50;
  /** Window hidden (tray) or minimised: draw nothing until it is visible again. */
  private paused = false;
  onSelect: ((sel: Selection) => void) | null = null;
  /** Last time the user touched the scene (drag, wheel, click, keys). */
  lastInteraction = 0;
  private loopOn = false;
  private wakeTimer = 0;
  /** Viewport size in device pixels (host element × devicePixelRatio). The scene works in device
   *  pixels so the integer zoom is integer on the screen too (e.g. 125 % Windows scaling). */
  private viewW = 1;
  private viewH = 1;
  private dpr = 1;

  constructor(readonly app: Application) {
    this.world.addChild(this.floorLayer, this.objectLayer, this.overlayLayer);
    app.stage.addChild(this.world);
    app.ticker.stop(); // render on demand: zero CPU while idle
    this.bindInput();
    this.cat.onMeow = () => this.onCat?.("meow");
    const host = app.canvas.parentElement!;
    const onResize = () => {
      this.dpr = window.devicePixelRatio || 1;
      this.viewW = Math.round(host.clientWidth * this.dpr);
      this.viewH = Math.round(host.clientHeight * this.dpr);
      if (!this.userTouchedCamera) this.focusBuilding();
      this.requestRender();
    };
    onResize();
    const ro = new ResizeObserver(onResize);
    ro.observe(host);
    this.cleanup.push(() => ro.disconnect());
    const iv = window.setInterval(() => this.applyDayNight(), 60_000);
    this.cleanup.push(() => window.clearInterval(iv));
  }

  destroy() {
    window.clearTimeout(this.wakeTimer);
    this.sim = null;
    this.cleanup.forEach((f) => f());
    this.world.destroy({ children: true });
  }

  setHourOverride(h: number | null) {
    this.hourOverride = h;
    this.applyDayNight();
  }

  get camera(): Camera {
    return this.cam;
  }

  get placedRooms(): readonly PlacedRoom[] {
    return this.placed;
  }

  setRooms(rooms: SceneRoom[], archiveFloor = this.archiveFloor) {
    const k = (list: (RoomInfo & { color?: number })[]) =>
      list.map((r) => `${r.id}:${r.name}:${r.color ?? ""}`).join("|");
    const colorOf = new Map(rooms.map((r) => [r.id, r.color]));
    const placedKey = k(this.placed.map((p) => ({ ...p, color: this.roomColor.get(p.id) })));
    const changed = k(layoutBuilding(rooms)) !== placedKey || archiveFloor !== this.archiveFloor;
    this.rooms = rooms;
    this.archiveFloor = archiveFloor;
    this.roomColor = colorOf;
    if (changed) this.rebuild();
    this.applyDayNight();
  }

  private rebuild() {
    for (const l of [this.floorLayer, this.objectLayer, this.overlayLayer])
      l.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.views.clear();
    this.stationViews.clear();
    this.balloons.clear();
    this.alarms.clear();
    this.labels.clear();
    this.paperViews.clear();
    this.bins.clear();
    this.boards.clear();
    this.boardViews.clear();
    for (const e of this.effects) e.g = null;
    this.lines = new Graphics();
    this.lines.label = "team-lines";
    this.overlayLayer.addChild(this.lines);
    this.linesDrawn = "";
    this.linesKey = "";
    this.placed = layoutBuilding(this.rooms);
    const size = buildingSize(Math.max(1, this.placed.length));
    this.floorLayer.addChild(drawBuildingFloor(size.w, size.h, LOBBY_H));
    this.overlayLayer.addChild(lobbySign(ELEVATOR, this.archiveFloor));
    this.elevatorG = new Graphics();
    this.elevatorG.label = "elevator";
    drawElevator(this.elevatorG, this.archiveFloor);
    const ep = toScreen(ELEVATOR.x, ELEVATOR.y);
    this.elevatorG.position.set(Math.round(ep.x), Math.round(ep.y));
    this.elevatorG.zIndex = (ELEVATOR.x + ELEVATOR.y + 2) * 100;
    this.objectLayer.addChild(this.elevatorG);
    this.stand = new Graphics();
    this.stand.label = "gazette-stand";
    drawNewsStand(this.stand);
    const sp = toScreen(2.5, 2.5);
    this.stand.position.set(Math.round(sp.x), Math.round(sp.y));
    this.stand.zIndex = 5 * 100;
    this.objectLayer.addChild(this.stand);
    const decor = lobbyDecor(size.w);
    this.sim?.setLobby(this.lobbyWorld(size.w));
    this.decorDepth.clear();
    drawDecor(decor).forEach((g, i) => {
      const d = decor[i];
      const far = d.tiles.reduce((m, [x, y]) => Math.max(m, x + y), 0);
      g.zIndex = (far + 1) * 100;
      for (const [x, y] of d.tiles) this.decorDepth.set(`${x},${y}`, g.zIndex);
      this.objectLayer.addChild(g);
    });
    this.trophy = new Graphics();
    this.trophy.label = "trophy-case";
    drawTrophyCase(this.trophy, this.levels.earned, this.levels.global);
    const tp = toScreen(TROPHY.x + 0.5, TROPHY.y + 0.5);
    this.trophy.position.set(Math.round(tp.x), Math.round(tp.y));
    this.trophy.zIndex = (TROPHY.x + TROPHY.y + 1) * 100;
    this.objectLayer.addChild(this.trophy);
    this.catG = new Graphics();
    this.catG.label = "cat";
    this.objectLayer.addChild(this.catG);
    this.catBalloon = new Graphics();
    this.catBalloon.label = "cat-balloon";
    this.overlayLayer.addChild(this.catBalloon);
    this.catDrawn = "";
    this.plaques.clear();
    for (const r of this.placed) {
      const tint = this.roomColor.get(r.id) ?? hashColor(r.id, ROOM_COLORS);
      const shell = drawRoomShell(r.ox, r.oy, r.id);
      shell.label = `room:${r.id}`;
      this.floorLayer.addChild(shell);
      for (const s of STATIONS) {
        const g = drawStation(s, r.ox, r.oy);
        g.zIndex = footprintDepth(r.ox + s.x, r.oy + s.y, s.w, s.h);
        g.label = `room:${r.id}:${s.id}`;
        this.objectLayer.addChild(g);
        this.stationViews.set(`${r.id}:${s.id}`, { g, s, r, frame: 0 });
      }
      for (const { name, x, y } of ROOM_PROPS) {
        const [g] = drawDecor([{ name, x: r.ox + x, y: r.oy + y }]);
        g.zIndex = footprintDepth(r.ox + x, r.oy + y, 1, 1);
        this.objectLayer.addChild(g);
      }
      // a chair at every desk: the sitter (depth + 50) goes between the seat and the back
      for (const { access } of DESK_STATIONS)
        for (const [name, dz] of [
          ["chair_seat", 20],
          ["chair_back", 60],
        ] as const) {
          const [x, y] = [r.ox + access.x, r.oy + access.y];
          const [g] = drawDecor([{ name, x, y }]);
          g.zIndex = (x + y) * 100 + dz;
          this.objectLayer.addChild(g);
        }
      this.overlayLayer.addChild(roomPlate(r.name, r.ox, r.oy, tint));
    }
    this.syncChars(this.clock());
    if (!this.userTouchedCamera) this.focusBuilding();
    this.requestRender();
  }

  // ---- characters ----

  /** Connect the character simulation. `frozen`: replay freeze frame, the clock never moves. */
  /** Lobby furniture tile → its sprite depth (agents sitting on a sofa go in front). */
  private decorDepth = new Map<string, number>();

  /** The lobby for the simulation: idle agents take their break there (§5.7.9). */
  private lobbyWorld(w: number): LobbyWorld {
    const entry = new Map<string, Tile>();
    for (const r of this.placed)
      entry.set(r.id, { x: Math.min(w - 1, r.ox + DOOR_X), y: LOBBY_H - 1 });
    return { w, h: LOBBY_H, blocked: lobbyBlocked(w), seats: lobbySeats(w), entry };
  }

  attachSim(sim: CharacterSim, clock: () => number, frozen = false) {
    this.sim = sim;
    if (this.placed.length)
      sim.setLobby(this.lobbyWorld(buildingSize(Math.max(1, this.placed.length)).w));
    this.clock = clock;
    this.frozen = frozen;
    this.wake();
  }

  /** Something happened (event, timer): run frames until nothing moves, then sleep. */
  wake() {
    if (this.loopOn || !this.sim || this.paused) return;
    this.loopOn = true;
    requestAnimationFrame(this.frame);
  }

  private frame = () => {
    const sim = this.sim;
    if (!sim || this.paused) {
      this.loopOn = false;
      return;
    }
    const now = this.clock();
    // read before drawing: if the lines were drawn mid-fade, this keeps one more frame coming
    const fading = this.linesFading();
    sim.advance(now);
    this.cat.advance(now, this.catWorld());
    if (this.syncChars(now)) this.renderNow();
    const catBusy = this.cat.animating() || now - this.heartAt < 1500;
    if ((!this.frozen && (sim.animating() || this.effectsActive(now) || catBusy)) || fading) {
      if (this.frameMs > 0)
        window.setTimeout(() => requestAnimationFrame(this.frame), this.frameMs);
      else requestAnimationFrame(this.frame);
    } else {
      this.loopOn = false;
      window.clearTimeout(this.wakeTimer);
      const ds = [sim.nextDeadline(), this.cat.nextDeadline()].filter(
        (d): d is number => d !== null,
      );
      const nd = this.frozen || !ds.length ? null : Math.min(...ds);
      if (nd !== null)
        this.wakeTimer = window.setTimeout(() => this.wake(), Math.max(0, nd - now) + 5);
    }
  };

  /** Update character sprites; true if anything visible changed. */
  private syncChars(now: number): boolean {
    const sim = this.sim;
    if (!sim) return false;
    const rooms = new Map(this.placed.map((r) => [r.id, r]));
    let changed = false;
    for (const [id, v] of this.views) {
      const c = sim.chars.get(id);
      if (!c || c.gone || !rooms.has(c.projectId)) {
        v.g.destroy();
        this.views.delete(id);
        changed = true;
      }
    }
    this.layoutLabels(sim, rooms);
    for (const c of sim.chars.values()) {
      const r = rooms.get(c.projectId);
      if (c.gone || !r) continue;
      let v = this.views.get(c.id);
      if (!v) {
        const g = new Graphics();
        g.label = `char:${c.id}`;
        this.objectLayer.addChild(g);
        v = { g, drawn: "", placed: "" };
        this.views.set(c.id, v);
      }
      const anim = sim.visibleAnim(c);
      const fr = frameAt(anim, now);
      const drawn = `${anim}|${fr}|${c.dir}`;
      if (drawn !== v.drawn) {
        drawCharacter(v.g, lookFor(c.id), anim, fr, c.dir, !!c.agentId);
        v.drawn = drawn;
        changed = true;
      }
      const { x: gx, y: gy } = worldOf(c, r);
      const p = toScreen(gx + 0.5, gy + 0.5);
      const placed = `${p.x},${p.y}`;
      if (placed !== v.placed) {
        v.g.position.set(p.x, p.y);
        // seated on a lobby sofa: drawn just in front of the sofa sprite (one sprite, deep)
        const seat = c.lobby
          ? this.decorDepth.get(`${Math.round(gx)},${Math.round(gy)}`)
          : undefined;
        v.g.zIndex = seat !== undefined ? seat + 10 : Math.floor((gx + gy) * 100) + 50;
        v.placed = placed;
        changed = true;
      }
      if (this.syncBalloon(c.id, sim, c, p.x, p.y, now)) changed = true;
      if (
        c.agentId &&
        this.syncLabel(c, p.x, p.y - labelOffset(this.labelLevel.get(c.id) ?? 0) + 16)
      )
        changed = true;
    }
    for (const [id, l] of this.labels) {
      const c = sim.chars.get(id);
      if (!c || c.gone || !rooms.has(c.projectId)) {
        l.g.destroy();
        this.labels.delete(id);
        changed = true;
      }
    }
    if (this.syncPapers(sim, rooms)) changed = true;
    if (this.syncBins(sim, rooms)) changed = true;
    if (this.syncBoards(rooms)) changed = true;
    if (this.syncProjectBoards(rooms)) changed = true;
    if (this.syncEffects(rooms, now)) changed = true;
    if (this.syncLines(sim)) changed = true;
    for (const [id, b] of this.balloons) {
      const c = sim.chars.get(id);
      if (!c || c.gone || !rooms.has(c.projectId) || !sim.balloonOf(c)) {
        b.g.destroy();
        this.balloons.delete(id);
        changed = true;
      }
    }
    if (this.declutterBalloons()) changed = true;
    if (this.syncAlarms(sim, rooms, now)) changed = true;
    if (this.syncCat(now)) changed = true;
    if (this.syncStations(sim, now)) changed = true;
    if (this.syncPlaques(rooms)) changed = true;
    return changed;
  }

  /** A station animates (frame 0/1, 2 fps) while a character works at its access tile. */
  private syncStations(sim: CharacterSim, now: number): boolean {
    const busy = new Set<string>();
    for (const c of sim.chars.values()) {
      if (c.gone || c.path.length) continue;
      if (c.mode !== "working" && c.mode !== "desk") continue;
      if (c.mode === "desk" && c.anim !== "sit_type") continue;
      busy.add(`${c.projectId}:${Math.round(c.x)},${Math.round(c.y)}`);
    }
    let changed = false;
    const tick = Math.floor(now / 500) % 2;
    for (const v of this.stationViews.values()) {
      const on = busy.has(`${v.r.id}:${v.s.access.x},${v.s.access.y}`);
      const f = on ? tick : 0;
      if (f === v.frame) continue;
      drawStation(v.s, v.r.ox, v.r.oy, f, v.g);
      v.frame = f;
      changed = true;
    }
    return changed;
  }

  // ---- cat, trophies, levels (Faz 9) ----

  private catWorld() {
    const size = buildingSize(Math.max(1, this.placed.length));
    const hour = this.hourOverride ?? new Date().getHours() + new Date().getMinutes() / 60;
    return {
      rooms: this.placed,
      chars: this.sim?.list() ?? [],
      w: size.w,
      h: size.h,
      night: nightFactor(hour) >= 1,
    };
  }

  private syncCat(now: number): boolean {
    const g = this.catG;
    const bg = this.catBalloon;
    if (!g || !bg) return false;
    const cat = this.cat;
    const anim = cat.visibleAnim();
    const frame = anim === "sleep" ? Math.floor(now / 900) % 2 : Math.floor(now / 160) % 2;
    const heart = now - this.heartAt < 1500 ? Math.floor((now - this.heartAt) / 150) : -1;
    const balloon = cat.balloon();
    // hiding: the eyes peek out at the front edge of the desk
    const p =
      anim === "hide" ? toScreen(cat.x + 0.5, cat.y + 1.05) : toScreen(cat.x + 0.5, cat.y + 0.5);
    const drawn = `${anim}|${frame}|${cat.dir}|${cat.mood}|${heart}|${balloon}|${p.x},${p.y}`;
    if (drawn === this.catDrawn) return false;
    this.catDrawn = drawn;
    drawCat(g, anim, frame, cat.dir, cat.mood, cat.balloon() === "mrrr");
    if (heart >= 0) drawHeart(g, now - this.heartAt);
    g.position.set(Math.round(p.x), Math.round(p.y));
    // on / under a desk the cat belongs to that desk's depth
    g.zIndex = Math.floor((cat.x + cat.y + (anim === "hide" ? 1 : 0)) * 100) + 60;
    bg.clear();
    if (balloon) {
      drawBalloon(bg, balloon === "mrrr" ? "heart" : "question", tr(balloon), true, false);
      bg.position.set(Math.round(p.x), Math.round(p.y) - 12);
    }
    return true;
  }

  /** Cat under the mouse? (generous hit box: it is small) */
  private catAt(px: number, py: number): boolean {
    if (!this.catG) return false;
    const wx = (px - this.cam.x) / this.cam.zoom;
    const wy = (py - this.cam.y) / this.cam.zoom;
    return Math.abs(wx - this.catG.x) <= 8 && wy <= this.catG.y + 2 && wy >= this.catG.y - 14;
  }

  petCat() {
    const now = this.clock();
    this.cat.pet(now);
    this.heartAt = now;
    this.onCat?.("pet");
    this.wake();
  }

  /** XP / badges changed: trophy case, lobby level, room door plaques. */
  setLevels(global: number, earned: number, projects: Map<string, number>) {
    this.levels = { global, earned, projects };
    if (this.trophy) drawTrophyCase(this.trophy, earned, global);
    this.wake();
    this.requestRender();
  }

  private syncPlaques(rooms: Map<string, PlacedRoom>): boolean {
    let changed = false;
    for (const [id, v] of this.plaques)
      if (!rooms.has(id)) {
        v.g.destroy();
        this.plaques.delete(id);
        changed = true;
      }
    for (const [id, r] of rooms) {
      const level = this.levels.projects.get(id) ?? 1;
      let v = this.plaques.get(id);
      if (v && v.level === level) continue;
      if (!v) {
        const g = new Graphics();
        g.label = `level:${id}`;
        // on the floor edge in front of the door (front-right corner)
        const q = toScreen(r.ox + ROOM_W, r.oy + DOOR_Y + 2);
        g.position.set(Math.round(q.x) + 2, Math.round(q.y) - 4);
        this.overlayLayer.addChild(g);
        v = { g, level: 0 };
        this.plaques.set(id, v);
      }
      drawLevelPlaque(v.g, level);
      v.level = level;
      changed = true;
    }
    return changed;
  }

  private syncBalloon(
    id: string,
    sim: CharacterSim,
    c: Parameters<CharacterSim["balloonOf"]>[0],
    x: number,
    y: number,
    now: number,
  ): boolean {
    const b = sim.balloonOf(c);
    if (!b) return false;
    let v = this.balloons.get(id);
    if (!v) {
      const g = new Graphics();
      g.label = `balloon:${id}`;
      this.overlayLayer.addChild(g);
      v = { g, drawn: "", bx: x, by: y };
      this.balloons.set(id, v);
    }
    const pulseOn = b.pulse && Math.floor(now / 500) % 2 === 0;
    const drawn = `${b.icon}|${b.full ? b.text : ""}|${pulseOn}`;
    let changed = false;
    if (drawn !== v.drawn) {
      drawBalloon(v.g, b.icon, b.text, b.full, pulseOn);
      v.drawn = drawn;
      changed = true;
    }
    // the one answering in a chat speaks one line higher, so the two balloons never overlap
    const reply = c.mode === "chat" && c.anim !== "wave" ? 14 : 0;
    const head =
      (c.agentId
        ? labelOffset(this.labelLevel.get(c.id) ?? 0) + LABEL_H
        : c.anim === "sit" || c.anim === "sit_type"
          ? 26
          : 29) + reply; // above the hair, not over it
    // where it wants to be; declutterBalloons() decides where it goes
    v.bx = x;
    v.by = y - head;
    return changed;
  }

  /** Balloons of characters standing close together lift until they no longer overlap: the one
   *  nearest the front keeps its place, the ones behind move up (deterministic, ≤ 30 balloons). */
  private declutterBalloons(): boolean {
    const items = [...this.balloons.entries()]
      .map(([id, v]) => {
        const b = v.g.getLocalBounds();
        return { id, v, x0: v.bx + b.minX, w: b.maxX - b.minX, h: b.maxY - b.minY, top: b.minY };
      })
      .sort((a, b) => b.v.by - a.v.by || a.id.localeCompare(b.id));
    const placed: { x0: number; x1: number; y0: number; y1: number }[] = [];
    let changed = false;
    for (const it of items) {
      let y = it.v.by;
      for (let guard = 0; guard < 8; guard++) {
        const y0 = y + it.top;
        const hit = placed.find(
          (p) => it.x0 < p.x1 && it.x0 + it.w > p.x0 && y0 < p.y1 && y0 + it.h > p.y0,
        );
        if (!hit) break;
        y = hit.y0 - it.h - 1 - it.top;
      }
      placed.push({ x0: it.x0, x1: it.x0 + it.w, y0: y + it.top, y1: y + it.top + it.h });
      if (it.v.g.x !== it.v.bx || it.v.g.y !== y) {
        it.v.g.position.set(it.v.bx, y);
        changed = true;
      }
    }
    return changed;
  }

  /** Rooms with someone waiting for permission blink red (§5.7.1). */
  private syncAlarms(sim: CharacterSim, rooms: Map<string, PlacedRoom>, now: number): boolean {
    const waiting = new Set(
      sim
        .list()
        .filter((c) => c.waiting && !c.gone)
        .map((c) => c.projectId),
    );
    const on = Math.floor(now / 500) % 2 === 0;
    let changed = false;
    for (const [id, g] of this.alarms)
      if (!waiting.has(id) || !rooms.has(id)) {
        g.destroy();
        this.alarms.delete(id);
        changed = true;
      }
    for (const id of waiting) {
      const r = rooms.get(id);
      if (!r) continue;
      let g = this.alarms.get(id);
      if (!g) {
        g = new Graphics();
        drawRoomAlarm(g, r.ox, r.oy);
        this.floorLayer.addChild(g);
        this.alarms.set(id, g);
        changed = true;
      }
      if (g.visible !== on) {
        g.visible = on;
        changed = true;
      }
    }
    return changed;
  }

  /** Keys of the characters linked to the hovered one: its whole team (boss) or its chain up. */
  private linkedTo(sim: CharacterSim, id: string): [string, string][] {
    const c = sim.chars.get(id);
    if (!c || c.gone) return [];
    const pairs: [string, string][] = [];
    if (c.agentId) {
      let cur: typeof c | undefined = c;
      while (cur?.parentId) {
        const parent = sim.chars.get(cur.parentId);
        if (!parent || parent.gone) break;
        pairs.push([cur.id, parent.id]);
        cur = parent;
      }
    } else {
      for (const s of sim.subagentsOf(c.sessionId))
        if (s.parentId && s.mode !== "leaving") pairs.push([s.id, s.parentId]);
    }
    return pairs;
  }

  /** Line fade/pin timing uses wall-clock time (works in replay freeze mode too). */
  private linesFading(now = performance.now()): boolean {
    return (!!this.fadeFrom && now - this.fadeFrom.at < 300) || now < this.pinnedUntil + 300;
  }

  /** Visible team lines (for tests): [child, parent] pairs and their alpha. */
  get teamLines(): { pairs: [string, string][]; alpha: number } {
    const pairs = this.lines.visible
      ? (this.linesDrawn
          .split(";")
          .filter(Boolean)
          .map((p) => p.split(">")) as [string, string][])
      : [];
    return { pairs, alpha: this.lines.visible ? this.lines.alpha : 0 };
  }

  /** Dotted boss–worker lines (§5.7.12): only while the mouse is over a character, then fade 300 ms. */
  private syncLines(sim: CharacterSim): boolean {
    const now = performance.now();
    let id = this.hoverId;
    if (!id && now < this.pinnedUntil && this.fadeFrom) id = this.fadeFrom.id;
    let alpha = 1;
    if (!id && this.fadeFrom) {
      const k = (now - this.fadeFrom.at) / 300;
      if (k < 1) {
        id = this.fadeFrom.id;
        alpha = Math.min(1, Math.max(0, 1 - k));
      }
    }
    const pairs = id ? this.linkedTo(sim, id) : [];
    const pos = (k: string) => {
      const v = this.views.get(k);
      if (!v) return null;
      const small = !!sim.chars.get(k)?.agentId;
      return { x: Math.round(v.g.x), y: Math.round(v.g.y - (small ? 7 : 10)) };
    };
    const segs = pairs.map(([a, b]) => [a, b, pos(a), pos(b)] as const).filter((s) => s[2] && s[3]);
    const highlight = new Set(id ? [id, ...pairs.flat()] : []);
    let changed = false;
    for (const [k, l] of this.labels) {
      const tint = highlight.has(k) ? 0xfee761 : 0xffffff;
      if (l.g.tint !== tint) {
        l.g.tint = tint;
        changed = true;
      }
    }
    const key =
      segs.map(([a, b, p, q]) => `${a}>${b}@${p!.x},${p!.y},${q!.x},${q!.y}`).join(";") +
      `|${alpha.toFixed(2)}`;
    if (key === this.linesKey) return changed;
    this.linesKey = key;
    this.lines.clear();
    for (const [, b, p, q] of segs) {
      const color = lookFor(sim.chars.get(b)?.sessionId ?? b).shirt;
      const dx = q!.x - p!.x;
      const dy = q!.y - p!.y;
      const n = Math.max(1, Math.abs(dx), Math.abs(dy));
      for (let i = 0; i <= n; i += 3)
        this.lines
          .rect(Math.round(p!.x + (dx * i) / n), Math.round(p!.y + (dy * i) / n), 1, 1)
          .fill(color);
    }
    this.lines.alpha = alpha;
    this.lines.visible = segs.length > 0 && alpha > 0;
    this.linesDrawn = segs.map(([a, b]) => `${a}>${b}`).join(";");
    return true;
  }

  setContext(rows: { sessionId: string; used: number; window: number; ts: number }[]) {
    this.context = new Map(rows.map((r) => [r.sessionId, r]));
    this.wake();
  }

  setRoomTokens(rows: { id: string; total: number }[]) {
    this.roomTokens = new Map(rows.map((r) => [r.id, r.total]));
    this.wake();
  }

  /** Fill ratio of a session's bin (0 after a compaction until a newer message arrives). */
  binFill(sessionId: string): { ratio: number; used: number; window: number } | null {
    const c = this.sim?.chars.get(sessionId);
    const x = this.context.get(sessionId);
    if (!c || !x) return null;
    // compactedAt is sim time; ts of the usage row is wall time (both ms since epoch)
    if (c.compactedAt !== null && x.ts <= c.compactedAt)
      return { ratio: 0, used: 0, window: x.window };
    return { ratio: Math.min(1.5, x.used / Math.max(1, x.window)), used: x.used, window: x.window };
  }

  private syncBins(sim: CharacterSim, rooms: Map<string, PlacedRoom>): boolean {
    let changed = false;
    const want = new Map<
      string,
      { sessionId: string; projectId: string; tile: { x: number; y: number } }
    >();
    for (const c of sim.chars.values()) {
      const t = binTile(c.desk);
      if (c.agentId || c.gone || !t || !rooms.has(c.projectId) || !this.context.has(c.id)) continue;
      want.set(`${c.projectId}:${c.desk}`, { sessionId: c.id, projectId: c.projectId, tile: t });
    }
    for (const [k, b] of this.bins)
      if (!want.has(k)) {
        b.g.destroy();
        this.bins.delete(k);
        changed = true;
      }
    let overflow = false;
    for (const [k, w] of want) {
      let b = this.bins.get(k);
      const r = rooms.get(w.projectId)!;
      if (!b) {
        const g = new Graphics();
        g.label = `bin:${w.sessionId}`;
        const p = toScreen(r.ox + w.tile.x + 0.3, r.oy + w.tile.y + 0.7);
        g.position.set(Math.round(p.x), Math.round(p.y));
        g.zIndex = Math.floor((r.ox + w.tile.x + r.oy + w.tile.y + 1) * 100) + 40;
        this.objectLayer.addChild(g);
        b = { g, drawn: "", sessionId: w.sessionId };
        this.bins.set(k, b);
      }
      b.sessionId = w.sessionId;
      b.g.label = `bin:${w.sessionId}`;
      const f = this.binFill(w.sessionId);
      const level = f ? Math.min(4, Math.floor(f.ratio * 5)) : 0;
      if (level >= 4) overflow = true;
      const jitter = level >= 4 ? Math.floor(performance.now() / 250) % 2 : 0;
      const drawn = `${level}|${jitter}`;
      if (drawn !== b.drawn) {
        drawBin(b.g, level, jitter);
        b.drawn = drawn;
        changed = true;
      }
    }
    // overflowing bins tremble: a slow 4 fps timer, not the frame loop
    window.clearTimeout(this.jitterTimer);
    if (overflow && !this.frozen) this.jitterTimer = window.setTimeout(() => this.wake(), 250);
    return changed;
  }

  private syncBoards(rooms: Map<string, PlacedRoom>): boolean {
    let changed = false;
    for (const [id, r] of rooms) {
      let b = this.boards.get(id);
      if (!b) {
        const g = new Graphics();
        g.label = `board:${id}`;
        const p = toScreen(r.ox + 6, r.oy);
        g.position.set(Math.round(p.x), Math.round(p.y - WALL_TILES * TILE_H + 22));
        this.floorLayer.addChild(g);
        b = { g, drawn: "" };
        this.boards.set(id, b);
      }
      const text = formatTokens(this.roomTokens.get(id) ?? 0);
      if (text !== b.drawn) {
        drawTokenBoard(b.g, text);
        b.drawn = text;
        changed = true;
      }
    }
    return changed;
  }

  setBoards(rows: Board[]) {
    this.projectBoards = new Map(rows.map((b) => [b.projectId, b]));
    this.wake();
  }

  /** Commit: desk bell + confetti; push: rocket (the sim raises arms); phase done: banner + confetti. */
  celebrate(c: Celebration) {
    this.effects.push({ ...c, id: ++this.effectSeq, g: null, drawn: "" });
    this.wake();
  }

  /** Celebrations still playing (tests / QA). */
  activeEffects(now = this.clock()): { projectId: string; kind: string; text: string }[] {
    return this.effects
      .filter((e) => now >= e.ts && now - e.ts < CELEBRATION_MS[e.kind])
      .map(({ projectId, kind, text }) => ({ projectId, kind, text }));
  }

  private effectsActive(now: number): boolean {
    return this.effects.some((e) => now - e.ts < CELEBRATION_MS[e.kind]);
  }

  private syncProjectBoards(rooms: Map<string, PlacedRoom>): boolean {
    let changed = false;
    for (const [id, v] of this.boardViews)
      if (!rooms.has(id)) {
        v.g.destroy();
        this.boardViews.delete(id);
        changed = true;
      }
    for (const [id, r] of rooms) {
      const b = this.projectBoards.get(id);
      const p = b?.progress ?? null;
      const gi = b?.git ?? null;
      const key = JSON.stringify([p?.done, p?.total, gi?.branch, gi?.dirty, gi?.ahead, gi?.behind]);
      let v = this.boardViews.get(id);
      if (v && v.key === key) continue;
      if (!v) {
        const g = new Graphics();
        g.label = `project-board:${id}`;
        // left back wall, from the corner over the low test bench (y 0..3.6)
        const q = toScreen(r.ox, r.oy + 3.6);
        g.position.set(Math.round(q.x), Math.round(q.y));
        this.floorLayer.addChild(g);
        v = { g, key: "" };
        this.boardViews.set(id, v);
      }
      drawProjectBoard(
        v.g,
        p ? { done: p.done, total: p.total } : null,
        gi ? { branch: gi.branch, dirty: gi.dirty, ahead: gi.ahead, behind: gi.behind } : null,
      );
      v.key = key;
      changed = true;
    }
    return changed;
  }

  private syncEffects(rooms: Map<string, PlacedRoom>, now: number): boolean {
    let changed = false;
    const keep: typeof this.effects = [];
    for (const e of this.effects) {
      const t = now - e.ts;
      const r = rooms.get(e.projectId);
      const over = t >= CELEBRATION_MS[e.kind];
      if (over || !r || t < 0) {
        if (e.g) {
          e.g.destroy();
          e.g = null;
          changed = true;
        }
        if (!over && t < 0) keep.push(e);
        continue;
      }
      keep.push(e);
      const step = Math.floor(t / 40);
      const drawn = `${step}`;
      if (!e.g) {
        e.g = new Graphics();
        e.g.label = `celebrate:${e.kind}:${e.projectId}`;
        this.overlayLayer.addChild(e.g);
      }
      if (drawn === e.drawn) continue;
      e.drawn = drawn;
      changed = true;
      const g = e.g;
      g.clear();
      if (e.kind === "commit") {
        // bell on the desk of a character in the room (first desk otherwise)
        const c = this.sim
          ?.list()
          .find((x) => x.projectId === e.projectId && !x.agentId && x.desk !== null);
        const d = DESK_STATIONS[c?.desk ?? 0];
        const q = toScreen(r.ox + d.x + 0.5, r.oy + d.y + 0.5);
        g.position.set(Math.round(q.x), Math.round(q.y - 10));
        drawBell(g, t);
        drawConfetti(g, t, 16, 14, 34);
      } else if (e.kind === "push") {
        const q = toScreen(r.ox + ROOM_W / 2, r.oy + ROOM_H / 2);
        g.position.set(Math.round(q.x), Math.round(q.y - WALL_TILES * TILE_H));
        drawRocket(g, t, Math.min(90, (t / 1000) ** 2 * 14));
      } else {
        const q = toScreen(r.ox + ROOM_W / 2, r.oy + ROOM_H / 2);
        g.position.set(Math.round(q.x), Math.round(q.y - WALL_TILES * TILE_H));
        drawConfetti(g, t, 40, 70, 60);
        drawBanner(g, tr("FAZ {n} TAMAM!", { n: e.text }));
      }
    }
    this.effects = keep;
    return changed;
  }

  private hit(g: Graphics | null, wx: number, wy: number): boolean {
    if (!g) return false;
    const b = g.getLocalBounds();
    return wx >= g.x + b.minX && wx <= g.x + b.maxX && wy >= g.y + b.minY && wy <= g.y + b.maxY;
  }

  /** Phase / git board or the newspaper stand under the mouse. */
  private wallThingAt(px: number, py: number): Selection {
    const wx = (px - this.cam.x) / this.cam.zoom;
    const wy = (py - this.cam.y) / this.cam.zoom;
    if (this.hit(this.stand, wx, wy)) return { type: "gazette" };
    if (this.hit(this.trophy, wx, wy)) return { type: "trophies" };
    if (this.hit(this.elevatorG, wx, wy)) return { type: "elevator" };
    for (const [id, v] of this.boardViews)
      if (v.g.width > 0 && this.hit(v.g, wx, wy)) return { type: "board", projectId: id };
    return null;
  }

  private boardTipAt(px: number, py: number): string | null {
    const s = this.wallThingAt(px, py);
    if (s?.type === "gazette") return tr("Ofis Gazetesi: okumak için tıkla");
    if (s?.type === "elevator")
      return this.archiveFloor
        ? tr("Asansör: ofise dön")
        : tr("Asansör: Arşiv katına in ({n} oda)", { n: this.archivedCount });
    if (s?.type !== "board") return null;
    const b = this.projectBoards.get(s.projectId);
    const parts: string[] = [];
    if (b?.progress) {
      const p = b.progress;
      parts.push(
        tr("Faz {a}/{b} bitti", { a: p.done, b: p.total }) +
          (p.current ? tr(" · sıradaki: {n}", { n: p.current }) : ""),
      );
    }
    if (b?.git) {
      const g = b.git;
      const ab = g.upstream ? ` · ↑${g.ahead} ↓${g.behind}` : tr(" · upstream yok");
      parts.push(`${g.branch} · ${tr("{n} değişiklik", { n: g.dirty })}${ab}`);
    }
    return parts.join(" — ") || null;
  }

  /** Bin under the mouse → "Bağlam: ~%63 (126k / 200k)". */
  private binAt(px: number, py: number): string | null {
    const wx = (px - this.cam.x) / this.cam.zoom;
    const wy = (py - this.cam.y) / this.cam.zoom;
    for (const b of this.bins.values()) {
      const g = b.g;
      if (wx >= g.x - 5 && wx <= g.x + 5 && wy >= g.y - 13 && wy <= g.y + 1) {
        const f = this.binFill(b.sessionId);
        if (!f) return null;
        const k = (n: number) => (n >= 1_000_000 ? formatTokens(n) : `${Math.round(n / 1000)}k`);
        return tr("Bağlam: yaklaşık %{pct} ({used} / {window})", {
          pct: Math.round(f.ratio * 100),
          used: k(f.used),
          window: k(f.window),
        });
      }
    }
    return null;
  }

  /** Greedy stacking: a tag moves one level up while it overlaps a tag already placed. */
  private layoutLabels(sim: CharacterSim, rooms: Map<string, PlacedRoom>) {
    const items = sim
      .list()
      .filter((c) => c.agentId && !c.gone && rooms.has(c.projectId))
      .map((c) => {
        const r = rooms.get(c.projectId)!;
        const g = worldOf(c, r);
        const p = toScreen(g.x + 0.5, g.y + 0.5);
        const w = measure(ellipsize(c.agentType, 70)) + 4;
        return { id: c.id, x: Math.round(p.x - w / 2), y: Math.round(p.y), w };
      })
      .sort((a, b) => b.y - a.y || a.x - b.x);
    const placed: { x: number; y: number; w: number }[] = [];
    this.labelLevel.clear();
    for (const it of items) {
      let level = 0;
      const top = () => it.y - labelOffset(level) - LABEL_H;
      const hit = () =>
        placed.some(
          (q) => it.x < q.x + q.w + 1 && q.x < it.x + it.w + 1 && Math.abs(top() - q.y) < LABEL_H,
        );
      while (level < 4 && hit()) level++;
      placed.push({ x: it.x, y: top(), w: it.w });
      this.labelLevel.set(it.id, level);
    }
  }

  private syncLabel(c: { id: string; agentType: string }, x: number, y: number): boolean {
    let l = this.labels.get(c.id);
    if (!l) {
      const g = new Graphics();
      g.label = `agent-label:${c.id}`;
      this.overlayLayer.addChild(g);
      l = { g, drawn: "" };
      this.labels.set(c.id, l);
    }
    let changed = false;
    if (l.drawn !== c.agentType) {
      drawAgentLabel(l.g, c.agentType);
      l.drawn = c.agentType;
      changed = true;
    }
    if (l.g.x !== x || l.g.y !== y - 16) {
      l.g.position.set(x, y - 16);
      changed = true;
    }
    return changed;
  }

  private syncPapers(sim: CharacterSim, rooms: Map<string, PlacedRoom>): boolean {
    let changed = false;
    const live = new Set(sim.papers.map((p) => p.id));
    for (const [id, g] of this.paperViews)
      if (!live.has(id)) {
        g.destroy();
        this.paperViews.delete(id);
        changed = true;
      }
    const onTile = new Map<string, number>();
    for (const p of sim.papers) {
      const r = rooms.get(p.projectId);
      const k = `${p.projectId}:${p.x},${p.y}`;
      const n = onTile.get(k) ?? 0;
      onTile.set(k, n + 1);
      if (!r || this.paperViews.has(p.id)) continue;
      const g = new Graphics();
      g.label = `paper:${p.id}`;
      drawPaper(g);
      const at = toScreen(r.ox + p.x + 0.5, r.oy + p.y + 0.5);
      g.position.set(at.x - 6 + n * 5, at.y - 10 - n * 2);
      g.zIndex = Math.floor((r.ox + p.x + r.oy + p.y) * 100) + 60;
      this.objectLayer.addChild(g);
      this.paperViews.set(p.id, g);
      changed = true;
    }
    return changed;
  }

  /** Mouse over the scene (CSS pixels): which character, for the team lines. */
  hoverAt(px: number, py: number) {
    const id = this.charAt(px, py);
    this.setHover(id);
    if (!id && this.catAt(px, py)) {
      this.onTooltip?.(
        tr("{name} · {mood} (sevmek için tıkla)", { name: this.catName, mood: tr(this.cat.mood) }),
        px / this.dpr,
        py / this.dpr,
      );
      return;
    }
    this.onTooltip?.(
      id ? null : (this.binAt(px, py) ?? this.boardTipAt(px, py)),
      px / this.dpr,
      py / this.dpr,
    );
  }

  setHover(id: string | null) {
    if (id === this.hoverId) return;
    if (this.hoverId) this.fadeFrom = { id: this.hoverId, at: performance.now() };
    this.hoverId = id;
    this.wake();
  }

  /** Touch / mini window: show the lines of a tapped character for 3 s. */
  pinLines(id: string) {
    this.fadeFrom = { id, at: performance.now() + 3000 };
    this.pinnedUntil = performance.now() + 3000;
    this.wake();
  }

  private charAt(px: number, py: number): string | null {
    const wx = (px - this.cam.x) / this.cam.zoom;
    const wy = (py - this.cam.y) / this.cam.zoom;
    let best: { id: string; z: number } | null = null;
    for (const [id, v] of this.views) {
      const g = v.g;
      const small = id.includes("#");
      const top = small ? 15 : 26;
      if (wx >= g.x - 6 && wx <= g.x + 6 && wy >= g.y - top && wy <= g.y + 2)
        if (!best || g.zIndex > best.z) best = { id, z: g.zIndex };
    }
    return best?.id ?? null;
  }

  focusChar(sessionId: string, zoom = 3) {
    const c = this.sim?.chars.get(sessionId);
    const r = c && this.placed.find((p) => p.id === c.projectId);
    if (!c || !r) return;
    const g = worldOf(c, r);
    const p = toScreen(g.x + 0.5, g.y + 0.5);
    this.userTouchedCamera = true;
    this.setCamera({
      zoom,
      x: Math.round(this.viewW / 2 - p.x * zoom),
      y: Math.round(this.viewH / 2 - (p.y - 12) * zoom),
    });
  }

  focusProject(projectId: string, zoom = 3) {
    const i = this.placed.findIndex((p) => p.id === projectId);
    if (i >= 0) {
      this.userTouchedCamera = true;
      this.focusRoom(i, zoom);
    }
  }

  /** Hit test in screen (CSS) pixels: a character first, then a room. */
  pick(px: number, py: number): Selection {
    const wx = (px - this.cam.x) / this.cam.zoom;
    const wy = (py - this.cam.y) / this.cam.zoom;
    let paper: { p: NonNullable<CharacterSim["papers"]>[number]; d: number } | null = null;
    for (const p of this.sim?.papers ?? []) {
      const g = this.paperViews.get(p.id);
      if (!g || wx < g.x - 4 || wx > g.x + 4 || wy < g.y - 4 || wy > g.y + 4) continue;
      const d = Math.abs(wx - g.x) + Math.abs(wy - g.y);
      if (!paper || d < paper.d) paper = { p, d };
    }
    if (paper) return { type: "paper", agentType: paper.p.agentType, text: paper.p.text };
    if (this.catAt(px, py)) {
      this.petCat();
      return { type: "cat" };
    }
    const wall = this.wallThingAt(px, py);
    if (wall) return wall;
    const id = this.charAt(px, py);
    if (id) {
      if (this.frameMs > 0 || matchMedia("(hover: none)").matches) this.pinLines(id);
      return { type: "char", sessionId: this.sim?.chars.get(id)?.sessionId ?? id };
    }
    const i = this.roomAtScreen(px, py);
    return i >= 0 ? { type: "room", projectId: this.placed[i].id } : null;
  }

  /** Characters currently drawn (tests / QA). */
  get characterViews(): { sessionId: string; x: number; y: number }[] {
    return [...this.views].map(([sessionId, v]) => ({ sessionId, x: v.g.x, y: v.g.y }));
  }

  private applyDayNight() {
    const hour = this.hourOverride ?? new Date().getHours() + new Date().getMinutes() / 60;
    // name plates and signs stay readable at night: tint only floors and furniture
    const ambient = ambientTint(hour);
    this.floorLayer.tint = ambient;
    this.objectLayer.tint = ambient;
    for (const r of this.placed) {
      const room = this.rooms.find((x) => x.id === r.id);
      const on = roomLightsOn(hour, room?.activeSessions ?? 0);
      for (const c of this.objectLayer.children)
        if (c.label.startsWith(`room:${r.id}:`)) c.tint = on ? 0xffffff : C.steel;
      const shell = this.floorLayer.children.find((c) => c.label === `room:${r.id}`);
      if (shell) shell.tint = on ? 0xffffff : C.steel;
    }
    this.requestRender();
  }

  // ---- camera ----
  private applyCamera() {
    this.requestRender();
  }

  /** Pixel-perfect output: the canvas is rendered at 1 world pixel = 1 canvas pixel and the
   *  browser upscales it by the integer zoom with `image-rendering: pixelated`. The camera
   *  remainder (0..zoom-1 CSS px) is applied as an integer CSS translate. */
  renderNow() {
    const { zoom, x, y } = this.cam;
    const bw = Math.ceil(this.viewW / zoom) + 2;
    const bh = Math.ceil(this.viewH / zoom) + 2;
    const r = this.app.renderer;
    if (r.width !== bw || r.height !== bh) r.resize(bw, bh);
    const wx = Math.floor(x / zoom);
    const wy = Math.floor(y / zoom);
    this.world.position.set(wx, wy);
    const st = this.app.canvas.style;
    const d = this.dpr;
    st.width = `${(bw * zoom) / d}px`;
    st.height = `${(bh * zoom) / d}px`;
    st.transform = `translate(${(x - wx * zoom) / d}px, ${(y - wy * zoom) / d}px)`;
    this.app.render();
  }

  setCamera(c: Camera) {
    this.cam = c;
    this.applyCamera();
  }

  /** World-space pixel rect for tiles (x, y, w, h), including wall height. */
  private tileRect(x: number, y: number, w: number, h: number) {
    const left = toScreen(x, y + h).x;
    const right = toScreen(x + w, y).x;
    const top = toScreen(x, y).y - WALL_TILES * TILE_H - 20;
    const bottom = toScreen(x + w, y + h).y;
    return { x: left, y: top, w: right - left, h: bottom - top };
  }

  focusBuilding() {
    const s = buildingSize(Math.max(1, this.placed.length));
    this.setCamera(fit(this.tileRect(0, 0, s.w, s.h), this.viewW, this.viewH));
  }

  focusRoom(index: number, zoom = 3) {
    const r = this.placed[index];
    if (!r) return;
    this.setCamera(fit(this.tileRect(r.ox, r.oy, ROOM_W, ROOM_H), this.viewW, this.viewH, zoom));
  }

  roomAtScreen(px: number, py: number): number {
    const wx = (px - this.cam.x) / this.cam.zoom;
    const wy = (py - this.cam.y) / this.cam.zoom;
    const t = toTile(wx, wy);
    return this.placed.findIndex(
      (r) => t.x >= r.ox && t.x < r.ox + ROOM_W && t.y >= r.oy && t.y < r.oy + ROOM_H,
    );
  }

  /** Stop / resume all drawing (the simulation catches up from its clock on resume). */
  setPaused(p: boolean) {
    if (p === this.paused) return;
    this.paused = p;
    window.clearTimeout(this.wakeTimer);
    if (!p) {
      this.wake();
      this.requestRender();
    }
  }

  requestRender() {
    if (this.renderQueued || this.paused) return;
    this.renderQueued = true;
    requestAnimationFrame(() => {
      this.renderQueued = false;
      this.renderNow();
    });
  }

  private bindInput() {
    const el = this.app.canvas;
    let drag: { x: number; y: number } | null = null;
    let downAt: { x: number; y: number } | null = null;
    const stamp = () => (this.lastInteraction = Date.now());
    /** Pointer position inside the host, in device pixels. */
    const at = (e: MouseEvent): [number, number] => {
      const r = el.parentElement!.getBoundingClientRect();
      return [(e.clientX - r.left) * this.dpr, (e.clientY - r.top) * this.dpr];
    };
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      stamp();
      drag = { x: e.clientX * this.dpr, y: e.clientY * this.dpr };
      downAt = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) {
        this.hoverAt(...at(e));
        return;
      }
      this.userTouchedCamera = true;
      const nx = e.clientX * this.dpr;
      const ny = e.clientY * this.dpr;
      this.setCamera(pan(this.cam, nx - drag.x, ny - drag.y));
      drag = { x: nx, y: ny };
    };
    const up = (e: PointerEvent) => {
      drag = null;
      if (downAt && Math.abs(e.clientX - downAt.x) + Math.abs(e.clientY - downAt.y) < 4) {
        this.onSelect?.(this.pick(...at(e)));
      }
      downAt = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stamp();
      this.userTouchedCamera = true;
      this.setCamera(zoomAt(this.cam, e.deltaY < 0 ? 1 : -1, ...at(e)));
    };
    const dbl = (e: MouseEvent) => {
      const i = this.roomAtScreen(...at(e));
      if (i >= 0) {
        this.userTouchedCamera = true;
        this.focusRoom(i);
      }
    };
    const key = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (/^[0-9]$/.test(e.key)) stamp();
      if (e.key === "0") {
        this.userTouchedCamera = false;
        this.focusBuilding();
      } else if (/^[1-9]$/.test(e.key)) {
        this.userTouchedCamera = true;
        this.focusRoom(Number(e.key) - 1);
      }
    };
    el.addEventListener("pointerdown", down);
    el.addEventListener("pointermove", move);
    const leave = () => this.setHover(null);
    el.addEventListener("pointerleave", leave);
    el.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", dbl);
    window.addEventListener("keydown", key);
    this.cleanup.push(() => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerleave", leave);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", dbl);
      window.removeEventListener("keydown", key);
    });
  }
}
