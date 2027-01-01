/**
 * Running model shared by the sprint, long jump and javelin.
 * Tapping sets a cadence, cadence sets a target speed, and the body takes time to reach it.
 */
export const TOP_SPEED = 12.4;
const CADENCE_MEMORY = 0.5;

/** Field athletes build speed gradually, so the whole runway matters. */
export const RUN_UP_ACCEL = 2.2;

export class Runner {
  x = 0;
  v = 0;
  cadence = 0;
  private lastFoot: "left" | "right" | null = null;

  /** `top` is this athlete's own limit in metres per second. */
  constructor(private accelTime = 1.25, private top = TOP_SPEED) {}

  /** Returns false when the same foot is used twice, which breaks the rhythm. */
  step(foot: "left" | "right"): boolean {
    if (foot === this.lastFoot) {
      this.cadence *= 0.65;
      return false;
    }
    this.lastFoot = foot;
    this.cadence = Math.min(this.cadence + 1 / CADENCE_MEMORY, 16);
    return true;
  }

  get targetSpeed(): number {
    return this.top * (1 - Math.exp(-this.cadence / 3.4));
  }

  update(dt: number) {
    this.cadence *= Math.exp(-dt / CADENCE_MEMORY);
    this.v += (this.targetSpeed - this.v) * (1 - Math.exp(-dt / this.accelTime));
    this.x += this.v * dt;
  }

  /** Carry speed through while setting a launch angle. */
  coast(dt: number) {
    this.v *= Math.exp(-dt * 0.12);
    this.x += this.v * dt;
  }
}

/** Anyone in the next lane: a rival, or a friend over the network. `time` stays null until a friend finishes. */
export interface Racer {
  time: number | null;
  /** A friend who was disqualified or lost the connection, and will not finish. */
  gone?: boolean;
  at(clock: number): { x: number; v: number };
}

/** A rival's race, solved so they cross 100 m at exactly `time`. */
export class RivalRun implements Racer {
  private vmax: number;
  private tau = 1.25;
  constructor(public time: number, public reaction: number, private distance = 100) {
    const t = time - reaction;
    this.vmax = distance / (t - this.tau * (1 - Math.exp(-t / this.tau)));
  }
  at(time: number): { x: number; v: number } {
    const t = time - this.reaction;
    if (t <= 0) return { x: 0, v: 0 };
    const over = time - this.time;
    if (over > 0) {
      const v = this.speed(this.time - this.reaction) * Math.exp(-over / 1.4);
      const v0 = this.speed(this.time - this.reaction);
      return { x: this.distance + v0 * 1.4 * (1 - Math.exp(-over / 1.4)), v };
    }
    return { x: this.vmax * (t - this.tau * (1 - Math.exp(-t / this.tau))), v: this.speed(t) };
  }
  private speed(t: number) {
    return this.vmax * (1 - Math.exp(-t / this.tau));
  }
}
