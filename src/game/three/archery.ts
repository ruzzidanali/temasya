import * as THREE from "three";
import { sound } from "../audio";
import { nation } from "../nations";
import * as P from "../physics";
import { archeryArrows } from "../rivals";
import { between } from "../rng";
import { rank } from "../scoring";
import type { Action, ResultRow } from "../types";
import { Athlete } from "./athlete";
import { withPlayerFirst, type EventControl, type Setup } from "./control";
import { ARCHERY as A } from "./layout";

const ARROWS = 6;
const WIND = { easy: 2, medium: 3.5, hard: 5 };
const SHAKE = { easy: 0.7, medium: 1, hard: 1.3 };
const FLIGHT = 0.75;
/** Moments in the recorded shot, in seconds: arrow on the string, string starts back, full draw, letting go, arms down. */
const SHOT = { nocked: 1.75, draw: 2.0, full: 2.62, loose: 3.14, down: 3.75 };
const RANGE = A.target - A.archer;
const sum = (l: number[]) => l.reduce((a, b) => a + b, 0);

export class Archery implements EventControl {
  private phase: "ready" | "draw" | "flight" | "scored" | "table" | "over" = "ready";
  private t = 0;
  private aim = new THREE.Vector2();
  private sight = new THREE.Vector2();
  private hit = new THREE.Vector2();
  private seed = 0;
  private wind = 0;
  private scores: number[] = [];
  private player: Athlete;
  private bow = makeBow();
  private ring = makeSight();
  private arrows: THREE.Group[] = [];
  private rivals: number[][];
  private keys = new Set<Action>();
  private last: [number, number] | null = null;
  private rows: ResultRow[] = [];
  private sent = false;
  private hand = new THREE.Vector3();
  private watch = new THREE.Vector3(A.target, A.height, A.z);

  constructor(private s: Setup) {
    this.player = new Athlete(nation(s.field[0]), s.looks(s.field[0]), s.build);
    this.player.root.position.set(A.archer, 0, A.z);
    this.player.root.rotation.y = -Math.PI / 2;
    this.rivals = archeryArrows(s.rng, s.field.length - 1, ARROWS, s.difficulty);
    s.stage.scene.add(this.player.root, this.bow, this.ring);
    s.stage.stadium.archery.visible = true;
    this.next(true);
  }

  private next(cut = false) {
    const { rng, stage, hud, difficulty } = this.s;
    this.phase = "ready";
    this.t = 0;
    this.keys.clear();
    this.last = null;
    if (this.scores.length % 2 === 0) {
      const w = WIND[difficulty];
      this.wind = Math.round(between(rng, w * 0.25, w) * (rng() < 0.5 ? -1 : 1) * 10) / 10;
      stage.wind = this.wind;
    }
    this.ring.visible = false;
    this.player.root.visible = this.bow.visible = true;
    stage.excitement = 0.05;
    stage.camPos.set(A.archer - 3.7, 2.0, A.z + 0.95);
    stage.camLook.set(A.target, 1.3, A.z);
    stage.fov = 34;
    stage.ease = 5;
    if (cut) stage.cut();
    stage.stadium.setBoard("Archery, 70 metres", `${sum(this.scores)} points`);
    hud({
      phase: "ready", call: `Arrow ${this.scores.length + 1} of ${ARROWS}`, note: "Hold to draw the bow", wind: this.wind,
      tries: this.scores.map(String), triesTotal: ARROWS, standings: null, clock: null, speed: null, angle: null, sweet: null, toLine: null,
      card: this.scores.length ? null : { code: this.s.field[0], line: "Archery, 70 metres" },
    }, true);
  }

  input(action: Action, down: boolean) {
    if (action === "action") { if (down) this.draw(); else this.loose(); return; }
    if (down) this.keys.add(action); else this.keys.delete(action);
  }

  pointer(kind: "down" | "move" | "up", x: number, y: number) {
    if (kind === "down") { this.draw(); this.last = [x, y]; }
    else if (kind === "up") { this.last = null; this.loose(); }
    else if (this.last && this.phase === "draw") {
      const m = this.s.stage.metresPerPixel(RANGE) * 0.8;
      this.moveAim((x - this.last[0]) * m, -(y - this.last[1]) * m);
      this.last = [x, y];
    }
  }

  private moveAim(dx: number, dy: number) {
    this.aim.x = Math.max(-1, Math.min(1, this.aim.x + dx));
    this.aim.y = Math.max(-1, Math.min(1, this.aim.y + dy));
  }

  private draw() {
    if (this.phase === "table" && this.t > 0.5) { this.next(); return; }
    if (this.phase !== "ready" || this.t < 0.25) return;
    const { rng, hud, stage } = this.s;
    this.phase = "draw";
    this.t = 0;
    this.seed = rng() * 20;
    this.aim.set(between(rng, -0.2, 0.2), -0.32);
    stage.fov = P.FACE_RADIUS * 2 * 1.75 / RANGE * (180 / Math.PI);
    stage.camPos.set(A.archer + 0.9, A.height + 0.05, A.z);
    stage.camLook.set(A.target, A.height, A.z);
    stage.ease = 9;
    hud({ phase: "live", card: null, call: "", note: "Aim into the wind, then release" }, true);
  }

  private loose() {
    if (this.phase !== "draw") return;
    // A quick tap is a let-down, not a shot
    if (this.t < 0.45) { this.next(); return; }
    this.phase = "flight";
    this.t = 0;
    this.ring.visible = false;
    this.hit.set(this.sight.x + this.wind * P.WIND_DRIFT, this.sight.y);
    const a = makeArrow(this.player.nation.kit[0]);
    this.arrows.push(a);
    this.s.stage.scene.add(a);
    sound.twang();
    this.s.hud({ phase: "flight", note: "" }, true);
  }

  private showTable() {
    const n = this.scores.length, over = n >= ARROWS;
    this.phase = over ? "over" : "table";
    this.t = 0;
    this.rows = rank("archery", withPlayerFirst(this.s.field, [sum(this.scores), ...this.rivals.map((r) => sum(r.slice(0, n)))]));
    this.s.hud({ phase: over ? "done" : "scored", call: "", note: "", standings: this.rows }, true);
  }

  update(dt: number) {
    const { stage, hud, difficulty } = this.s;
    this.t += dt;
    stage.shadowAt(A.archer, A.z);

    const p = this.player, up = this.phase === "draw" || this.phase === "flight";
    p.grip.L = 0.85;
    p.grip.R = up && this.phase === "draw" ? 0.7 : 0.4;
    p.mood = { effort: 0.06, strain: this.phase === "draw" ? 0.25 : 0.05, smile: 0 };
    const ease = (a: number, b: number, k: number) => a + (b - a) * THREE.MathUtils.smoothstep(k, 0, 1);
    if (this.phase === "draw") p.take("bow", ease(SHOT.draw, SHOT.full, this.t / 0.42) + Math.min(0.35, Math.max(0, this.t - 0.42) * 0.05), dt, 26);
    else if (this.phase === "flight" || this.phase === "scored") p.take("bow", Math.min(SHOT.down, SHOT.loose + (this.phase === "flight" ? this.t : 1)), dt, 26);
    // Over the shoulder for an arrow, then down to the string
    else p.take("bow", Math.min(SHOT.nocked, 0.25 + this.t * 1.15), dt, 9);
    p.gaze = up || this.t > 1.2 ? this.watch : null;
    p.hand("L", this.hand);
    this.bow.position.copy(this.hand);
    this.bow.rotation.z += ((up ? 0 : -0.5) - this.bow.rotation.z) * Math.min(1, dt * 14);
    // The string follows the fingers, then snaps straight
    const string = this.bow.userData.string as THREE.BufferAttribute;
    if (this.phase === "draw" && this.t > 0.14) { p.hand("R", this.hand); this.bow.updateMatrixWorld(); this.bow.worldToLocal(this.hand); string.setXYZ(1, Math.min(-0.3, this.hand.x), this.hand.y, this.hand.z); }
    else string.setXYZ(1, -0.3, 0, this.phase === "flight" ? Math.sin(this.t * 190) * 0.03 * Math.exp(-this.t * 14) : 0);
    string.needsUpdate = true;

    if (this.phase === "draw") {
      if (this.t > 0.36) this.player.root.visible = this.bow.visible = false;
      const step = 0.42 * dt;
      this.moveAim((Number(this.keys.has("right")) - Number(this.keys.has("left"))) * step, (Number(this.keys.has("up")) - Number(this.keys.has("down"))) * step);
      const [sx, sy] = P.swayAt(this.t, this.seed);
      this.sight.set(this.aim.x + sx * SHAKE[difficulty] / this.s.skill.aim, this.aim.y + sy * SHAKE[difficulty] / this.s.skill.aim);
      this.ring.visible = this.t > 0.2;
      this.ring.position.set(A.target - 0.6, A.height + this.sight.y, A.z + this.sight.x);
      hud({ note: this.t > 3.6 ? "Your arms are tiring. Release" : "Aim into the wind, then release" });
      if (this.t > P.MAX_DRAW) this.loose();
    } else if (this.phase === "flight") {
      const u = Math.min(1, this.t / FLIGHT), a = this.arrows.at(-1)!;
      const y0 = A.height - 0.12;
      a.position.set(A.archer + 2 + (RANGE - 2) * u, y0 + (A.height + this.hit.y - y0) * u + Math.sin(u * Math.PI) * 0.25, A.z + this.hit.x * u * u + 0.08 * (1 - u));
      a.rotation.z = Math.cos(u * Math.PI) * 0.02 - 0.02;
      if (u >= 1) this.score(a);
    } else if (this.phase === "scored" && this.t > 1.5) {
      if (this.scores.length % 3 === 0) this.showTable(); else this.next();
    } else if (this.phase === "table" && this.t > 3.2) this.next();
    else if (this.phase === "over" && this.t > 2.8 && !this.sent) {
      this.sent = true;
      this.s.done({ event: "archery", rows: this.rows });
    }
  }

  private score(a: THREE.Group) {
    const { stage, hud } = this.s;
    const pts = P.ringScore(this.hit.x, this.hit.y);
    if (Math.abs(this.hit.x) > 0.75 || Math.abs(this.hit.y) > 0.75) a.visible = false;
    this.scores.push(pts);
    this.phase = "scored";
    this.t = 0;
    sound.thud();
    if (pts >= 9) { sound.good(); sound.roar(0.5); } else if (pts < 5) sound.gasp();
    stage.excitement = pts / 10;
    stage.stadium.setBoard("Archery, 70 metres", `${sum(this.scores)} points`);
    const miss = Math.hypot(this.hit.x, this.hit.y);
    const side = Math.abs(this.hit.x) > Math.abs(this.hit.y) ? (this.hit.x > 0 ? "right" : "left") : this.hit.y > 0 ? "high" : "low";
    hud({
      phase: "scored", call: pts ? String(pts) : "Miss", note: pts === 10 ? "Centre" : `${Math.round(miss * 100)} cm ${side}`,
      tries: this.scores.map(String),
    }, true);
  }

  dispose() {
    this.player.dispose();
    [this.bow, this.ring, ...this.arrows].forEach((o) => o.removeFromParent());
    this.s.stage.stadium.archery.visible = false;
  }
}

function makeArrow(color: string) {
  const g = new THREE.Group();
  const shaft = new THREE.Mesh(new THREE.CylinderGeometry(0.007, 0.007, 0.75, 8).rotateZ(Math.PI / 2), new THREE.MeshStandardMaterial({ color: "#1E1C52" }));
  shaft.position.x = -0.34;
  g.add(shaft);
  const mat = new THREE.MeshStandardMaterial({ color, side: THREE.DoubleSide });
  for (let i = 0; i < 3; i++) {
    const vane = new THREE.Mesh(new THREE.PlaneGeometry(0.09, 0.03).translate(0, 0.02, 0), mat);
    vane.position.x = -0.64;
    vane.rotation.x = (i / 3) * Math.PI * 2;
    g.add(vane);
  }
  return g;
}

function makeBow() {
  const g = new THREE.Group();
  const curve = new THREE.CatmullRomCurve3(
    [[-0.3, 0.86], [-0.16, 0.78], [-0.02, 0.4], [0.03, 0], [-0.02, -0.4], [-0.16, -0.78], [-0.3, -0.86]].map(([x, y]) => new THREE.Vector3(x, y, 0)));
  const limb = new THREE.Mesh(new THREE.TubeGeometry(curve, 30, 0.016, 8), new THREE.MeshStandardMaterial({ color: "#D92B5E", roughness: 0.4 }));
  limb.castShadow = true;
  const line = new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(-0.3, 0.86, 0), new THREE.Vector3(-0.3, 0, 0), new THREE.Vector3(-0.3, -0.86, 0)]);
  const string = new THREE.Line(line, new THREE.LineBasicMaterial({ color: "#ffffff" }));
  string.frustumCulled = false;
  g.userData.string = line.attributes.position;
  g.add(limb, string);
  return g;
}

function makeSight() {
  const g = new THREE.Group();
  const mat = (c: string) => new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide, depthTest: false, fog: false, toneMapped: false });
  const add = (r0: number, r1: number, c: string, order: number) => {
    const m = new THREE.Mesh(new THREE.RingGeometry(r0, r1, 48).rotateY(-Math.PI / 2), mat(c));
    m.renderOrder = order;
    g.add(m);
  };
  add(0.1, 0.122, "#ffffff", 10);
  add(0.105, 0.117, "#1E1C52", 11);
  add(0, 0.015, "#ffffff", 10);
  add(0, 0.01, "#1E1C52", 11);
  return g;
}
