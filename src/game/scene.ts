// Building scene: layers, depth sorting, camera input, render-on-demand.
import { Application, Container, Graphics } from "pixi.js";
import { buildingSize, LOBBY_H, layoutBuilding, type PlacedRoom, type RoomInfo } from "./building";
import { type Camera, fit, pan, zoomAt } from "./camera";
import { drawCharacter, frameAt, lookFor } from "./characterArt";
import { ambientTint, roomLightsOn } from "./daynight";
import { footprintDepth, toScreen, toTile, WALL_TILES, TILE_H } from "./iso";
import { C, hashColor } from "./palette";
import {
  drawBalloon,
  drawBuildingFloor,
  drawRoomAlarm,
  drawRoomShell,
  drawStation,
  lobbySign,
  roomPlate,
} from "./placeholders";
import { ROOM_H, ROOM_W, STATIONS } from "./room";
import type { CharacterSim } from "./sim";

export type SceneRoom = RoomInfo & { activeSessions: number };
export type Selection =
  { type: "char"; sessionId: string } | { type: "room"; projectId: string } | null;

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
  private balloons = new Map<string, { g: Graphics; drawn: string }>();
  private alarms = new Map<string, Graphics>();
  /** 0 = every animation frame; otherwise a frame budget in ms (mini window: 66 ≈ 15 fps). */
  frameMs = 0;
  onSelect: ((sel: Selection) => void) | null = null;
  /** Last time the user touched the scene (drag, wheel, click, keys). */
  lastInteraction = 0;
  private loopOn = false;
  private wakeTimer = 0;
  /** Viewport size in CSS pixels (the host element). The canvas itself is only 1/zoom of it. */
  private viewW = 1;
  private viewH = 1;

  constructor(readonly app: Application) {
    this.world.addChild(this.floorLayer, this.objectLayer, this.overlayLayer);
    app.stage.addChild(this.world);
    app.ticker.stop(); // render on demand: zero CPU while idle
    this.bindInput();
    const host = app.canvas.parentElement!;
    const onResize = () => {
      this.viewW = host.clientWidth;
      this.viewH = host.clientHeight;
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

  setRooms(rooms: SceneRoom[]) {
    const k = (list: RoomInfo[]) => list.map((r) => `${r.id}:${r.name}`).join("|");
    const changed = k(layoutBuilding(rooms)) !== k(this.placed);
    this.rooms = rooms;
    if (changed) this.rebuild();
    this.applyDayNight();
  }

  private rebuild() {
    for (const l of [this.floorLayer, this.objectLayer, this.overlayLayer])
      l.removeChildren().forEach((c) => c.destroy({ children: true }));
    this.views.clear();
    this.balloons.clear();
    this.alarms.clear();
    this.placed = layoutBuilding(this.rooms);
    const size = buildingSize(Math.max(1, this.placed.length));
    this.floorLayer.addChild(drawBuildingFloor(size.w, size.h, LOBBY_H));
    this.overlayLayer.addChild(lobbySign(size.w));
    for (const r of this.placed) {
      const tint = hashColor(r.id, ROOM_COLORS);
      const shell = drawRoomShell(r.ox, r.oy, C.sand, C.tan, C.steel);
      shell.label = `room:${r.id}`;
      this.floorLayer.addChild(shell);
      for (const s of STATIONS) {
        const g = drawStation(s, r.ox, r.oy);
        g.zIndex = footprintDepth(r.ox + s.x, r.oy + s.y, s.w, s.h);
        g.label = `room:${r.id}:${s.id}`;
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
  attachSim(sim: CharacterSim, clock: () => number, frozen = false) {
    this.sim = sim;
    this.clock = clock;
    this.frozen = frozen;
    this.wake();
  }

  /** Something happened (event, timer): run frames until nothing moves, then sleep. */
  wake() {
    if (this.loopOn || !this.sim) return;
    this.loopOn = true;
    requestAnimationFrame(this.frame);
  }

  private frame = () => {
    const sim = this.sim;
    if (!sim) {
      this.loopOn = false;
      return;
    }
    const now = this.clock();
    sim.advance(now);
    if (this.syncChars(now)) this.renderNow();
    if (!this.frozen && sim.animating()) {
      if (this.frameMs > 0)
        window.setTimeout(() => requestAnimationFrame(this.frame), this.frameMs);
      else requestAnimationFrame(this.frame);
    } else {
      this.loopOn = false;
      window.clearTimeout(this.wakeTimer);
      const nd = this.frozen ? null : sim.nextDeadline();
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
    for (const c of sim.chars.values()) {
      const r = rooms.get(c.projectId);
      if (c.gone || !r) continue;
      let v = this.views.get(c.sessionId);
      if (!v) {
        const g = new Graphics();
        g.label = `char:${c.sessionId}`;
        this.objectLayer.addChild(g);
        v = { g, drawn: "", placed: "" };
        this.views.set(c.sessionId, v);
      }
      const anim = sim.visibleAnim(c);
      const fr = frameAt(anim, now);
      const drawn = `${anim}|${fr}|${c.dir}`;
      if (drawn !== v.drawn) {
        drawCharacter(v.g, lookFor(c.sessionId), anim, fr, c.dir);
        v.drawn = drawn;
        changed = true;
      }
      const gx = r.ox + c.x;
      const gy = r.oy + c.y;
      const p = toScreen(gx + 0.5, gy + 0.5);
      const placed = `${p.x},${p.y}`;
      if (placed !== v.placed) {
        v.g.position.set(p.x, p.y);
        v.g.zIndex = Math.floor((gx + gy) * 100) + 50;
        v.placed = placed;
        changed = true;
      }
      if (this.syncBalloon(c.sessionId, sim, c, p.x, p.y, now)) changed = true;
    }
    for (const [id, b] of this.balloons) {
      const c = sim.chars.get(id);
      if (!c || c.gone || !rooms.has(c.projectId) || !sim.balloonOf(c)) {
        b.g.destroy();
        this.balloons.delete(id);
        changed = true;
      }
    }
    if (this.syncAlarms(sim, rooms, now)) changed = true;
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
      v = { g, drawn: "" };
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
    const head = c.anim === "sit" || c.anim === "sit_type" ? 20 : 23;
    if (v.g.x !== x || v.g.y !== y - head) {
      v.g.position.set(x, y - head);
      changed = true;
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

  /** Projects with a permission wait (for the status bar / panel). */
  focusChar(sessionId: string, zoom = 3) {
    const c = this.sim?.chars.get(sessionId);
    const r = c && this.placed.find((p) => p.id === c.projectId);
    if (!c || !r) return;
    const p = toScreen(r.ox + c.x + 0.5, r.oy + c.y + 0.5);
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
    let best: { id: string; z: number } | null = null;
    for (const [id, v] of this.views) {
      const g = v.g;
      if (wx >= g.x - 7 && wx <= g.x + 7 && wy >= g.y - 26 && wy <= g.y + 2)
        if (!best || g.zIndex > best.z) best = { id, z: g.zIndex };
    }
    if (best) return { type: "char", sessionId: best.id };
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
    st.width = `${bw * zoom}px`;
    st.height = `${bh * zoom}px`;
    st.transform = `translate(${x - wx * zoom}px, ${y - wy * zoom}px)`;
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

  requestRender() {
    if (this.renderQueued) return;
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
    const down = (e: PointerEvent) => {
      if (e.button !== 0) return;
      stamp();
      drag = { x: e.clientX, y: e.clientY };
      downAt = { x: e.clientX, y: e.clientY };
      el.setPointerCapture(e.pointerId);
    };
    const move = (e: PointerEvent) => {
      if (!drag) return;
      this.userTouchedCamera = true;
      this.setCamera(pan(this.cam, e.clientX - drag.x, e.clientY - drag.y));
      drag = { x: e.clientX, y: e.clientY };
    };
    const up = (e: PointerEvent) => {
      drag = null;
      if (downAt && Math.abs(e.clientX - downAt.x) + Math.abs(e.clientY - downAt.y) < 4) {
        const r = el.parentElement!.getBoundingClientRect();
        this.onSelect?.(this.pick(e.clientX - r.left, e.clientY - r.top));
      }
      downAt = null;
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      stamp();
      this.userTouchedCamera = true;
      const r = el.parentElement!.getBoundingClientRect();
      this.setCamera(
        zoomAt(this.cam, e.deltaY < 0 ? 1 : -1, e.clientX - r.left, e.clientY - r.top),
      );
    };
    const dbl = (e: MouseEvent) => {
      const r = el.parentElement!.getBoundingClientRect();
      const i = this.roomAtScreen(e.clientX - r.left, e.clientY - r.top);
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
    el.addEventListener("pointerup", up);
    el.addEventListener("wheel", wheel, { passive: false });
    el.addEventListener("dblclick", dbl);
    window.addEventListener("keydown", key);
    this.cleanup.push(() => {
      el.removeEventListener("pointerdown", down);
      el.removeEventListener("pointermove", move);
      el.removeEventListener("pointerup", up);
      el.removeEventListener("wheel", wheel);
      el.removeEventListener("dblclick", dbl);
      window.removeEventListener("keydown", key);
    });
  }
}
