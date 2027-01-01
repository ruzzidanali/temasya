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

export function javelinLaunch(runSpeed: number, angle: number): JavelinState {
  const v = 13 + 1.72 * runSpeed;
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
