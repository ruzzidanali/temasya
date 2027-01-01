import { gaussian, type Rng } from "./rng";

const G = 9.81;
const rad = (d: number) => (d * Math.PI) / 180;

/* Long jump */

export const JUMP_SWEET: [number, number] = [21, 31];
export const JUMP_ANGLE_RATE = 70;
export const JUMP_ANGLE_MAX = 50;
const TAKEOFF_HEIGHT = 1.1;
const LANDING_HEIGHT = 0.62;

/** Steeper take-offs cost speed, which puts the best angle in the mid twenties. */
export function jumpFlight(speed: number, angle: number) {
  const u = speed * (1 - (angle / 75) ** 2);
  const vx = u * Math.cos(rad(angle));
  const vy = u * Math.sin(rad(angle));
  const time = (vy + Math.sqrt(vy * vy + 2 * G * (TAKEOFF_HEIGHT - LANDING_HEIGHT))) / G;
  return { vx, vy, time, distance: vx * time };
}

/* High jump. Heights are for the men's bar; the women's sits lower by WOMEN_BAR. */

export const WOMEN_BAR = 0.3;
/** Best place to leave the ground, in metres before the end of the run-up, and how early still counts. */
export const LEAP_AT = 0.5;
export const LEAP_EARLY = 2.3;
/** The moment to arch, as a share of the flight. */
export const ARCH_AT = 0.45;
export const ARCH_WINDOW = 0.15;

/** How high the hips can carry over the bar, before the arch. */
export const leapHeight = (speed: number, before: number, spring = 1) =>
  (1.18 + 0.118 * speed) * spring - 0.13 * Math.abs(before - LEAP_AT);

export const archGain = (u: number | null) => (u === null ? 0 : 0.07 * Math.max(0, 1 - Math.abs(u - ARCH_AT) / ARCH_WINDOW));

export const BAR_HEIGHTS = {
  easy: [1.75, 1.81, 1.87, 1.92, 1.97, 2.01, 2.05],
  medium: [1.9, 1.98, 2.05, 2.11, 2.16, 2.2, 2.24],
  hard: [2.05, 2.13, 2.2, 2.26, 2.31, 2.35, 2.39],
} as const;

/* Javelin */

export const JAVELIN_SWEET: [number, number] = [34, 44];
export const JAVELIN_ANGLE_RATE = 60;
export const JAVELIN_ANGLE_MAX = 70;
const DRAG = 0.0022;

export interface JavelinState {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** `power` is the thrower's strength, where 1 is a full international. */
export function javelinLaunch(runSpeed: number, angle: number, power = 1): JavelinState {
  const v = (13 + 1.72 * runSpeed) * power;
  return { x: 0, y: 1.9, vx: v * Math.cos(rad(angle)), vy: v * Math.sin(rad(angle)) };
}

export function javelinStep(s: JavelinState, wind: number, dt: number): JavelinState {
  const rx = s.vx - wind * 2;
  const v = Math.hypot(rx, s.vy);
  const vx = s.vx - DRAG * v * rx * dt;
  const vy = s.vy - (G + DRAG * v * s.vy) * dt;
  return { x: s.x + vx * dt, y: s.y + vy * dt, vx, vy };
}

export function javelinDistance(runSpeed: number, angle: number, wind: number): number {
  let s = javelinLaunch(runSpeed, angle);
  while (s.y > 0) s = javelinStep(s, wind, 1 / 120);
  return s.x;
}

/* Archery. Offsets are metres from the centre of the target face. */

export const FACE_RADIUS = 0.61;
/** Sideways drift at 70 m for each m/s of crosswind. */
export const WIND_DRIFT = 0.055;
export const MAX_DRAW = 6.5;

export function ringScore(x: number, y: number): number {
  const r = Math.hypot(x, y);
  return r >= FACE_RADIUS ? 0 : 10 - Math.floor((r / FACE_RADIUS) * 10);
}

/** How far the sight wanders after holding the bow for `t` seconds: settles, then shakes. */
export function swayAmount(t: number): number {
  const settle = 0.3 * Math.exp(-t / 0.5);
  const tire = Math.max(0, t - 2.8) * 0.07;
  return 0.03 + settle + tire;
}

export function swayAt(t: number, seed: number): [number, number] {
  const a = swayAmount(t);
  return [
    a * (0.7 * Math.sin(t * 2.3 + seed) + 0.3 * Math.sin(t * 5.1 + seed * 2)),
    a * (0.7 * Math.sin(t * 2.9 + seed * 3) + 0.3 * Math.cos(t * 4.3 + seed)),
  ];
}

export function rivalArrow(rng: Rng, spread: number): number {
  return ringScore(gaussian(rng) * spread, gaussian(rng) * spread);
}
