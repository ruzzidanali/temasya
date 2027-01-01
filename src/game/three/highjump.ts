import * as THREE from "three";
import { sound } from "../audio";
import { nation } from "../nations";
import * as P from "../physics";
import { highJumpCards } from "../rivals";
import { Runner, TOP_SPEED } from "../running";
import { rank } from "../scoring";
import type { Action, ResultRow } from "../types";
import { Athlete, STAND } from "./athlete";
import type { EventControl, Setup } from "./control";
import { HIGH } from "./layout";
import { flop, onMat } from "./moves";
import { Official } from "./officials";

/** The run-up: straight at first, then a curve of this radius that ends at a shallow angle to the bar. */
const RADIUS = 9;
const END_ANGLE = (35 * Math.PI) / 180;
const CURVE = (Math.PI / 2 - END_ANGLE) * RADIUS;
export const RUN = CURVE + 10;
const LAST = { x: HIGH.x + 0.75, z: HIGH.z + 0.95 };
const MAT = 0.72;
const G = 9.81;

/** Where a jumper is with `left` metres of the run-up to go, and which way they face. */
function approach(left: number) {
  const a = END_ANGLE + Math.min(left, CURVE) / RADIUS, straight = Math.max(0, left - CURVE);
  return {
    x: LAST.x + RADIUS * (Math.sin(a) - Math.sin(END_ANGLE)) + Math.min(left, 0) * Math.cos(END_ANGLE),
    z: LAST.z - RADIUS * (Math.cos(a) - Math.cos(END_ANGLE)) + straight + Math.min(left, 0) * Math.sin(END_ANGLE),
    yaw: Math.PI - a,
    bend: left < CURVE && left > 0 ? 1 : 0,
  };
}

type Phase = "ready" | "run" | "air" | "mat" | "through" | "out" | "over";

export class HighJump implements EventControl {
  private phase: Phase = "ready";
  private t = 0;
  private runner!: Runner;
  private player: Athlete;
  private judge: Official;
  private kit: Equipment;
  private heights: readonly number[];
  private level = 0;
  private misses = 0;
  private allMisses = 0;
  private cleared: number | null = null;
  private tries: string[] = [];
  private rivals: ReturnType<typeof highJumpCards>;
  private off = { x: 0, z: 0, yaw: 0, peak: 0, up: 0, time: 1, reach: 0 };
  private arch: number | null = null;
  private good: boolean | null = null;
  private sentAt = 0;
  private replayed = false;
  private sent = false;
  private rows: ResultRow[] = [];
  private look = new THREE.Vector3();

  constructor(private s: Setup) {
    this.player = new Athlete(nation(s.field[0]), s.looks(s.field[0]), s.build);
    s.stage.scene.add(this.player.root);
    this.player.onFoot = () => sound.step("track");
    this.judge = new Official(s.stage.scene, "judge", HIGH.x - 3.6, HIGH.z + 1.6, -0.9, s.looks("judge"));
    this.kit = new Equipment(s.stage.scene, s.stage.stadium.surface);
    s.stage.stadium.cover = [HIGH.x - 7, HIGH.x + 8, HIGH.z - 4.2, LAST.z + 19.6];
    this.heights = P.BAR_HEIGHTS[s.difficulty];
    this.rivals = highJumpCards(s.rng, s.field.length - 1, [...this.heights], s.difficulty);
    this.attempt(true);
  }

  private get shift() { return this.s.build === "women" ? P.WOMEN_BAR : 0; }
  private get bar() { return Math.round((this.heights[this.level] - this.shift) * 100) / 100; }
  private get left() { return RUN - this.runner.x; }

  private attempt(first = false) {
    const { stage, hud, skill } = this.s;
    this.phase = "ready";
    this.t = 0;
    this.arch = null;
    this.good = null;
    this.replayed = false;
    this.runner = new Runner(1.5 / skill.start, TOP_SPEED * skill.speed);
    this.player.airborne = false;
    this.player.mood = { effort: 0.15 + this.level * 0.05, strain: 0.1, smile: 0 };
    this.judge.rest();
    this.kit.set(this.bar);
    this.s.reel.track([this.player], [this.kit.bar]);
    this.place(RUN);
    this.player.to(STAND, 1, Infinity);
    this.runCamera();
    stage.ease = 5;
    stage.cut();
    stage.excitement = 0.2;
    stage.stadium.setBoard("High jump", `${this.bar.toFixed(2)} m`);
    const n = ["First", "Second", "Third"][this.misses];
    hud({
      phase: "ready", call: `${this.bar.toFixed(2)} m`, note: `${n} attempt. Alternate left and right to start running`, speed: 0, angle: null, sweet: null, wind: null,
      toLine: RUN, tries: this.tries, triesTotal: this.heights.length, standings: null, clock: null, place: null,
      card: first ? { code: this.s.field[0], line: "High jump, three misses in a row and you're out" } : null,
    }, true);
  }

  private place(left: number) {
    const p = approach(left);
    this.player.root.position.set(p.x, 0, p.z);
    this.player.root.rotation.y = p.yaw;
    return p;
  }

  private runCamera() {
    const { stage } = this.s, p = this.player.root.position, near = 1 - Math.min(1, this.left / RUN);
    // Starts wide enough to hold both the jumper and the bar, then closes in
    const k = THREE.MathUtils.smoothstep(near, 0, 1), wide = stage.camera.aspect > 1 ? 0 : 3.5;
    stage.camPos.set(HIGH.x - 7.5 + k * 2.9 - wide * (1 - k), 2.9 - k * 0.8 + this.bar * 0.12, HIGH.z + 21.5 - k * 15.3 + wide * (1 - k));
    stage.camLook.set(THREE.MathUtils.lerp(p.x, HIGH.x, 0.35 + k * 0.25), 1.1, THREE.MathUtils.lerp(p.z, HIGH.z, 0.4 + k * 0.2));
    stage.fov = 50;
  }

  input(action: Action, down: boolean) {
    if (!down) return;
    if (action === "action") {
      if (this.phase === "run") this.leap();
      else if (this.phase === "air" && this.arch === null) { this.arch = this.t / this.off.time; sound.whoosh(); }
      else if (this.phase === "mat" && this.t > 1.3) this.t = 99;
      return;
    }
    if (action !== "left" && action !== "right") return;
    if (this.phase === "ready") { this.phase = "run"; this.s.hud({ phase: "live", card: null, call: "", note: "" }, true); }
    if (this.phase === "run" && !this.runner.step(action)) sound.stumble();
  }

  private leap() {
    const before = this.left;
    if (before > 6) return;
    const p = this.player.root.position, peak = Math.max(0.3, P.leapHeight(this.runner.v, Math.min(before, 3), this.s.skill.spring) - this.shift - (before > P.LEAP_EARLY ? 0.25 : 0));
    // The hips start near a metre up, and must rise to just over the height reached
    const rise = Math.max(0.15, peak + 0.1 - 0.98), up = Math.sqrt((2 * rise) / G), fall = Math.sqrt((2 * Math.max(0.05, rise - (MAT + 0.34 - 0.95))) / G);
    this.off = { x: p.x, z: p.z, yaw: this.player.root.rotation.y, peak: rise, up, time: up + fall, reach: peak };
    this.phase = "air";
    this.t = 0;
    this.sentAt = this.s.reel.now;
    this.player.airborne = true;
    sound.push();
    sound.claps = 0;
    this.s.stage.excitement = 0.75;
    this.s.hud({ phase: "flight", call: "", note: "Arch now", toLine: null, speed: null }, true);
  }

  private result(ok: boolean, why: string) {
    const { stage, hud, field } = this.s;
    this.good = ok;
    this.judge.signal(ok);
    const marks = "X".repeat(this.misses);
    if (ok) {
      this.cleared = this.bar;
      this.tries = [...this.tries.slice(0, this.level), marks + "O"];
      sound.good();
      sound.roar(0.95);
      sound.say(`${nation(field[0]).name} clears ${this.bar.toFixed(2)}`);
      stage.excitement = 1;
    } else {
      this.misses++;
      this.allMisses++;
      this.tries = [...this.tries.slice(0, this.level), marks + "X"];
      sound.gasp();
      stage.excitement = 0.25;
    }
    hud({ phase: "scored", call: ok ? "Clear" : "Miss", note: why, toLine: null, speed: null, tries: this.tries }, true);
  }

  /** Move on after an attempt, or end the competition. */
  private proceed() {
    if (this.good) {
      this.level++;
      this.misses = 0;
      if (this.level >= this.heights.length) { this.end(); return; }
    } else if (this.misses >= 3) { this.end(); return; }
    this.attempt();
  }

  private end() {
    this.phase = "over";
    this.t = 0;
    const s = this.shift;
    this.rows = rank("highjump", this.s.field.map((code, i) => {
      if (i === 0) return { code, mark: this.cleared, misses: this.allMisses };
      const r = this.rivals[i - 1], top = r.cleared.at(-1);
      return { code, mark: top === undefined ? null : Math.round((top - s) * 100) / 100, misses: r.missesAt.reduce((a, b) => a + b, 0) };
    }));
    this.s.hud({ phase: "done", call: "", note: "", standings: this.rows }, true);
  }

  update(dt: number) {
    const { stage, hud } = this.s, a = this.player;
    this.t += dt;
    this.judge.update(dt);
    this.kit.update(dt);
    stage.shadowAt(a.root.position.x, a.root.position.z);
    sound.claps = this.phase === "run" ? 1.8 + 3 * (this.runner.x / RUN) : this.phase === "ready" && this.t > 1 ? 1.2 : 0;
    sound.effort = this.phase === "mat" ? 0.6 : Math.min(0.5, this.runner.x / 40);

    if (this.phase === "ready") {
      // Sizing up the bar
      a.gaze = this.look.set(HIGH.x, this.bar, HIGH.z);
      a.play(this.t > 2.2 && this.t < 6 ? "shake" : "idle", dt, 4);
    } else if (this.phase === "run") {
      this.runner.update(dt);
      const p = this.place(this.left), v = this.runner.v;
      a.grip.R = a.grip.L = 0.3;
      a.mood = { effort: 0.35, strain: 0.3 + 0.5 * (v / TOP_SPEED), smile: 0 };
      a.gaze = this.look.set(HIGH.x, this.bar, HIGH.z);
      a.run(v, dt, 0.08 + 0.3 * Math.exp(-this.runner.x / 6));
      // Lean into the bend, harder the faster it is taken
      a.tip = THREE.MathUtils.lerp(a.tip, p.bend * Math.atan((v * v) / (RADIUS * G)) * 0.8, Math.min(1, dt * 5));
      this.runCamera();
      stage.excitement = 0.25 + (v / TOP_SPEED) * 0.35;
      hud({ speed: v / TOP_SPEED, toLine: Math.max(0, this.left), note: this.left < P.LEAP_EARLY + 1.2 ? "Jump" : "" });
      if (this.left < -0.35) {
        this.phase = "through";
        this.t = 0;
        this.kit.hit(1.4, this.runner.v * 0.4);
        sound.bar();
        this.result(false, "You ran out of room. Jump sooner");
      }
    } else if (this.phase === "through") {
      this.runner.v *= Math.exp(-dt * 3.5);
      this.runner.x += this.runner.v * dt * 0.4;
      this.place(Math.max(-1, this.left));
      a.tip *= 1 - Math.min(1, dt * 6);
      a.gaze = null;
      a.run(this.runner.v, dt);
      if (this.t > 2) this.proceed();
    } else if (this.phase === "air") this.fly(dt);
    else if (this.phase === "mat") this.rest(dt);
    else if (this.phase === "over") {
      a.tip = 0;
      if (this.t > 3.2 && !this.sent) { this.sent = true; this.s.done({ event: "highjump", rows: this.rows }); }
    }
  }

  private fly(dt: number) {
    const a = this.player, { stage, hud } = this.s, o = this.off, t = Math.min(this.t, o.time), u = t / o.time;
    const cross = { x: HIGH.x - 0.15, z: HIGH.z }, k = o.up, go = (from: number, over: number) => from + ((over - from) * t) / k;
    a.airborne = true;
    a.tip *= 1 - Math.min(1, dt * 10);
    a.root.position.set(go(o.x, cross.x), Math.max(0, Math.sqrt(2 * G * o.peak) * t - (G * t * t) / 2), THREE.MathUtils.lerp(go(o.z, cross.z), cross.z - (t - k) * 2.1, t > k ? 1 : 0));
    // The swing of the free leg turns the back to the bar
    a.root.rotation.y = THREE.MathUtils.lerp(o.yaw, Math.PI * 1.5, THREE.MathUtils.smoothstep(u, 0.02, 0.42));
    const bow = P.archGain(this.arch);
    a.follow((n) => { const q = flop(n); return { ...q, lean: q.lean + (n < 0.75 ? bow * 3 : 0), head: q.head + bow * 2 }; }, u, dt, 20);
    a.gaze = null;
    a.grip.R = a.grip.L = 0.2;
    a.mood = { effort: 0.5, strain: 0.9, smile: 0 };
    stage.camPos.set(HIGH.x - 4.4, 1.5 + this.bar * 0.25, HIGH.z + 5.4);
    stage.camLook.set(HIGH.x, a.root.position.y * 0.5 + 1.25, HIGH.z - 0.2);
    stage.ease = 4;
    if (u > P.ARCH_AT + P.ARCH_WINDOW) hud({ note: "" });
    if (this.good === null && u > P.ARCH_AT + P.ARCH_WINDOW + 0.02) {
      const top = o.reach + P.archGain(this.arch), ok = top >= this.bar;
      if (!ok) { this.kit.hit(0.6 + Math.random(), 1.1); sound.bar(); }
      const by = Math.round(Math.abs(top - this.bar) * 100);
      this.result(ok, ok ? (by > 1 ? `${by} cm to spare` : "Only just") : this.arch === null ? "Arch at the top for more height" : `${Math.max(1, by)} cm short`);
    }
    if (this.t >= o.time) { this.phase = "mat"; this.t = 0; sound.thud(); this.kit.sink(a.root.position); }
  }

  private rest(dt: number) {
    const a = this.player, { stage } = this.s, celebrate = this.good && this.t > 1.5;
    if (!celebrate) {
      const deep = Math.sin(Math.min(1, this.t / 0.55) * Math.PI) * 0.22;
      a.root.position.y += (MAT + 0.2 - 0.95 - deep - a.root.position.y) * Math.min(1, dt * 14);
      a.follow(onMat, this.t, dt, 12);
      a.mood = { effort: 0.5, strain: this.good ? 0 : 0.4, smile: this.good ? 1 : 0 };
    } else {
      if (!this.replayed) {
        this.replayed = true;
        a.airborne = false;
        a.root.position.set(HIGH.x - 1.4, 0, HIGH.z + 2.6);
        a.root.rotation.y = -Math.PI / 2 - 0.35;
        a.to(STAND, 1, Infinity);
        stage.camPos.set(HIGH.x - 2.5, 1.55, HIGH.z + 6.8);
        stage.camLook.set(HIGH.x - 1.3, 1.15, HIGH.z + 2.4);
        stage.fov = 40;
        stage.cut();
        // The first clearance, and any at the higher bars, are worth another look
        if (this.level === 0 || this.level >= 3) this.again();
        return;
      }
      a.gaze = stage.camPos;
      a.play("joy", dt, 6);
    }
    if (this.t > (this.good ? 4 : 2.1)) this.proceed();
  }

  private again() {
    this.s.replay({
      from: this.sentAt - 0.5, to: this.sentAt + this.off.time + 0.25, rate: 0.35, label: "Replay",
      // From beyond the mat, level with the bar
      camera: (stage, _t, u) => { stage.camPos.set(HIGH.x - 3.6 + u * 1.2, this.bar + 0.05, HIGH.z - 3.4 + u * 0.9); stage.camLook.set(HIGH.x + 0.1, this.bar * 0.55 + 0.45, HIGH.z + 0.3); stage.fov = 50; },
    });
  }

  dispose() {
    this.player.dispose();
    this.judge.dispose();
    this.kit.dispose();
    this.s.stage.stadium.cover = null;
  }
}

/** Uprights, the bar, and a mat that gives. */
class Equipment {
  bar: THREE.Mesh;
  private group = new THREE.Group();
  private pegs: THREE.Mesh[] = [];
  private mat: THREE.Mesh;
  private loose: { v: THREE.Vector3; spin: THREE.Vector3 } | null = null;
  private dent = { value: new THREE.Vector4(0, 0, 0, 0) };

  constructor(private scene: THREE.Object3D, surface: THREE.Material) {
    const std = (color: string, roughness = 0.6, metalness = 0) => new THREE.MeshStandardMaterial({ color, roughness, metalness });
    const add = (g: THREE.BufferGeometry, m: THREE.Material, x: number, y: number, z: number) => {
      const o = new THREE.Mesh(g, m);
      o.position.set(x, y, z);
      o.castShadow = o.receiveShadow = true;
      this.group.add(o);
      return o;
    };
    // The rubber fan jumpers approach over. Texture follows the ground, in metres.
    const ground = new THREE.PlaneGeometry(15, 23.8, 1, 1).rotateX(-Math.PI / 2), uv = ground.attributes.uv, p = ground.attributes.position;
    for (let i = 0; i < uv.count; i++) uv.setXY(i, p.getX(i) / 2, p.getZ(i) / 2);
    const floor = add(ground, surface, HIGH.x + 0.5, 0.012, HIGH.z + 7.7);
    floor.castShadow = false;
    const paint = std("#F6B319", 0.8);
    paint.polygonOffset = true;
    paint.polygonOffsetFactor = -3;
    const at = approach(P.LEAP_AT), spot = add(new THREE.PlaneGeometry(0.5, 0.9).rotateX(-Math.PI / 2), paint, at.x, 0.02, at.z);
    spot.rotation.y = at.yaw;
    for (const s of [-1, 1]) {
      add(new THREE.CylinderGeometry(0.024, 0.024, 2.7, 12), std("#E8EBF3", 0.35, 0.5), HIGH.x + s * 2.08, 1.35, HIGH.z);
      add(new THREE.BoxGeometry(0.16, 0.05, 0.9), std("#1E1C52"), HIGH.x + s * 2.12, 0.025, HIGH.z);
      this.pegs.push(add(new THREE.BoxGeometry(0.08, 0.05, 0.06), std("#1E1C52"), HIGH.x + s * 2.03, 2, HIGH.z));
    }
    const stripes = new THREE.CylinderGeometry(0.015, 0.015, 4, 10, 8).rotateZ(Math.PI / 2), col: number[] = [], q = stripes.attributes.position;
    for (let i = 0; i < q.count; i++) { const on = Math.abs(q.getX(i)) > 1.6 || Math.abs(q.getX(i)) < 0.3; const c = new THREE.Color(on ? "#D92B5E" : "#ffffff"); col.push(c.r, c.g, c.b); }
    stripes.setAttribute("color", new THREE.Float32BufferAttribute(col, 3));
    const mat = std("#ffffff", 0.4);
    mat.vertexColors = true;
    this.bar = add(stripes, mat, HIGH.x, 2, HIGH.z);

    const cover = std("#27418F", 0.72);
    cover.onBeforeCompile = (s) => {
      s.uniforms.uDent = this.dent;
      s.vertexShader = "uniform vec4 uDent;\n" + s.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>
        transformed.y -= step(.0, position.y) * uDent.w * exp(-dot(position.xz - uDent.xy, position.xz - uDent.xy) * 1.1);`);
    };
    this.mat = add(new THREE.BoxGeometry(5.4, MAT, 3.1, 26, 1, 15), cover, HIGH.x, MAT / 2, HIGH.z - 1.95);
    add(new THREE.BoxGeometry(5.44, 0.12, 3.14), std("#D92B5E"), HIGH.x, 0.12, HIGH.z - 1.95);
    scene.add(this.group);
  }

  set(height: number) {
    this.loose = null;
    this.bar.position.set(HIGH.x, height - 0.015, HIGH.z);
    this.bar.rotation.set(0, 0, 0);
    this.pegs.forEach((p) => { p.position.y = height - 0.055; });
  }

  /** Knocks the bar off, harder on one side. */
  hit(power: number, push: number) {
    this.loose = { v: new THREE.Vector3(0, power * 0.5, -push), spin: new THREE.Vector3(2, (Math.random() - 0.5) * 2, (Math.random() < 0.5 ? -1 : 1) * 0.9) };
  }
  sink(at: THREE.Vector3) { this.dent.value.set(at.x - this.mat.position.x, at.z - this.mat.position.z, 0, 0.34); }

  update(dt: number) {
    this.dent.value.w *= Math.exp(-dt * 2.2);
    const l = this.loose, b = this.bar;
    if (!l) return;
    l.v.y -= G * dt;
    b.position.addScaledVector(l.v, dt);
    b.rotation.x += l.spin.x * dt; b.rotation.y += l.spin.y * dt; b.rotation.z += l.spin.z * dt;
    const floor = b.position.z < HIGH.z - 0.35 ? MAT + 0.02 : 0.02;
    if (b.position.y < floor + Math.abs(Math.sin(b.rotation.z)) * 2) {
      b.position.y = floor + Math.abs(Math.sin(b.rotation.z)) * 2;
      l.v.multiplyScalar(0.55);
      l.v.y = Math.abs(l.v.y) * 0.5;
      l.spin.multiplyScalar(0.5);
      b.rotation.z *= 1 - Math.min(1, dt * 14);
    }
  }

  dispose() {
    this.scene.remove(this.group);
    const shared = (this.group.children[0] as THREE.Mesh).material;
    this.group.traverse((o) => { const m = o as THREE.Mesh; if (m.isMesh) { m.geometry.dispose(); if (m.material !== shared) (m.material as THREE.Material).dispose(); } });
  }
}
