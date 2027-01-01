import * as THREE from "three";
import { sound } from "../audio";
import { nation } from "../nations";
import * as P from "../physics";
import { fieldMarks } from "../rivals";
import { between } from "../rng";
import { RUN_UP_ACCEL, Runner, TOP_SPEED } from "../running";
import { best, formatMark, rank } from "../scoring";
import type { Action, ResultRow } from "../types";
import { Athlete, CARRY, DRAW_BACK, POSES, STAND } from "./athlete";
import { floor2, withPlayerFirst, type EventControl, type Setup } from "./control";
import { JAVELIN, JUMP } from "./layout";
import { jumpFlightMove, jumpLanding } from "./moves";
import { Official } from "./officials";

const ROUNDS = 3;
/** The recorded throw: where the block begins, and when the hand lets go after that. */
const THROW_FROM = 0.2;
const RELEASE = 0.18;
/** The recorded take-off, from the last moment of contact to the full split in the air. */
const BOUND_FROM = 0.13;
const BOUND_FOR = 0.3;
type Phase = "ready" | "run" | "hold" | "flight" | "landed" | "foul" | "table" | "over";

/** Shared by the long jump and javelin: run up, hold for an angle, release before a line. */
abstract class RunUpEvent implements EventControl {
  protected phase: Phase = "ready";
  protected t = 0;
  protected angle = 0;
  protected runner!: Runner;
  protected player: Athlete;
  protected marks: (number | null)[] = [];
  protected wind = 0;
  private rivals: (number | null)[][];
  private judge: Official;
  private rows: ResultRow[] = [];
  private sent = false;
  /** Whether the last attempt was the best so far. */
  protected pleased = false;

  protected abstract readonly id: "longjump" | "javelin";
  protected abstract readonly title: string;
  protected abstract readonly start: number;
  protected abstract readonly line: number;
  protected abstract readonly z: number;
  protected abstract readonly rate: number;
  protected abstract readonly maxAngle: number;
  protected abstract readonly sweet: [number, number];
  protected abstract readonly verb: string;

  constructor(protected s: Setup, event: "longjump" | "javelin") {
    this.player = new Athlete(nation(s.field[0]), s.looks(s.field[0]), s.build);
    s.stage.scene.add(this.player.root);
    const [jx, jz] = event === "longjump" ? [JUMP.board + 0.6, JUMP.z - 2.1] : [JAVELIN.line - 0.6, JAVELIN.z - 3.2];
    this.judge = new Official(s.stage.scene, "judge", jx, jz, -Math.PI / 2, s.looks("judge"));
    this.player.onFoot = () => sound.step(event === "longjump" && this.player.root.position.x > JUMP.pitStart ? "sand" : "track");
    this.rivals = fieldMarks(s.rng, event, s.field.length - 1, ROUNDS, s.difficulty);
  }

  /** Seconds on the reel when the athlete last let go, for the replay. */
  protected sentAt = 0;
  private replayed = false;
  /** Shows the attempt again from close by. */
  protected abstract again(): void;
  protected watching = new THREE.Vector3();

  private tries() { return this.marks.map((m) => formatMark(this.id, m).replace("No mark", "Foul")); }

  protected get x() { return this.start + this.runner.x; }

  protected abstract launch(): void;
  /** Returns the unrounded distance once the flight ends. */
  protected abstract fly(dt: number): number | null;
  protected abstract runCamera(): void;
  protected abstract onRound(): void;
  protected abstract show(dt: number): void;

  protected round() {
    const { stage, hud, rng } = this.s;
    this.phase = "ready";
    this.t = 0;
    this.angle = 0;
    this.judge.rest();
    this.runner = new Runner(RUN_UP_ACCEL / this.s.skill.start, TOP_SPEED * this.s.skill.speed);
    this.wind = this.id === "javelin" ? Math.round(between(rng, -2, 2) * 10) / 10 : 0;
    stage.wind = this.wind;
    stage.excitement = 0.18;
    this.player.airborne = false;
    this.replayed = false;
    sound.effort = 0;
    this.player.mood = { effort: 0.15 + this.marks.length * 0.08, strain: 0.1, smile: 0 };
    this.player.root.position.set(this.start, 0, this.z);
    this.player.to(STAND, 1, Infinity);
    this.onRound();
    this.runCamera();
    stage.ease = 5;
    stage.cut();
    stage.stadium.setBoard(this.title, formatMark(this.id, best(this.id, this.marks)).replace("No mark", "0.00 m"));
    hud({
      phase: "ready", call: `Attempt ${this.marks.length + 1} of ${ROUNDS}`, note: "Alternate left and right to start running",
      card: this.marks.length ? null : { code: this.s.field[0], line: `${this.title}, ${ROUNDS} attempts` },
      speed: 0, angle: null, sweet: this.sweet, toLine: this.line - this.start, wind: this.id === "javelin" ? this.wind : null,
      tries: this.tries(), triesTotal: ROUNDS, standings: null, clock: null,
    }, true);
  }

  input(action: Action, down: boolean) {
    if (action === "action") {
      if (down && this.phase === "run") { this.phase = "hold"; this.angle = 0; }
      else if (!down && this.phase === "hold") this.release();
      else if (down && this.phase === "table" && this.t > 0.5) this.t = 99;
      return;
    }
    if (!down || (action !== "left" && action !== "right")) return;
    if (this.phase === "ready") {
      this.phase = "run";
      this.s.hud({ phase: "live", card: null, call: "", note: "" }, true);
    }
    if (this.phase === "run") {
      if (!this.runner.step(action)) sound.stumble();
    }
  }

  private release() {
    this.phase = "flight";
    this.t = 0;
    this.sentAt = this.s.reel.now;
    sound.claps = 0;
    this.s.stage.excitement = 0.7;
    this.s.hud({ phase: "flight", call: "", note: "", toLine: null, angle: this.angle }, true);
    this.launch();
  }

  private foul(call: string, note: string) {
    this.phase = "foul";
    this.t = 0;
    this.player.mood = { effort: 0.5, strain: 0.45, smile: 0 };
    this.marks.push(null);
    this.judge.signal(false);
    this.s.stage.excitement = 0.1;
    sound.claps = 0;
    sound.foul();
    sound.gasp();
    this.s.hud({ phase: "scored", call, note, angle: null, toLine: null, tries: this.tries() }, true);
  }

  private land(distance: number) {
    const previous = best(this.id, this.marks);
    const mark = Math.max(0, floor2(distance));
    this.marks.push(mark);
    this.judge.signal(true);
    this.phase = "landed";
    this.t = 0;
    const pb = previous === null || mark > previous;
    this.pleased = pb && mark > 0;
    const off = this.angle < this.sweet[0] ? "A higher angle would go further" : this.angle > this.sweet[1] ? "A lower angle would go further" : "Good angle";
    this.s.stage.excitement = pb ? 1 : 0.5;
    this.s.stage.stadium.setBoard(this.title, formatMark(this.id, mark));
    if (pb) { sound.good(); sound.roar(0.9); sound.say(`${nation(this.s.field[0]).name}, ${mark.toFixed(2)} metres`); } else sound.roar(0.4);
    this.s.hud({ phase: "scored", call: formatMark(this.id, mark), note: `${off} (${Math.round(this.angle)}°)`, tries: this.tries() }, true);
  }

  private showTable() {
    const n = this.marks.length;
    this.phase = n >= ROUNDS ? "over" : "table";
    this.t = 0;
    const all = [best(this.id, this.marks), ...this.rivals.map((m) => best(this.id, m.slice(0, n)))];
    this.rows = rank(this.id, withPlayerFirst(this.s.field, all));
    this.s.hud({
      phase: n >= ROUNDS ? "done" : "scored", call: "", note: "", standings: this.rows, angle: null,
      tries: this.tries(),
    }, true);
  }

  update(dt: number) {
    this.t += dt;
    const { stage, hud } = this.s;
    if (this.phase === "run") this.runner.update(dt);
    if (this.phase === "hold") {
      this.runner.coast(dt);
      this.angle = Math.min(this.maxAngle, this.angle + this.rate * dt);
    }
    if (this.phase === "run" || this.phase === "hold") {
      const left = this.line - this.x;
      if (left < 0) this.foul("Foul", `${this.verb} before the line`);
      else {
        this.runCamera();
        this.player.mood = { effort: Math.min(0.7, 0.15 + this.runner.x / 70), strain: 0.25 + (this.runner.v / TOP_SPEED) * 0.6, smile: 0 };
        stage.excitement = 0.2 + (this.runner.v / TOP_SPEED) * 0.35;
        const note = this.phase === "hold" ? "Release" : left < 9 ? "Hold now" : "";
        hud({ speed: this.runner.v / TOP_SPEED, toLine: left, angle: this.phase === "hold" ? this.angle : null, note });
      }
    } else if (this.phase === "foul") {
      this.runner.v *= Math.exp(-dt * 1.6);
      this.runner.x += this.runner.v * dt;
    } else if (this.phase === "flight") {
      const d = this.fly(dt);
      if (d !== null) this.land(d);
    }
    // The crowd claps the run-up in, faster as it nears the line
    sound.claps = this.phase === "run" || this.phase === "hold" ? 1.6 + 3 * (this.runner.x / (this.line - this.start)) : this.phase === "ready" && this.t > 1 ? 1.2 : 0;
    sound.effort = this.phase === "landed" || this.phase === "table" ? 0.8 - Math.min(0.5, this.t * 0.1) : Math.min(0.7, this.runner.x / 70);
    this.judge.update(dt);
    this.show(dt);
    stage.shadowAt(this.player.root.position.x, this.z);

    if (this.phase === "landed" && this.pleased && !this.replayed && this.t > 1.9) { this.replayed = true; this.again(); return; }
    if ((this.phase === "landed" && this.t > 2.4) || (this.phase === "foul" && this.t > 2)) this.showTable();
    else if (this.phase === "table" && this.t > 3.4) this.round();
    else if (this.phase === "over" && this.t > 2.8 && !this.sent) {
      this.sent = true;
      this.s.done({ event: this.id, rows: this.rows });
    }
  }

  dispose() { this.player.dispose(); this.judge.dispose(); }
}

/** How far the hips trail the heels at landing. */
const LAG = 0.74;

export class LongJump extends RunUpEvent {
  protected readonly id = "longjump";
  protected readonly title = "Long jump";
  protected readonly start = JUMP.start;
  protected readonly line = JUMP.board;
  protected readonly z = JUMP.z;
  protected readonly rate = P.JUMP_ANGLE_RATE;
  protected readonly maxAngle = P.JUMP_ANGLE_MAX;
  protected readonly sweet = P.JUMP_SWEET;
  protected readonly verb = "Jump";
  private flight = P.jumpFlight(0, 0);
  private from = 0;

  constructor(s: Setup) {
    super(s, "longjump");
    s.stage.stadium.jump.visible = true;
    this.round();
  }

  protected onRound() { this.s.reel.track([this.player], []); }

  protected launch() {
    this.flight = P.jumpFlight(this.runner.v * this.s.skill.spring, this.angle);
    sound.push();
    this.from = this.x;
    this.player.airborne = true;
    sound.whoosh();
  }

  protected fly() {
    return this.t >= this.flight.time ? this.from + this.flight.distance - this.line : null;
  }

  protected runCamera() {
    const { stage } = this.s;
    stage.camPos.set(this.x - 5.2, 2.5, this.z + 4.6);
    stage.camLook.set(this.x + 5, 1, this.z - 0.4);
    stage.fov = 50;
  }

  protected show(dt: number) {
    const a = this.player, { stage } = this.s, f = this.flight;
    if (this.phase === "flight") {
      const t = Math.min(this.t, f.time), u = t / f.time;
      a.root.position.set(this.from + f.vx * t - LAG * u, f.vy * t - 4.905 * t * t, this.z);
      // A recorded take-off, then into the hang and the reach for the sand
      if (t < BOUND_FOR) a.take("bound", BOUND_FROM + t, dt, 22); else a.follow(jumpFlightMove, Math.max(u, 0.34), dt, 13);
      a.gaze = this.watching.set(JUMP.pitEnd + 12, 1.2, this.z);
      a.grip.R = a.grip.L = 0.15;
      a.mood = { effort: 0.5, strain: 1, smile: 0 };
      stage.ease = 5;
      stage.camPos.set(JUMP.board + 4.6, 1.7, this.z + 7.6);
      stage.camLook.set(a.root.position.x + 0.8, 1.1, this.z);
      stage.fov = 44;
    } else if (this.phase === "landed") {
      const t = this.t;
      if (t <= dt) {
        stage.burst(new THREE.Vector3(this.from + f.distance, 0.05, this.z), ["#EBD3A0", "#DDBF83", "#F6E6BF"], 130, "sand");
        sound.thud();
      }
      a.airborne = false;
      a.gaze = t > 1 ? stage.camPos : null;
      if (t < 1.25) {
        // The heels stay in the sand while the hips swing over them
        a.root.position.set(this.from + f.distance - LAG + 0.95 * THREE.MathUtils.smoothstep(t, -0.1, 0.95), 0, this.z);
        a.follow(jumpLanding, t, dt, 24);
      } else this.react(dt);
      stage.camPos.set(a.root.position.x + 2.9, 1.6, this.z + 4.6);
      stage.camLook.set(a.root.position.x, 0.95, this.z);
      stage.ease = 2;
    } else if (this.phase === "table" || this.phase === "over") {
      if (this.marks.at(-1) === null) { a.root.position.x = this.x; a.to(STAND, dt, 5); } else this.react(dt);
    } else {
      a.grip.R = a.grip.L = 0.35;
      a.root.position.x = this.x;
      a.gaze = this.watching.set(JUMP.board + (this.runner.x > 48 ? 14 : 0), 0.4 + this.runner.x / 50, this.z);
      if (this.phase === "ready") {
        // Rock from the back foot to the front, as jumpers do before they go
        this.rock += dt;
        const s = Math.sin(this.rock * 2.1);
        a.root.position.x += s * 0.11 - 0.08;
        a.follow(() => ({ ...POSES.ready, lean: -0.2 - s * 0.12, head: 0.15 + s * 0.06, armR: -0.1 - s * 0.35, armL: 0.25 + s * 0.35, toeL: 0.3 + s * 0.25, toeR: -0.1 + s * 0.08 }), 0, dt, 5);
      } else a.run(this.runner.v, dt, 0.08 + 0.4 * Math.exp(-this.runner.x / 9));
    }
  }

  /** Walk out of the sand, celebrating a best. */
  private react(dt: number) {
    const a = this.player;
    a.grip.R = a.grip.L = 0.4;
    a.mood = this.pleased ? { effort: 0.35, strain: 0, smile: 1 } : { effort: 0.45, strain: 0.3, smile: 0 };
    if (this.pleased) { a.play("joy", dt, 5); return; }
    if (this.phase !== "landed" && this.t > 0.6) { a.to(STAND, dt, 5); return; }
    a.root.position.x += 1.25 * dt;
    a.run(1.25, dt);
  }
  private rock = 0;

  protected again() {
    const to = this.sentAt + this.flight.time + 0.55, x = this.from + this.flight.distance;
    this.s.replay({
      from: this.sentAt - 0.45, to, rate: 0.38, label: "Replay",
      // Low beside the pit, turning with the jumper
      camera: (stage, _t, u) => { const p = this.player.root.position; stage.camPos.set(x + 1.6 - u * 0.8, 0.75, this.z + 3.4); stage.camLook.set(p.x + 0.3, p.y + 0.95, this.z); stage.fov = 46 - u * 10; },
    });
  }

  dispose() { super.dispose(); this.s.stage.stadium.jump.visible = false; }
}

export class Javelin extends RunUpEvent {
  protected readonly id = "javelin";
  protected readonly title = "Javelin";
  protected readonly start = JAVELIN.start;
  protected readonly line = JAVELIN.line;
  protected readonly z = JAVELIN.z;
  protected readonly rate = P.JAVELIN_ANGLE_RATE;
  protected readonly maxAngle = P.JAVELIN_ANGLE_MAX;
  protected readonly sweet = P.JAVELIN_SWEET;
  protected readonly verb = "Release";
  private spear = makeJavelin();
  private state: P.JavelinState = P.javelinLaunch(0, 0);
  private from = 0;
  private hand = new THREE.Vector3();
  private old: THREE.Group[] = [];
  private away = false;
  /** From the line of flight to the hand, closed over the first moments. */
  private offset = new THREE.Vector3();

  constructor(s: Setup) {
    super(s, "javelin");
    s.stage.stadium.javelin.visible = true;
    s.stage.scene.add(this.spear);
    this.round();
  }

  protected onRound() {
    if (this.marks.length) {
      // Leave the last throw standing in the grass and take a fresh javelin
      this.old.push(this.spear);
      this.spear = makeJavelin();
      this.s.stage.scene.add(this.spear);
    }
    this.s.reel.track([this.player], [this.spear]);
  }

  protected launch() {
    this.state = P.javelinLaunch(this.runner.v, this.angle, this.s.skill.power);
    this.from = this.x;
    this.away = false;
    sound.push();
  }

  protected fly(dt: number) {
    // The arm takes a moment to whip through before the spear leaves the hand
    if (this.t < RELEASE) return null;
    if (!this.away) {
      this.away = true;
      sound.whoosh();
      this.offset.copy(this.spear.position).sub(new THREE.Vector3(this.from, this.state.y, this.z));
    }
    const steps = Math.max(1, Math.ceil(dt * 120));
    for (let i = 0; i < steps && this.state.y > 0; i++) this.state = P.javelinStep(this.state, this.wind, dt / steps);
    return this.state.y <= 0 ? this.from + this.state.x - this.line : null;
  }

  protected runCamera() {
    const { stage } = this.s;
    stage.camPos.set(this.x - 6, 2.7, this.z + 2.9);
    stage.camLook.set(this.x + 9, 2.1, this.z - 0.3);
    stage.fov = 50;
  }

  protected show(dt: number) {
    const a = this.player, { stage } = this.s, st = this.state;
    const thrown = this.phase === "flight" || this.phase === "landed" || ((this.phase === "table" || this.phase === "over") && this.marks.at(-1) !== null);
    if (this.phase === "ready") this.since = 0; else this.since += dt;
    if (this.phase === "flight" && this.t <= dt) this.since = 0;
    if (thrown) {
      const t = this.since;
      // Block hard on the left leg, then a step to save it before the line
      a.root.position.x = Math.min(this.line - 0.55, a.root.position.x + this.runner.v * dt * (t < RELEASE ? 0.55 : 0.42 * Math.exp(-(t - RELEASE) * 4.5)));
      if (t < 1.15) { a.take("throw", THROW_FROM + t, dt, t < 0.06 ? 26 : 50); a.gaze = t > RELEASE ? this.spear.position : null; }
      else if (this.phase !== "flight" && this.pleased) a.play("joy", dt, 5);
      else a.to(STAND, dt, 4);
      a.grip.R = t < RELEASE ? 0.95 : 0.2;
      a.grip.L = 0.4;
      a.mood = t < 0.5 ? { effort: 0.6, strain: 1, smile: 0 } : { effort: 0.5, strain: 0.1, smile: this.phase !== "flight" && this.pleased ? 1 : 0 };
    }
    if (thrown && this.away) {
      const near = Math.exp(-(this.since - RELEASE) * 9);
      this.spear.position.set(this.from + st.x, Math.max(st.y, 0), this.z).addScaledVector(this.offset, near);
      const aim = Math.atan2(st.vy, st.vx);
      // It flexes for an instant, then sails. In the ground it stays as it struck.
      this.spear.rotation.z += (aim - this.spear.rotation.z) * Math.min(1, dt * 22);
      if (this.phase === "flight") {
        if (this.since > RELEASE + 0.3) {
          stage.camPos.set(this.from + st.x - 10, Math.max(2.4, st.y + 1.2), this.z + 5.5);
          stage.camLook.copy(this.spear.position).add(new THREE.Vector3(3, 0, 0));
          stage.ease = 6;
          this.s.hud({ toLine: null, call: `${Math.max(0, this.from + st.x - this.line).toFixed(0)} m` });
        }
      } else if (this.phase === "landed") {
        if (this.t <= dt) { sound.thud(); stage.burst(this.spear.position, ["#5B3F25", "#3F9A4B", "#7A5A35"], 30, "sand"); }
        // The tail quivers after it sticks
        this.spear.rotation.z = aim + Math.sin(this.t * 62) * 0.045 * Math.exp(-this.t * 5);
        stage.camPos.set(this.from + st.x - 5, 1.6, this.z + 4.2);
        stage.ease = 2.5;
      }
      return;
    }
    if (!thrown) {
      a.grip.R = 0.95;
      a.grip.L = 0.4;
      a.gaze = this.watching.set(this.line + 60, this.phase === "hold" ? 9 : 2.5, this.z);
      a.root.position.x = Math.min(this.x, this.line + 3);
      // The spear bobs with the stride
      const bob = Math.sin(a.phase * 2) * 0.05 * Math.min(1, this.runner.v / 6);
      if (this.phase === "ready") a.follow(() => ({ ...POSES.ready, ...CARRY, lean: -0.05, side: Math.sin(this.ready) * 0.03, head: 0.05 }), 0, dt, 6);
      else if (this.phase === "hold") a.run(this.runner.v, dt, 0, DRAW_BACK);
      else if (this.runner.v < 0.25) a.follow(() => ({ ...STAND, ...CARRY }), 0, dt, 5);
      else a.run(this.runner.v, dt, 0.06, { ...CARRY, armR: CARRY.armR! + bob, twist: Math.sin(a.phase + 2) * 0.1, armL: Math.sin(a.phase + 2) * 0.75, elbowL: 1.25 });
      this.ready += dt * 2;
    }
    a.hand("R", this.hand);
    this.spear.position.copy(this.hand);
    const want = this.phase === "hold" || thrown ? THREE.MathUtils.degToRad(this.angle) : 0.12;
    this.spear.rotation.z += (want - this.spear.rotation.z) * Math.min(1, dt * 14);
  }
  private ready = 0;

  protected again() {
    const at = this.sentAt;
    this.s.replay({
      from: at - 0.7, to: at + 1.0, rate: 0.3, label: "Replay",
      camera: (stage, t) => {
        const p = this.player.root.position, out = THREE.MathUtils.smoothstep(t, at + RELEASE, at + 1);
        stage.camPos.set(p.x + 2.4 - out * 1.2, 1.25 + out * 0.3, this.z + 3.7);
        stage.camLook.set(p.x + 0.2 + out * 2.2, 1.35 + out * 1.1, this.z);
        stage.fov = 44;
      },
    });
  }
  /** Seconds since the throw began. */
  private since = 0;

  dispose() {
    super.dispose();
    [this.spear, ...this.old].forEach((s) => s.removeFromParent());
    this.s.stage.stadium.javelin.visible = false;
  }
}

function makeJavelin(): THREE.Group {
  const g = new THREE.Group();
  const add = (r0: number, r1: number, len: number, x: number, color: string) => {
    const m = new THREE.Mesh(new THREE.CylinderGeometry(r0, r1, len, 8).rotateZ(-Math.PI / 2), new THREE.MeshStandardMaterial({ color, roughness: 0.35 }));
    m.position.x = x;
    m.castShadow = true;
    g.add(m);
  };
  // The grip sits at the origin, so the javelin pivots in the hand
  add(0.02, 0.026, 1.0, 0.55, "#F6B319");
  add(0.001, 0.02, 0.3, 1.2, "#DDE1EC");
  add(0.028, 0.028, 0.18, 0, "#1E1C52");
  add(0.026, 0.008, 1.25, -0.68, "#D92B5E");
  return g;
}
