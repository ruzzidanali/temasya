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

/* Javelin. The spear leaves the hand at RELEASE. */

export const RELEASE = 0.16;
export const javelinThrow = move(
  // Arm angles near pi point overhead, so the hand always travels over the shoulder
  [0, { lean: 0.22, hips: -0.5, twist: -0.55, armR: 3.71, outR: -1.39, elbowR: 0.05, armL: 0.57, elbowL: 0.3, outL: 1.5, look: 0.8, thighL: 0.75, kneeL: -0.15, thighR: -0.1, kneeR: -0.55, head: 0.1 }],
  [0.07, { lean: 0.2, hips: 0.1, twist: -0.35, armR: 3.13, elbowR: 1.1, outR: -1.1, armL: 0.5, elbowL: 0.9, outL: 1.0, look: 0.2, thighL: 0.52, kneeL: -0.03, thighR: -0.35, kneeR: -0.5, toeR: 0.4 }],
  [0.12, { lean: 0.0, hips: 0.3, twist: 0.05, armR: 3.05, elbowR: 1.0, outR: -0.91, armL: 0.2, elbowL: 1.3, outL: 0.6, look: -0.2, thighL: 0.36, thighR: -0.5 }],
  [RELEASE, { lean: -0.22, hips: 0.35, twist: 0.3, armR: 2.9, elbowR: 0.15, outR: -0.55, armL: -0.1, elbowL: 1.5, outL: 0.35, look: -0.45, thighL: 0.18, thighR: -0.5, kneeR: -0.6 }],
  [0.27, { lean: -0.72, side: -0.12, hips: 0.4, twist: 0.75, armR: 1.1, elbowR: 0.15, outR: -0.15, armL: -0.7, elbowL: 1.2, outL: 0.2, look: -0.7, thighL: -0.15, kneeL: -0.15, thighR: 0.1, kneeR: -1.2, toeR: 0 }],
  [0.42, { lean: -0.95, side: -0.15, hips: 0.35, twist: 0.8, armR: 0.35, elbowR: 0.45, thighL: -0.5, kneeL: -0.4, thighR: 0.85, kneeR: -0.95, head: 0.45 }],
  [0.6, { lean: -0.8, side: -0.05, hips: 0.15, twist: 0.45, armR: 0.3, outR: 0.5, look: -0.3, armL: -0.3, outL: 0.9, elbowL: 0.6, thighL: -0.55, kneeL: -1.1, thighR: 0.75, kneeR: -0.85 }],
  [0.85, { lean: -0.5, side: 0, hips: 0, look: 0, twist: 0.1, armR: 0.5, outR: 0.7, outL: 0.9, armL: 0.2, thighL: -0.2, kneeL: -1.2, thighR: 0.45, kneeR: -0.6, head: 0.35 }],
  [1.25, { lean: -0.2, twist: 0, armR: 0.2, outR: 0.3, outL: 0.3, armL: 0.15, elbowR: 0.35, elbowL: 0.35, thighL: 0.05, kneeL: -0.2, thighR: 0.1, kneeR: -0.2, head: 0.25 }],
  [1.6, { lean: -0.02, armR: 0.05, outR: 0.12, outL: 0.12, armL: 0.05, thighL: 0, kneeL: 0, thighR: 0, kneeR: 0, head: 0.1 }],
);

/* Archery. Time 0 is the start of a new arrow. */

const SIDEON: Partial<Pose> = { spreadR: 0.16, spreadL: 0.16 };
export const nock = move(
  [0, { ...SIDEON, outL: 0.45, elbowL: 0.15, armR: -0.1, outR: 0.3, elbowR: 0.9 }],
  [0.35, { armR: -0.35, outR: 0.45, elbowR: 1.25, side: 0.06 }],
  [0.6, { armR: 0.4, outR: 0.3, elbowR: 1.5, side: 0, armL: 0.35, elbowL: 0.55, outL: 0.5, head: -0.2 }],
  [0.95, { armR: 0.75, outR: -0.15, elbowR: 1.5, armL: 0.55, outL: 0.55, elbowL: 0.45, head: -0.3 }],
  [1.35, { armR: 0.7, outR: 0, elbowR: 1.45, armL: 0.35, outL: 0.7, elbowL: 0.2, head: -0.1, look: 0.7 }],
);
export const drawBow = move(
  [0, { ...SIDEON, armR: 0.7, outR: 0.2, elbowR: 1.5, armL: 0.25, outL: 1.0, elbowL: 0.08, look: 1.0 }],
  [0.16, { armR: 0.4, outR: 1.25, elbowR: 1.9, armL: 0, outL: 1.5, elbowL: 0 }],
  [0.42, { armR: 0, outR: 1.66, elbowR: 2.45, outL: 1.55, look: 1.3 }],
);
export const loose = move(
  [0, { ...SIDEON, armR: 0, outR: 1.66, elbowR: 2.45, armL: 0, outL: 1.55, elbowL: 0, look: 1.3 }],
  [0.09, { outR: 1.72, elbowR: 2.1, armR: -0.25, outL: 1.5 }],
  [0.3, { outR: 1.6, elbowR: 1.7, armR: -0.35, outL: 1.45 }],
  [0.9, { outR: 0.9, elbowR: 1.3, armR: 0, outL: 1.1 }],
);
