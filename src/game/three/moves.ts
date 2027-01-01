import { STAND, type Pose } from "./pose";

/**
 * Techniques as timed key poses. Each key only lists what changes, and a smooth curve runs through
 * them all, so limbs speed up and slow down instead of snapping from pose to pose.
 */
export type Move = (t: number) => Pose;
type Key = [time: number, change: Partial<Pose>];
const KEYS = Object.keys(STAND) as (keyof Pose)[];

export function move(...keys: Key[]): Move {
  const times = keys.map(([t]) => t), poses: Pose[] = [];
  let now: Pose = { ...STAND };
  for (const [, change] of keys) poses.push((now = { ...now, ...change }));
  const last = keys.length - 1;
  return (t) => {
    if (t <= times[0]) return poses[0];
    if (t >= times[last]) return poses[last];
    let i = 0;
    while (t > times[i + 1]) i++;
    const h = times[i + 1] - times[i], u = (t - times[i]) / h, out = {} as Pose;
    for (const k of KEYS) {
      const a = poses[i][k], b = poses[i + 1][k];
      // Slopes that never overshoot a key where the joint changes direction
      const before = i > 0 ? (a - poses[i - 1][k]) / (times[i] - times[i - 1]) : 0, here = (b - a) / h;
      const after = i + 2 <= last ? (poses[i + 2][k] - b) / (times[i + 2] - times[i + 1]) : 0;
      const slope = (p: number, q: number) => (p * q <= 0 ? 0 : (2 * p * q) / (p + q));
      const m0 = slope(before, here) * h, m1 = slope(here, after) * h;
      const u2 = u * u, u3 = u2 * u;
      out[k] = (2 * u3 - 3 * u2 + 1) * a + (u3 - 2 * u2 + u) * m0 + (-2 * u3 + 3 * u2) * b + (u3 - u2) * m1;
    }
    return out;
  };
}

/* Sprint */

/** Leaving the blocks: the front leg drives, the back knee punches through, the arms split wide. */
export const DRIVE_TIME = 0.34;
export const driveOut = move(
  [0, { lean: -1.75, head: 0.75, armR: 1.86, armL: 1.86, elbowR: 0.05, elbowL: 0.05, outR: 0.16, outL: 0.16, thighR: 0.9, kneeR: -1.45, thighL: 0.35, kneeL: -1.3, toeR: 0.25, toeL: 0.5 }],
  [0.1, { lean: -1.42, head: 0.65, armR: 0.7, armL: 2.0, elbowR: 0.9, elbowL: 0.7, thighR: 0.6, kneeR: -1.1, thighL: 0.65, kneeL: -1.7, twist: -0.12, toeL: 0.1 }],
  [0.22, { lean: -1.08, head: 0.5, armR: -0.95, armL: 2.05, elbowR: 1.1, elbowL: 1.35, thighR: -0.3, kneeR: -0.45, thighL: 1.25, kneeL: -1.85, twist: -0.25 }],
  [DRIVE_TIME, { lean: -0.92, head: 0.42, armR: -1.1, armL: 1.5, elbowR: 1.2, elbowL: 1.5, thighR: -0.75, kneeR: -0.15, thighL: 1.2, kneeL: -1.45 }],
);

/** Chest thrown at the line, arms flung back. */
export const DIP: Partial<Pose> = { lean: -0.78, head: 0.35, armR: -1.35, armL: -1.35, elbowR: 0.3, elbowL: 0.3, outR: 0.3, outL: 0.3 };

/* Hurdles. Time runs from 0 at take-off, off the right foot, to 1 when the left lands. */

export const hurdleMove = move(
  [0, { lean: -0.38, head: 0.25, thighL: 1.45, kneeL: -1.5, thighR: -0.5, kneeR: -0.08, toeR: 0.5, armR: 1.5, elbowR: 0.6, outR: -0.05, armL: -0.7, elbowL: 1.3, outL: 0.25 }],
  [0.22, { lean: -0.72, head: 0.5, thighL: 1.78, kneeL: -0.6, thighR: -0.42, kneeR: -0.75, spreadR: 0.35, armR: 1.75, elbowR: 0.25, armL: -0.85, elbowL: 1.35 }],
  [0.45, { lean: -0.88, head: 0.62, thighL: 1.55, kneeL: -0.14, thighR: 0.2, kneeR: -1.6, spreadR: 1.2, toeR: -0.35, armR: 1.55, outR: 0.25, armL: -0.6 }],
  [0.68, { lean: -0.66, head: 0.48, thighL: 0.95, kneeL: -0.05, toeL: 0.25, thighR: 1.15, kneeR: -1.85, spreadR: 1.05, armR: 0.5, outR: 0.75, elbowR: 0.7, armL: 0.5, elbowL: 1.3 }],
  [1, { lean: -0.32, head: 0.22, thighL: 0.28, kneeL: -0.06, toeL: 0.15, thighR: 1.5, kneeR: -1.65, spreadR: 0.12, toeR: 0, armR: -0.75, outR: 0.25, elbowR: 1.2, armL: 1.3, outL: 0.05 }],
);

/* Long jump. Time runs from 0 at take-off to 1 at landing. */

export const jumpFlightMove = move(
  [0, { lean: 0.02, head: 0.1, thighL: -0.5, kneeL: -0.06, thighR: 1.35, kneeR: -1.75, armL: 2.0, armR: -0.7, elbowL: 1.0, elbowR: 1.0, toeL: 0.5 }],
  [0.14, { thighL: -0.62, kneeL: -0.25, thighR: 1.5, kneeR: -1.45, armL: 2.35, armR: -0.5, elbowL: 0.6, elbowR: 0.7 }],
  [0.34, { lean: 0.14, head: 0.02, thighL: -0.4, kneeL: -1.05, thighR: 0.25, kneeR: -0.55, armL: 3.0, armR: 1.6, outR: 0.7, outL: 0.05, elbowL: 0.3, elbowR: 0.4, toeL: 0.3 }],
  [0.5, { lean: 0.2, head: -0.05, thighL: -0.3, kneeL: -1.3, thighR: -0.35, kneeR: -1.05, armL: 3.1, armR: 3.0, outR: -0.15, outL: -0.15, elbowL: 0.25, elbowR: 0.25, toeR: 0.3 }],
  [0.68, { lean: -0.12, head: -0.1, thighL: 0.55, kneeL: -1.55, thighR: 0.5, kneeR: -1.5, armL: 2.75, armR: 2.75, toeR: 0, toeL: 0 }],
  [0.84, { lean: -0.55, head: 0.05, thighL: 1.3, kneeL: -0.85, thighR: 1.28, kneeR: -0.8, armL: 1.95, armR: 1.95, elbowL: 0.15, elbowR: 0.15, outR: 0.1, outL: 0.1 }],
  [1, { lean: -0.78, head: 0.2, thighL: 1.32, kneeL: -0.2, thighR: 1.3, kneeR: -0.18, armL: 1.0, armR: 1.0, toeR: -0.35, toeL: -0.35 }],
);
/** Heels hit the sand, knees fold, the hips ride over the feet, then up. */
export const jumpLanding = move(
  [0, { lean: -0.78, head: 0.2, thighL: 1.32, kneeL: -0.3, thighR: 1.3, kneeR: -0.28, armL: 0.9, armR: 0.9, elbowL: 0.2, elbowR: 0.2, outR: 0.15, outL: 0.15, toeR: -0.3, toeL: -0.3 }],
  [0.13, { lean: -0.95, thighL: 1.75, kneeL: -1.55, thighR: 1.72, kneeR: -1.5, armL: 0.1, armR: 0.1, toeR: 0, toeL: 0 }],
  [0.34, { lean: -1.0, head: 0.35, thighL: 1.95, kneeL: -2.35, thighR: 1.9, kneeR: -2.3, armL: 1.2, armR: 1.3, outR: 0.35, outL: 0.35, elbowL: 0.4, elbowR: 0.4 }],
  [0.62, { lean: -0.85, head: 0.4, thighL: 1.5, kneeL: -2.1, thighR: 1.35, kneeR: -1.95, armL: 1.35, armR: 1.4 }],
  [1.05, { lean: -0.25, head: 0.1, thighL: 0.35, kneeL: -0.5, thighR: 0.3, kneeR: -0.4, armL: 0.3, armR: 0.35, outR: 0.2, outL: 0.2 }],
  [1.3, { lean: -0.05, thighL: 0.05, kneeL: -0.08, thighR: 0.05, kneeR: -0.08, armL: 0.05, armR: 0.05 }],
);

/* High jump. Time runs from 0 at take-off, past the bar at a half, to 1 on the mat. `pitch` lays the body back. */

export const flop = move(
  [0, { lean: 0.06, head: 0.1, pitch: -0.08, thighR: 1.35, kneeR: -1.7, thighL: -0.12, kneeL: -0.03, toeL: 0.6, armR: 2.1, armL: 2.3, elbowR: 0.9, elbowL: 0.9, outR: 0.1, outL: 0.1 }],
  [0.17, { lean: 0.1, head: 0.1, pitch: 0.28, thighR: 1.2, kneeR: -1.6, thighL: -0.2, kneeL: -0.25, armR: 2.5, armL: 2.7, elbowR: 0.5, elbowL: 0.5 }],
  [0.35, { lean: 0.28, head: 0.35, pitch: 0.95, thighR: 0.25, kneeR: -1.35, thighL: -0.2, kneeL: -1.0, toeL: 0.2, armR: 1.4, armL: 1.9, outR: 0.5, outL: 0.3, spreadR: 0.3, spreadL: 0.3 }],
  [0.5, { lean: 0.5, head: 0.6, pitch: 1.5, thighR: -0.42, kneeR: -1.5, thighL: -0.45, kneeL: -1.45, armR: 0.25, armL: 0.3, outR: 0.5, outL: 0.5, elbowR: 0.3, elbowL: 0.3 }],
  [0.66, { lean: 0.2, head: 0.1, pitch: 1.85, thighR: 0.45, kneeR: -1.15, thighL: 0.42, kneeL: -1.1, armR: 0.4, armL: 0.4, outR: 0.8, outL: 0.8 }],
  [0.82, { lean: -0.25, head: -0.4, pitch: 2.0, thighR: 1.15, kneeR: -0.35, thighL: 1.1, kneeL: -0.35, outR: 1.2, outL: 1.2 }],
  [1, { lean: -0.4, head: -0.55, pitch: 2.05, thighR: 1.35, kneeR: -0.5, thighL: 1.3, kneeL: -0.5, outR: 1.4, outL: 1.4 }],
);
/** Sinking into the mat. Time in seconds. */
export const onMat = move(
  [0, { lean: -0.4, head: -0.55, pitch: 2.05, thighR: 1.35, kneeR: -0.5, thighL: 1.3, kneeL: -0.5, outR: 1.4, outL: 1.4, armR: 0.4, armL: 0.4, spreadR: 0.3, spreadL: 0.3 }],
  [0.3, { lean: -0.3, pitch: 1.9, thighR: 1.5, kneeR: -1.2, thighL: 1.4, kneeL: -1.1, outR: 1.55, outL: 1.55 }],
  [0.8, { lean: -0.12, head: -0.3, pitch: 1.62, thighR: 0.75, kneeR: -1.3, thighL: 0.55, kneeL: -1.0, outR: 1.3, outL: 1.35 }],
);
