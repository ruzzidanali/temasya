import * as THREE from "three";
import { sound } from "../audio";
import { nation } from "../nations";
import { sprintTimes } from "../rivals";
import { between } from "../rng";
import { RivalRun, Runner, TOP_SPEED } from "../running";
import { formatMark, rank } from "../scoring";
import type { Action, ResultRow } from "../types";
import { Athlete, POSES, runPose } from "./athlete";
import { withPlayerFirst, type EventControl, type Setup } from "./control";
import { laneZ } from "./layout";
import { Official } from "./officials";

const PLAYER_LANE = 3;
const TIME_LIMIT = 25;

export class Sprint implements EventControl {
  private phase: "marks" | "set" | "run" | "over" | "recall" = "marks";
  private t = 0;
  private clock = 0;
  private setFor = 2;
  private runner = new Runner();
  private athletes: Athlete[];
  private rivals: RivalRun[];
  private lanes: number[];
  private falseStarts = 0;
  private dipped = false;
  private dipBonus = 0;
  private mark: number | null = null;
  private reaction: number | null = null;
  private starter: Official;
  private sent = false;
  private rows: ResultRow[] = [];

  /** Floats over your athlete so you can find them in the pack. */
  private marker = new THREE.Mesh(new THREE.OctahedronGeometry(0.13).scale(1, 1.5, 1), new THREE.MeshBasicMaterial({ color: "#F6B319", toneMapped: false }));

  constructor(private s: Setup) {
    s.stage.scene.add(this.marker);
    this.starter = new Official(s.stage.scene, "starter", 0.6, -1.5, -Math.PI / 2 - 0.5, s.looks("starter"));
    this.athletes = s.field.map((c) => new Athlete(nation(c), s.looks(c), s.build));
    const others = [4, 2, 5, 1, 6, 0, 7];
    this.lanes = [PLAYER_LANE, ...others];
    this.athletes.forEach((a) => s.stage.scene.add(a.root));
    this.rivals = sprintTimes(s.rng, s.field.length - 1, s.difficulty).map((time) => new RivalRun(time, between(s.rng, 0.13, 0.22)));
    s.stage.stadium.blocks.visible = true;
    this.marks(true);
  }

  private marks(cut = false) {
    const { stage, hud, rng } = this.s;
    this.phase = "marks";
    this.t = 0;
    this.clock = 0;
    this.runner = new Runner();
    this.setFor = between(rng, 1.3, 2.6);
    this.athletes.forEach((a, i) => a.root.position.set(-0.5, 0, laneZ(this.lanes[i])));
    stage.excitement = 0.15;
    stage.stadium.setBoard("100 metres", "0.00");
    const z = laneZ(PLAYER_LANE);
    stage.camPos.set(5.6, 1.25, z + 4.6);
    stage.camLook.set(-0.3, 0.65, z - 0.3);
    stage.fov = 42;
    stage.ease = 3;
    if (cut) stage.cut();
    hud({ phase: "ready", call: "On your marks", note: this.falseStarts ? "One more false start and you're out" : "", clock: 0, place: null, speed: 0, toLine: null, standings: null }, true);
  }

  input(action: Action, down: boolean) {
    if (!down) return;
    const foot = action === "left" || action === "right";
    if (this.phase === "set" && foot) return this.falseStart();
    if (this.phase !== "run" || this.mark !== null) return;
    if (foot) {
      this.reaction ??= this.clock;
      const ok = this.runner.step(action);
      if (ok) sound.step(); else sound.stumble();
    } else if (action === "action" && !this.dipped) {
      this.dipped = true;
      if (100 - this.runner.x < 3) this.dipBonus = 0.35;
      else this.runner.v *= 0.82;
    }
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

  private finish(mark: number | null) {
    this.mark = mark;
    this.phase = "over";
    this.t = 0;
    const { field, stage, hud } = this.s;
    this.rows = rank("sprint", withPlayerFirst(field, [mark, ...this.rivals.map((r) => r.time)]));
    const place = this.rows.findIndex((r) => r.code === field[0]) + 1;
    stage.excitement = place <= 3 && mark !== null ? 1 : 0.55;
    if (mark !== null) {
      stage.stadium.setBoard("100 metres", mark.toFixed(2));
      const react = this.reaction === null ? "" : `Reaction ${this.reaction.toFixed(3)} s`;
      hud({ phase: "scored", clock: mark, call: formatMark("sprint", mark), note: react }, true);
      if (place <= 3) sound.good();
    }
  }

  update(dt: number) {
    const { stage, hud } = this.s;
    this.t += dt;
    const z = laneZ(PLAYER_LANE);
    this.starter.update(dt);
    if (this.phase === "run" && this.clock > 0.9) this.starter.rest();
    const low = this.phase === "marks" || this.phase === "set" || this.phase === "recall";
    this.marker.position.set(this.runner.x - (low ? 0.2 : 0.4), (low ? 1.35 : 2.2) + Math.sin(stage.time * 4) * 0.04, z);
    this.marker.rotation.y = stage.time * 2;
    this.marker.visible = this.phase !== "over";

    if (this.phase === "marks" || this.phase === "set" || this.phase === "recall") {
      this.athletes.forEach((a) => a.to(this.phase === "set" ? POSES.set : POSES.marks, dt, this.phase === "set" ? 7 : 10));
      stage.shadowAt(0, z);
      if (this.phase === "recall" && this.t > 2) this.marks();
      else if (this.phase === "marks" && this.t > 2.1) {
        this.phase = "set";
        this.starter.signal();
        this.t = 0;
        sound.beep();
        stage.excitement = 0.02;
        hud({ phase: "set", call: "Set", note: "Wait for the gun" }, true);
      } else if (this.phase === "set" && this.t > this.setFor) {
        this.phase = "run";
        sound.gun();
        stage.excitement = 0.6;
        hud({ phase: "live", call: "Go", note: "" }, true);
      }
      return;
    }

    const disqualified = this.mark === null && this.phase === "over";
    const before = this.runner.x, clockBefore = this.clock;
    this.clock += dt;
    if (!disqualified) {
      if (this.mark === null) this.runner.update(dt);
      else { this.runner.v *= Math.exp(-dt / 1.3); this.runner.x += this.runner.v * dt; }
    }
    const line = 100 - this.dipBonus;
    if (this.phase === "run" && this.runner.x >= line) {
      const f = (line - before) / (this.runner.x - before);
      this.finish(Math.round((clockBefore + f * dt) * 100) / 100);
    } else if (this.phase === "run" && this.clock > TIME_LIMIT) {
      hud({ phase: "scored", call: "Out of time", note: "Alternate left and right to run" }, true);
      this.finish(null);
    }

    this.athletes.forEach((a, i) => {
      if (i === 0) {
        if (disqualified) { a.to(POSES.spent, dt, 5); return; }
        a.root.position.x = this.runner.x - 0.5;
        if (this.clock < 0.25) { a.phase = 1.3; a.to(POSES.set, dt); }
        else if (this.dipped && this.mark === null) { a.phase += 9 * dt; a.to({ ...runPose(a.phase, 0.9), lean: -0.7, armR: -1, armL: -1 }, dt, 22); }
        else if (this.mark !== null && this.runner.v < 2) a.to(stage.excitement === 1 ? POSES.cheer : POSES.spent, dt, 5);
        else a.run(this.runner.v, dt, 0.1 + 0.75 * Math.exp(-this.runner.x / 9));
        return;
      }
      const r = this.rivals[i - 1].at(this.clock);
      a.root.position.x = Math.min(r.x, 117 + (i % 3)) - 0.5;
      if (r.v < 0.05 && r.x < 1) a.to(POSES.set, dt);
      else if (r.v < 1.5 && r.x > 100) a.to(POSES.spent, dt, 5);
      else a.run(r.v, dt, 0.1 + 0.75 * Math.exp(-r.x / 9));
    });

    const px = this.runner.x;
    stage.shadowAt(px, z);
    if (this.phase === "run") {
      const late = Math.max(0, Math.min(1, (px - 62) / 30));
      // Trail from the side early on, then swing ahead of the field for the finish
      stage.camPos.set(px - 5.5 + late * 13, 2.3 + late * 0.2, z + 6.4);
      stage.camLook.set(px + 3.2 - late * 4, 1.0, z - 1);
      stage.fov = 50;
      stage.ease = 5;
      if (this.clock > 0.9) stage.excitement = 0.5 + px / 220;
      hud({
        clock: this.clock, speed: this.runner.v / TOP_SPEED, toLine: Math.max(0, 100 - px),
        place: 1 + this.rivals.filter((r) => r.at(this.clock).x > px).length,
        call: this.clock < 0.8 ? "Go" : "", note: px > 88 && !this.dipped ? "Dip at the line" : "",
      });
      if (this.clock > 0.5) stage.stadium.setBoard("100 metres", this.clock.toFixed(1));
    } else {
      stage.camPos.set(px + 5.5, 1.7, z + 3.2);
      stage.camLook.set(px, 1.15, z);
      stage.ease = 2.2;
      if (this.t > 2.4 && this.t - dt <= 2.4) hud({ phase: "done", call: "", note: "", standings: this.rows }, true);
      if (this.t > 4.6 && !this.sent) { this.sent = true; this.s.done({ event: "sprint", rows: this.rows }); }
    }
  }

  dispose() { this.starter.dispose(); this.marker.removeFromParent(); this.athletes.forEach((a) => a.dispose()); }
}
