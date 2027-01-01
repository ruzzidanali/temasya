import * as THREE from "three";
import { sound } from "../audio";
import { NATIONS, nation } from "../nations";
import { makeRng } from "../rng";
import type { Action, Difficulty, EventId, EventResult, Hud, ResultRow } from "../types";
import type { Conditions } from "./ambience";
import { Archery } from "./archery";
import { Athlete, STAND } from "./athlete";
import { FULL_SKILL, type EventControl, type RaceNet, type Setup, type Skill } from "./control";
import { HighJump } from "./highjump";
import { shareFaces, type ActName, type Build } from "./human";
import { Javelin, LongJump } from "./field";
import { LockerRoom, Tunnel } from "./interior";
import { laneZ, PODIUM } from "./layout";
import { FlagRaising } from "./officials";
import { Race } from "./sprint";
import { Reel, type Replay } from "./reel";
import { Stage } from "./stage";

/** Walking speed on the way to the track. */
const PACE = 1.5;

const CONTROLS: Record<EventId, (s: Setup) => EventControl> = {
  sprint: (s) => new Race(s, "sprint"), hurdles: (s) => new Race(s, "hurdles"), longjump: (s) => new LongJump(s),
  highjump: (s) => new HighJump(s), javelin: (s) => new Javelin(s), archery: (s) => new Archery(s),
};
export interface StartOptions { skill?: Skill; intro?: boolean; net?: RaceNet }

/** Runs the 3D world. React tells it what to show and listens for HUD updates and results. */
export class Game {
  stage: Stage;
  private control: EventControl | null = null;
  private extras: Athlete[] = [];
  /** Scenery that belongs to the current scene only. */
  private props: { dispose(): void; update?(dt: number): void }[] = [];
  private conditions: Conditions = { time: "day", rain: false };
  private idle: ((dt: number) => void) | null = null;
  private hud: Hud | null = null;
  private lastEmit = 0;
  private raf = 0;
  private prev = 0;
  paused = false;
  /** Whose athletes to show, and the seed for their looks. */
  private reel = new Reel();
  private show: (Replay & { t: number }) | null = null;
  private cast: { build: Build; seed: number } = { build: "men", seed: 1 };

  constructor(canvas: HTMLCanvasElement, private onHud: (h: Hud | null) => void, private onDone: (r: EventResult) => void) {
    this.stage = new Stage(canvas);
    this.showcase();
    const loop = (now: number) => {
      this.raf = requestAnimationFrame(loop);
      const took = (now - this.prev) / 1000 || 0.016;
      const dt = Math.min(0.06, took);
      if (this.prev) this.stage.watch(took);
      this.prev = now;
      if (!this.paused) this.step(dt);
      this.stage.render();
    };
    this.raf = requestAnimationFrame(loop);
  }

  step(dt: number) {
    if (this.show) this.replay(dt);
    else if (this.control) { this.control.update(dt); this.reel.record(dt); }
    sound.tick(dt);
    this.idle?.(dt);
    this.props.forEach((p) => p.update?.(dt));
    this.stage.update(dt);
    sound.setCrowd(this.stage.excitement);
  }

  /** Plays recorded moments back while the event itself waits. */
  private replay(dt: number) {
    const r = this.show!;
    r.t += dt * r.rate;
    if (r.t >= r.to) { this.endReplay(); return; }
    this.reel.show(r.t);
    r.camera(this.stage, r.t, (r.t - r.from) / (r.to - r.from));
    this.stage.ease = Infinity;
  }
  private endReplay() {
    if (!this.show) return;
    this.show = null;
    this.reel.show(this.reel.now);
    this.stage.ease = 6;
    this.patch({ replay: "" }, true);
  }

  setCast(build: Build, seed: number, field: string[] = [], face?: number) {
    this.cast = { build, seed };
    shareFaces(build, field, this.looks, face);
  }

  private looks = (code: string) => {
    let h = this.cast.seed;
    for (const c of code) h = Math.imul(h ^ c.charCodeAt(0), 16777619);
    return makeRng(h);
  };

  private clear() {
    this.control?.dispose();
    this.control = null;
    this.show = null;
    this.reel.track([], []);
    sound.hush();
    this.idle = null;
    this.extras.forEach((a) => a.dispose());
    this.extras = [];
    this.props.forEach((p) => p.dispose());
    this.props = [];
    this.stage.clearBursts();
    this.skip = null;
    this.hud = null;
    this.onHud(null);
    this.paused = false;
    const s = this.stage.stadium;
    s.jump.visible = s.javelin.visible = s.archery.visible = s.podium.visible = false;
    s.blocks.visible = false;
  }

  private setConditions(c: Conditions | null) {
    this.stage.setConditions(c);
    sound.setRain(!!c?.rain);
  }

  private cameo(code: string, x: number, z: number, facing: number) {
    const a = new Athlete(nation(code), this.looks(code), this.cast.build);
    a.root.position.set(x, 0, z);
    a.root.rotation.y = facing;
    this.stage.scene.add(a.root);
    this.extras.push(a);
    return a;
  }

  /** Your locker room, shown behind the event list. */
  locker(code: string, medals: ("gold" | "silver" | "bronze")[]) {
    this.clear();
    this.setConditions(null);
    const { stage } = this;
    this.props.push(new LockerRoom(stage.scene, code, medals));
    const me = this.cameo(code, 0.75, -0.55, -Math.PI / 2);
    stage.excitement = 0;
    let t = 0;
    const place = () => {
      const wide = stage.camera.aspect > 1, sway = Math.sin(t * 0.3) * 0.18;
      stage.camPos.set((wide ? 0.1 : 0.5) + sway, wide ? 1.55 : 1.9, wide ? 3.5 : 4.3);
      stage.camLook.set(wide ? -0.95 : 0.5, wide ? 1.32 : -1.15, -0.8);
      stage.fov = wide ? 44 : 42;
      stage.ease = Infinity;
    };
    place();
    stage.cut();
    stage.shadowAt(0, 0);
    me.to(STAND, 1, Infinity);
    // Loosen up between stretches of just standing there
    const routine: [ActName, number][] = [["idle", 5], ["loose", 4.4], ["idle", 4], ["shake", 3.6], ["idle", 5], ["stretch", 6.5]];
    let step = 0, left = routine[0][1];
    this.idle = (dt) => {
      t += dt;
      place();
      if ((left -= dt) < 0) { step = (step + 1) % routine.length; left = routine[step][1]; }
      me.play(routine[step][0], dt, 4);
    };
  }

  /** The walk from the tunnel to the track. Calls `onEnd` once, when finished or skipped. */
  walkout(field: string[], c: Conditions, onEnd: () => void) {
    this.clear();
    this.setConditions(null);
    const { stage } = this;
    this.props.push(new Tunnel(stage.scene, c.time));
    const walkers = [this.cameo(field[0], 0, 0.1, 0), this.cameo(field[1], -1.7, -0.95, 0), this.cameo(field[2], -2.5, 0.95, 0), this.cameo(field[3], -3.7, -0.3, 0)];
    const start = walkers.map((w) => w.root.position.x);
    walkers[0].onFoot = () => sound.step("concrete", 0.9);
    walkers[1].onFoot = () => sound.step("concrete", 0.35);
    walkers.forEach((w, i) => { w.phase = i * 2.1; w.mood = { effort: 0.1, strain: 0.15, smile: i === 1 ? 0.4 : 0 }; w.run(PACE, 1); });
    let t = 0, over = false;
    this.skip = () => { if (!over) { over = true; this.skip = null; onEnd(); } };
    const place = () => {
      const x = 4 + t * PACE, wide = stage.camera.aspect > 1;
      walkers.forEach((w, i) => { w.root.position.x = start[i] + 4 + t * PACE; });
      stage.shadowAt(x, 0);
      if (t < 3.1) {
        stage.camPos.set(x + 3.1 - t * 0.12, 1.42, 0.75);
        stage.camLook.set(x - 0.6, wide ? 1.32 : 1.2, 0);
        stage.fov = 42;
      } else {
        stage.camPos.set(x - 5.6 + (t - 3.1) * 1.1, 1.95, 0.35);
        stage.camLook.set(x + 7, 1.35, 0);
        stage.fov = 48;
      }
      stage.ease = Infinity;
    };
    place();
    stage.cut();
    this.idle = (dt) => {
      const before = t;
      t += dt;
      place();
      if (before < 3.1 && t >= 3.1) stage.cut();
      walkers.forEach((w) => w.run(PACE, dt));
      stage.excitement = 0.05 + 0.6 * Math.max(0, (t - 1.5) / 5);
      if (t > 6.6) this.skip?.();
    };
  }
  skip: (() => void) | null = null;

  /** The title scene: a race down the home straight, on a loop. */
  showcase(lead?: string) {
    this.clear();
    this.setConditions({ time: "day", rain: false });
    const rng = makeRng(7);
    const { stage } = this;
    const codes = [...new Set([lead ?? "MAS", ...NATIONS.map((n) => n.code)])].slice(0, 8);
    const lanes = [3, 4, 2, 5, 1, 6, 0, 7];
    const pace = codes.map((_, i) => 9.1 - i * 0.055 + rng() * 0.05);
    this.extras = codes.map((c, i) => {
      const a = new Athlete(nation(c), lead ? this.looks(c) : rng, lead ? this.cast.build : i % 2 ? "women" : "men");
      a.phase = rng() * 6;
      a.root.position.z = laneZ(lanes[i]);
      stage.scene.add(a.root);
      return a;
    });
    stage.stadium.jump.visible = true;
    stage.excitement = 0.45;
    stage.stadium.setBoard("Temasya", "Kuala Lumpur");
    let t = 0;
    const calm = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const place = (cut: boolean) => {
      const x = 12 + t * 9;
      this.extras.forEach((a, i) => { a.root.position.x = 12 + t * pace[i] - i * 0.35; });
      const wide = stage.camera.aspect > 1;
      // Keep the runners clear of the panel: right of it on wide screens, above it on tall ones
      stage.camPos.set(x + 8.5, wide ? 1.5 : 2.2, laneZ(3) + (wide ? 4.4 : 3.4));
      stage.camLook.set(x - 1, wide ? 0.55 : lead ? -4.4 : -0.6, laneZ(3) + (wide ? 2.6 : 0));
      stage.fov = wide ? 40 : 44;
      stage.ease = Infinity;
      stage.shadowAt(x, laneZ(3));
      if (cut) stage.cut();
    };
    place(true);
    this.extras.forEach((a) => { a.grip = { R: 0.3, L: 0.3 }; a.mood = { effort: 0.6, strain: 0.65, smile: 0 }; a.run(9, 0.1); });
    this.idle = (dt) => {
      if (calm) return;
      t += dt * 0.55;
      if (t > 8.6) t = 0;
      place(false);
      this.extras.forEach((a, i) => a.run(pace[i], dt * 0.55));
    };
  }

  startEvent(id: EventId, field: string[], difficulty: Difficulty, seed: number, c: Conditions, o: StartOptions = {}) {
    this.clear();
    this.conditions = c;
    this.setConditions(c);
    this.stage.stadium.setNations(field);
    this.stage.time = 0;
    this.hud = {
      event: id, phase: "ready", call: "", note: "", clock: null, place: null, speed: null, angle: null, sweet: null,
      toLine: null, wind: null, tries: [], triesTotal: 0, standings: null, card: null, replay: "",
    };
    this.control = CONTROLS[id]({
      skill: o.skill ?? FULL_SKILL, intro: o.intro ?? false, net: o.net, reel: this.reel,
      replay: (r) => {
        const from = Math.max(r.from, this.reel.oldest);
        if (r.to - from < 0.3) return;
        this.show = { ...r, from, t: from };
        this.patch({ replay: r.label, call: "", note: "" }, true);
      },
      stage: this.stage, field, difficulty, rng: makeRng(seed), build: this.cast.build, looks: this.looks,
      hud: (patch, now) => this.patch(patch, now),
      done: (r) => this.onDone(r),
    });
  }

  /** HUD updates are capped at about 25 a second unless something important changed. */
  private patch(p: Partial<Hud>, now = false) {
    if (!this.hud) return;
    this.hud = { ...this.hud, ...p };
    const t = performance.now();
    if (!now && t - this.lastEmit < 40) return;
    this.lastEmit = t;
    this.onHud(this.hud);
  }

  ceremony(rows: ResultRow[], player: string, title = "Gold medal") {
    this.clear();
    this.setConditions(this.conditions);
    const { stage } = this;
    const spots = [[0, 1.0], [-1.7, 0.7], [1.7, 0.45]];
    const top = rows.slice(0, 3).filter((r) => r.mark !== null);
    stage.stadium.podium.visible = true;
    this.props.push(new FlagRaising(stage.scene, top.map((r) => r.code)));
    top.forEach((r, i) => {
      const a = new Athlete(nation(r.code), this.looks(r.code), this.cast.build);
      a.root.position.set(PODIUM.x + spots[i][0], spots[i][1], PODIUM.z);
      a.root.rotation.y = -Math.PI / 2;
      a.wearMedal(["#F4B400", "#C9CED8", "#C07A3E"][i]);
      stage.scene.add(a.root);
      this.extras.push(a);
    });
    const won = top.some((r) => r.code === player);
    stage.excitement = won ? 1 : 0.5;
    stage.stadium.setBoard(title, nation(rows[0].code).name);
    stage.burst(new THREE.Vector3(PODIUM.x, 4, PODIUM.z + 0.5), ["#F6B319", "#D92B5E", "#ffffff", "#2C9C8C"], won ? 420 : 160, "confetti");
    sound.fanfare();
    let t = 0;
    const place = () => {
      const wide = stage.camera.aspect > 1;
      const a = Math.sin(t * 0.25) * 0.25;
      stage.camPos.set(PODIUM.x + Math.sin(a) * 8, wide ? 1.7 : 2.4, PODIUM.z + Math.cos(a) * (wide ? 7.5 : 8.5));
      stage.camLook.set(PODIUM.x - (wide ? 2 : 0), wide ? 1.55 : -2.3, PODIUM.z);
      stage.fov = 42;
      stage.ease = Infinity;
    };
    place();
    stage.cut();
    stage.shadowAt(PODIUM.x, PODIUM.z);
    this.idle = (dt) => {
      t += dt;
      place();
      this.extras.forEach((a, i) => {
        // The winner celebrates first. The others clap, then wave to the stands.
        const act: ActName = i === 0 ? (t % 16 < 9 ? "cheer" : "wave") : (t + i * 2) % 9 < 3.6 ? "clap" : i === 1 ? "greet" : "wave";
        a.mood = { effort: 0.1, strain: 0, smile: i === 0 || top[i].code === player ? 1 : 0.6 };
        a.play(act, dt, 4);
      });
    };
  }

  input(action: Action, down: boolean) {
    if (this.paused) return;
    // Any press skips a replay. Releases still reach the event.
    if (this.show && down) { this.endReplay(); return; }
    this.control?.input(action, down);
  }
  pointer(kind: "down" | "move" | "up", x: number, y: number) {
    if (this.paused) return;
    if (this.show && kind === "down") { this.endReplay(); return; }
    this.control?.pointer?.(kind, x, y);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    this.clear();
    this.stage.dispose();
  }
}
