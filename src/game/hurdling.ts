import type { Build } from "./three/human";

/** Official layouts. The finish is always at x = 100. */
export const HURDLES: Record<Build, { distance: number; first: number; gap: number; height: number }> = {
  men: { distance: 110, first: 13.72, gap: 9.14, height: 1.067 },
  women: { distance: 100, first: 13, gap: 8.5, height: 0.838 },
};
export const HURDLE_COUNT = 10;
/** Where elite hurdlers leave the ground, in metres before the hurdle, and where they land after it. */
export const TAKE_OFF = 2.1;
export const TOUCH_DOWN = 1.35;

export const hurdleAt = (b: Build, i: number) => 100 - HURDLES[b].distance + HURDLES[b].first + HURDLES[b].gap * i;

export type Clearance = "clean" | "early" | "late" | "hop";

/** Judge a jump by how far before the hurdle it began. `keep` is the share of speed that survives. */
export function judgeJump(before: number): { kind: Clearance; keep: number } {
  if (before > 3.6) return { kind: "hop", keep: 0.93 };
  if (before > 2.95) return { kind: "early", keep: 0.8 };
  if (before < 1.25) return { kind: "late", keep: 0.8 };
  return { kind: "clean", keep: 1 - 0.035 * Math.min(1, Math.abs(before - TAKE_OFF) / 0.85) };
}
/** Running straight into one. */
export const CRASH_KEEP = 0.45;
