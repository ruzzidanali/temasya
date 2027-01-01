import * as THREE from "three";
import { sound } from "../audio";
import { CRASH_KEEP, HURDLE_COUNT, HURDLES, hurdleAt, judgeJump, TAKE_OFF, TOUCH_DOWN } from "../hurdling";
import { nation } from "../nations";
import { hurdleTimes, sprintTimes } from "../rivals";
import { between } from "../rng";
import { type Racer, RivalRun, Runner, TOP_SPEED } from "../running";
import { formatMark, rank } from "../scoring";
import type { Action, ResultRow } from "../types";
import { Athlete, POSES, STAND, type Pose } from "./athlete";
import { withPlayerFirst, type EventControl, type Setup } from "./control";
import { HurdleSet } from "./hurdles";
import { laneZ, TRACK_W } from "./layout";
import { DIP, DRIVE_TIME, driveOut, hurdleMove } from "./moves";
import { Official } from "./officials";

const PLAYER_LANE = 3;
const TIME_LIMIT = 32;
const INTRO_EACH = 1.15;

/** The 100 metres, and the hurdles. */
export class Race implements EventControl {
  private phase: "intro" | "marks" | "set" | "run" | "over" | "recall" = "marks";
  private t = 0;
  private clock = 0;
  private setFor = 2;
  private runner = new Runner();
  private athletes: Athlete[];
  private rivals: Racer[];
  private lanes: number[];
  private falseStarts = 0;
  private dipped = false;
  private dipBonus = 0;
  private mark: number | null = null;
  private reaction: number | null = null;
  private starter: Official;
  private sent = false;
  private shown = false;
  private rows: ResultRow[] = [];
  /** Crouches fitted to each body: on your marks, and set. */
  private low: Pose[];
  private high: Pose[];
  /** When each athlete left the blocks. */
  private left: (number | null)[] = [];
  /** How far each has strolled after stopping. */
  private stroll: number[] = [];
  private start: number;
  private hurdles: HurdleSet | null = null;
  /** The next hurdle the player has to clear. */
  private next = 0;
  private jump: { at: number; to: number; t: number; time: number; hits: number | null } | null = null;
  /** Seconds of stumbling left. */
  private trip = 0;
  private seen = 0;
  /** Time on the reel when the gun went, so the finish can be found again. */
  private gunAt = 0;
  private ahead = new THREE.Vector3();

  /** Floats over your athlete so you can find them in the pack. */
  private marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.13).scale(1, 1.5, 1), new THREE.MeshBasicMaterial({ color: "#F6B319", toneMapped: false }));

  constructor(private s: Setup, private event: "sprint" | "hurdles") {
    const over = event === "hurdles";
    this.start = over ? 100 - HURDLES[s.build].distance : 0;
    s.stage.scene.add(this.marker);
    this.starter = new Official(s.stage.scene, "starter", this.start + 0.6, -1.5, -Math.PI / 2 - 0.5, s.looks("starter"));
    this.athletes = s.field.map((c) => new Athlete(nation(c), s.looks(c), s.build));
    this.lanes = [PLAYER_LANE, 4, 2, 5, 1, 6, 0, 7];
    this.athletes.forEach((a, i) => {
      s.stage.scene.add(a.root);
      a.onFoot = () => { const far = i ? Math.abs(a.root.position.x - this.x) + Math.abs(this.lanes[i] - PLAYER_LANE) : 0; if (far < 9) sound.step("track", i ? 0.35 / (1 + far * 0.3) : 1); };
    });
    this.low = this.athletes.map((a) => a.touchDown(POSES.marks));
    this.high = this.athletes.map((a) => a.touchDown(POSES.set));
    const n = s.field.length - 1, length = 100 - this.start;
    this.rivals = s.net?.racers ?? (over ? hurdleTimes(s.rng, n, s.difficulty, s.build === "women") : sprintTimes(s.rng, n, s.difficulty))
      .map((time) => new RivalRun(time, between(s.rng, 0.13, 0.22), length));
    if (over) this.hurdles = new HurdleSet(s.stage.scene, s.build, PLAYER_LANE);
    s.stage.stadium.blocks.visible = true;
    s.stage.stadium.blocks.position.x = this.start;
    s.reel.track(this.athletes, []);
    if (s.intro && !s.net) this.introduce(); else this.marks(true);
  }

  private get title() { return this.event === "hurdles" ? `${100 - this.start} metres hurdles` : "100 metres"; }
  /** Metres run since the start line. */
  private get x() { return this.start + this.runner.x; }

  /** The camera passes along the lanes, naming each athlete. */
  private introduce() {
    this.phase = "intro";
    this.t = 0;
    this.seen = -1;
    const { stage } = this.s;
    this.athletes.forEach((a, i) => {
      a.root.position.set(this.start - 1.7, 0, laneZ(this.lanes[i]));
      a.to(STAND, 1, Infinity);
    });
    stage.excitement = 0.35;
    stage.stadium.setBoard(this.title, "Final");
    this.introCamera();
    stage.cut();
    this.s.hud({ phase: "ready", call: "", note: "", clock: null, place: null, speed: null, toLine: null, standings: null }, true);
  }
  private introCamera() {
    const { stage } = this.s, lane = Math.min(7.4, Math.max(-0.4, this.t / INTRO_EACH - 0.5));
    const z = (lane + 0.5) * 1.22;
    stage.camPos.set(this.start + 1.25, 1.62, z + 0.55);
    stage.camLook.set(this.start - 1.7, 1.42, z - 0.05);
    stage.fov = 40;
    stage.ease = Infinity;
  }

  private marks(cut = false) {
    const { stage, hud, rng } = this.s;
    this.phase = "marks";
    this.t = 0;
    this.clock = 0;
    this.runner = new Runner(1.25 / this.s.skill.start, TOP_SPEED * this.s.skill.speed * (this.event === "hurdles" ? 0.94 : 1));
    this.left = this.athletes.map(() => null);
    this.stroll = this.athletes.map(() => 0);
    this.next = 0;
    this.jump = null;
    this.hurdles?.reset();
    this.setFor = between(rng, 1.3, 2.6);
    this.athletes.forEach((a, i) => { a.airborne = false; a.gaze = null; a.root.position.set(this.start - 0.5, 0, laneZ(this.lanes[i])); });
    stage.excitement = 0.15;
    stage.stadium.setBoard(this.title, "0.00");
    const z = laneZ(PLAYER_LANE);
    stage.camPos.set(this.start + 5.6, 1.25, z + 4.6);
    stage.camLook.set(this.start - 0.3, 0.65, z - 0.3);
    stage.fov = 42;
    stage.ease = 3;
    if (cut) stage.cut();
    sound.say("On your marks");
    hud({ phase: "ready", card: null, call: "On your marks", note: this.falseStarts ? "One more false start and you're out" : "", clock: 0, place: null, speed: 0, toLine: null, standings: null }, true);
  }

  input(action: Action, down: boolean) {
    if (!down) return;
    const foot = action === "left" || action === "right";
    if (this.phase === "intro") { if (this.t > 0.4) this.marks(true); return; }
    if (this.phase === "set" && foot) return this.falseStart();
    if (this.phase !== "run" || this.mark !== null) return;
    if (foot) {
      this.reaction ??= this.clock;
      const ok = this.runner.step(action);
      if (!ok) sound.stumble();
    } else if (action === "action") {
      if (this.hurdles && this.next < HURDLE_COUNT) this.leap();
      else if (!this.dipped) {
        this.dipped = true;
        if (100 - this.x < 3) this.dipBonus = 0.35;
        else this.runner.v *= 0.82;
      }
    }
  }

  private leap() {
    if (this.jump || this.trip > 0) return;
    const before = hurdleAt(this.s.build, this.next) - this.x, { kind, keep } = judgeJump(before);
    if (this.runner.v < 2) return;
    this.runner.v *= keep;
    const to = kind === "hop" ? this.x + 1.6 : hurdleAt(this.s.build, this.next) + (kind === "early" ? 0.5 : TOUCH_DOWN);
    this.jump = { at: this.x, to, t: 0, time: (to - this.x) / this.runner.v, hits: kind === "early" || kind === "late" ? this.next : null };
    if (kind !== "hop") this.next++;
    if (kind === "clean") this.s.hud({ note: "" });
    else this.s.hud({ note: { early: "Too early", late: "Too late", hop: "Wait for the strip" }[kind] }, true);
    sound.push();
  }

  private falseStart() {
    this.falseStarts++;
    sound.gun();
    sound.foul();
    this.t = 0;
    if (this.falseStarts >= 2) {
      this.s.hud({ phase: "scored", call: "Disqualified", note: "You left the blocks before the gun twice" }, true);
      this.finish(null);
      return;
    }
    this.phase = "recall";
    this.s.hud({ phase: "scored", call: "False start", note: "Wait for the gun before you run" }, true);
  }

  private table() {
    return rank(this.event, withPlayerFirst(this.s.field, [this.mark, ...this.rivals.map((r) => r.time)]));
  }

  private finish(mark: number | null) {
    this.mark = mark;
    this.phase = "over";
    this.t = 0;
    const { field, stage, hud } = this.s;
    this.s.net?.report(this.clock, this.runner.x, this.runner.v, mark);
    this.rows = this.table();
    const place = this.rows.findIndex((r) => r.code === field[0]) + 1;
    stage.excitement = place <= 3 && mark !== null ? 1 : 0.55;
    sound.roar(stage.excitement);
    if (mark !== null) {
      stage.stadium.setBoard(this.title, mark.toFixed(2));
      const react = this.reaction === null ? "" : `Reaction ${this.reaction.toFixed(3)} s`;
      hud({ phase: "scored", clock: mark, call: formatMark(this.event, mark), note: react }, true);
      if (place <= 3) sound.good();
    }
  }

  /** The last strides again, from the line. */
  private showFinish() {
    const times = this.rows.flatMap((r) => (r.mark === null ? [] : [r.mark])), { reel } = this.s;
    const mine = this.mark!, third = times[Math.min(2, times.length - 1)];
    const close = this.rows.some((r) => r.code !== this.s.field[0] && r.mark !== null && Math.abs(r.mark - mine) < 0.06);
    const from = Math.min(times[0], mine) - 1.1, to = Math.min(reel.now - this.gunAt, Math.max(third, mine) + 0.28);
    const line: [number, number] = [Math.min(times[0], mine) - 0.12, Math.max(third, mine) + 0.1];
    this.s.replay({
      from: this.gunAt + from, to: this.gunAt + to, rate: 0.32, label: close ? "Photo finish" : "Replay",
      camera: (stage, t) => {
        const c = t - this.gunAt, side = c > line[0];
        // Head-on for the last strides, then level with the line
        if (!side) { stage.camPos.set(106, 1.25, laneZ(3) + 1.5); stage.camLook.set(97, 1.0, laneZ(3)); stage.fov = 34; }
        else { stage.camPos.set(100 - 0.5, 1.9, TRACK_W + 3.6); stage.camLook.set(100 - 0.5, 0.85, laneZ(3)); stage.fov = 38; }
      },
    });
  }

  update(dt: number) {
    const { stage, hud } = this.s;
    this.t += dt;
    const z = laneZ(PLAYER_LANE);
    sound.effort = this.phase === "over" ? Math.max(0, 1 - this.t * 0.12) : this.phase === "run" ? Math.min(0.9, this.runner.x / 90) : 0;
    this.starter.update(dt);
    this.hurdles?.update(dt);
    if (this.phase === "run" && this.clock > 0.9) this.starter.rest();
    const low = this.phase === "marks" || this.phase === "set" || this.phase === "recall";
    this.marker.position.set(this.x - (low ? 0.2 : 0.4), (low ? 1.35 : 2.2) + Math.sin(stage.time * 4) * 0.04, z);
    this.marker.rotation.y = stage.time * 2;
    this.marker.visible = this.phase !== "over" && this.phase !== "intro";

    if (this.phase === "intro") {
      this.introCamera();
      const lane = Math.min(7, Math.floor(this.t / INTRO_EACH)), i = this.lanes.indexOf(lane);
      this.athletes.forEach((a, k) => {
        const on = this.lanes[k] === lane;
        a.gaze = on || Math.abs(this.lanes[k] - lane) < 2 ? stage.camPos : null;
        a.mood = { effort: 0.05, strain: 0.1, smile: on && k % 3 !== 1 ? 0.7 : 0 };
        a.play(on && k % 3 === 0 ? "greet" : k % 2 ? "shake" : "loose", dt, 4);
      });
      if (lane !== this.seen) {
        this.seen = lane;
        hud({ card: { code: this.s.field[i], line: `Lane ${lane + 1}` } }, true);
        if (i === 0) { sound.say(nation(this.s.field[0]).name); stage.excitement = 0.8; } else stage.excitement = 0.35;
      }
      stage.shadowAt(this.start, z);
      if (this.t > INTRO_EACH * 8) this.marks(true);
      return;
    }

    if (low) {
      this.athletes.forEach((a, i) => {
        a.grip.R = a.grip.L = 0.12;
        a.mood = { effort: 0.12, strain: 0.25, smile: 0 };
        // Nobody rises to the set position at quite the same moment
        const up = this.phase === "set" && this.t > 0.04 + ((i * 7) % 5) * 0.035;
        a.to(up ? this.high[i] : this.low[i], dt, up ? 6 : 10);
      });
      stage.shadowAt(this.start, z);
      if (this.phase === "recall" && this.t > 2) this.marks();
      else if (this.phase === "marks" && this.t > 2.1) {
        this.phase = "set";
        this.starter.signal();
        this.t = 0;
        sound.say("Set");
        stage.excitement = 0.02;
        hud({ phase: "set", call: "Set", note: "Wait for the gun" }, true);
      } else if (this.phase === "set" && this.t > this.setFor) {
        this.phase = "run";
        this.gunAt = this.s.reel.now;
        sound.gun();
        stage.excitement = 0.6;
        hud({ phase: "live", call: "Go", note: "" }, true);
      }
      return;
    }

    const disqualified = this.mark === null && this.phase === "over";
    const before = this.x, clockBefore = this.clock;
    this.clock += dt;
    if (!disqualified) {
      if (this.mark === null) this.runner.update(dt);
      else { this.runner.v *= Math.exp(-dt / 1.3); this.runner.x += this.runner.v * dt; }
    }
    this.trip = Math.max(0, this.trip - dt);
    if (this.jump) {
      const j = this.jump, was = j.t / j.time;
      j.t += dt;
      // Nothing to push against in the air
      this.runner.v *= Math.exp(-dt * 0.1);
      if (j.hits !== null && was < 0.6 && j.t / j.time >= 0.6) { this.hurdles!.knock(PLAYER_LANE, j.hits, this.runner.v); sound.clatter(); this.trip = 0.35; }
      if (this.x >= j.to || j.t > j.time * 1.3) { this.jump = null; sound.step("track", 1); }
    }
    if (this.hurdles && !this.jump && this.next < HURDLE_COUNT && this.x > hurdleAt(this.s.build, this.next) - 0.35) {
      this.hurdles.knock(PLAYER_LANE, this.next++, this.runner.v);
      this.runner.v *= CRASH_KEEP;
      this.trip = 0.8;
      sound.clatter();
      stage.excitement = 0.3;
      hud({ note: "Jump at the yellow strip" }, true);
    }
    const line = 100 - this.dipBonus;
    if (this.phase === "run" && this.x >= line) {
      const f = (line - before) / (this.x - before);
      this.finish(Math.round((clockBefore + f * dt) * 100) / 100);
    } else if (this.phase === "run" && this.clock > TIME_LIMIT) {
      hud({ phase: "scored", call: "Out of time", note: "Alternate left and right to run" }, true);
      this.finish(null);
    }

    this.athletes.forEach((a, i) => this.show(a, i, dt, disqualified));

    const px = this.x;
    stage.shadowAt(px, z);
    if (this.phase === "run") {
      this.s.net?.report(this.clock, this.runner.x, this.runner.v, undefined);
      const late = Math.max(0, Math.min(1, (px - 62) / 30));
      // Trail from the side early on, then swing ahead of the field for the finish
      stage.camPos.set(px - 5.5 + late * 13, 2.3 + late * 0.2, z + 6.4);
      stage.camLook.set(px + 3.2 - late * 4, 1.0, z - 1);
      stage.fov = 50;
      stage.ease = 5;
      if (this.clock > 0.9) stage.excitement = Math.max(stage.excitement, 0.5 + px / 220);
      const gap = this.hurdles && this.next < HURDLE_COUNT ? hurdleAt(this.s.build, this.next) - px : null;
      hud({
        clock: this.clock, speed: this.runner.v / TOP_SPEED, toLine: Math.max(0, 100 - px),
        place: 1 + this.rivals.filter((r) => r.at(this.clock).x > this.runner.x).length,
        call: this.clock < 0.8 ? "Go" : "",
        ...(gap !== null ? (gap < TAKE_OFF + 2.2 && gap > 1.3 && !this.jump ? { note: "Jump" } : {}) : { note: px > 88 && !this.dipped ? "Dip at the line" : "" }),
      });
      if (this.clock > 0.5) stage.stadium.setBoard(this.title, this.clock.toFixed(1));
    } else this.after(px, z, dt);
  }

  private after(px: number, z: number, dt: number) {
    const { stage, hud, net } = this.s;
    stage.camPos.set(px + 5.5, 1.7, z + 3.2);
    stage.camLook.set(px, 1.15, z);
    stage.ease = 2.2;
    // Friends may still be running
    const waiting = !!net && this.rivals.some((r) => r.time === null && !r.gone) && this.t < 14;
    if (net) this.rows = this.table();
    if (this.t > 2 && !this.shown) {
      this.shown = true;
      if (this.mark !== null && !net) this.showFinish();
      return;
    }
    const due = (at: number) => this.t > at && this.t - dt <= at;
    if (due(2.5) || (net && this.t > 2.5 && Math.floor(this.t * 2) !== Math.floor((this.t - dt) * 2))) hud({ phase: "done", call: "", note: waiting ? "Waiting for the others" : "", standings: this.rows }, true);
    if (this.t > 4.8 && !waiting && !this.sent) { this.sent = true; this.s.done({ event: this.event, rows: this.rows }); }
  }

  private show(a: Athlete, i: number, dt: number, disqualified: boolean) {
    const { stage } = this.s, me = i === 0, r = me ? null : this.rivals[i - 1].at(this.clock);
    if (me && disqualified) { a.mood = { effort: 0, strain: 0.15, smile: 0 }; a.to(STAND, dt); return; }
    const x = this.start + (r ? r.x : this.runner.x), v = r ? r.v : this.runner.v;
    const racing = x < 100, ran = x - this.start;
    a.root.position.x = Math.min(x, 117 + ((i * 5) % 4)) - 0.5 + this.stroll[i];
    a.root.position.y = 0;
    a.grip.R = a.grip.L = 0.3;
    a.mood = { effort: Math.min(1, 0.1 + ran / 90), strain: racing ? Math.min(0.9, 0.35 + ran / 130) : 0.25, smile: 0 };
    // Eyes rise from the track to the line as the body comes up
    a.gaze = racing && ran > 14 ? this.ahead.set(130, this.hurdles ? 1.1 : 1.5, laneZ(this.lanes[i])) : null;
    if (v < 0.05 && ran < 1) { a.to(this.high[i], dt); return; }
    const since = this.clock - (this.left[i] ??= this.clock);
    if (since < DRIVE_TIME) { a.follow(driveOut, since, dt, 30); a.phase = Math.PI * 0.92; return; }

    if (this.hurdles && racing) {
      const over = this.flight(i, x);
      if (over) {
        const { u, clip } = over, lift = HURDLES[this.s.build].height * 0.47 - 0.16;
        a.airborne = true;
        a.root.position.y = 4 * lift * u * (1 - u) * (clip ? 0.8 : 1);
        a.follow(hurdleMove, u, dt, 34);
        a.phase = Math.PI;
        return;
      }
      if (a.airborne) { a.airborne = false; if (!me && Math.abs(x - this.x) < 7) sound.step("track", 0.4); }
      if (me && this.trip > 0) { const w = Math.sin(this.trip * 22) * 0.3; a.run(v, dt, 0.5, { lean: -0.6, side: w * 0.5, armR: 0.8 + w, armL: 0.9 - w, outR: 0.9, outL: 0.9, elbowR: 0.5, elbowL: 0.5 }); return; }
    }
    // Lean at the line. Rivals do it too.
    const dip = me ? this.dipped && this.mark === null : x > 98.4 && x < 100.3;
    if (dip) { a.run(v, dt, 0.12, DIP); return; }
    if (!racing && v < 1.7) {
      const mine = me ? stage.excitement === 1 && this.rows.findIndex((q) => q.code === this.s.field[0]) < 3 : this.phase === "over" && this.s.field[i] === this.rows[0]?.code;
      if (mine) { a.gaze = null; a.mood = { effort: 0.5, strain: 0, smile: 1 }; a.play("cheer", dt, 4); return; }
      // Walk it off before bending over
      const walk = 1.1 + ((i * 3) % 4) * 0.5;
      if (this.stroll[i] < walk) { this.stroll[i] += 1.15 * dt; a.run(1.15, dt); return; }
      a.to(POSES.spent, dt, 3.2);
      return;
    }
    a.run(v, dt, 0.1 + 0.72 * Math.exp(-ran / 10));
  }

  /** Whether athlete `i` is over a hurdle, and how far through. */
  private flight(i: number, x: number): { u: number; clip: boolean } | null {
    if (i === 0) return this.jump ? { u: Math.min(1, (x - this.jump.at) / (this.jump.to - this.jump.at)), clip: this.jump.hits !== null } : null;
    for (let h = 0; h < HURDLE_COUNT; h++) {
      const at = hurdleAt(this.s.build, h);
      if (x > at - TAKE_OFF && x < at + TOUCH_DOWN) return { u: (x - at + TAKE_OFF) / (TAKE_OFF + TOUCH_DOWN), clip: false };
    }
    return null;
  }

  dispose() {
    this.starter.dispose();
    this.hurdles?.dispose();
    this.marker.removeFromParent();
    this.athletes.forEach((a) => a.dispose());
    this.s.stage.stadium.blocks.position.x = 0;
  }
}
