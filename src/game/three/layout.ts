/**
 * Where everything stands, in metres. The home straight runs along +x with the start at x = 0
 * and the finish at x = 100. Lane 1 begins at z = 0 and lanes stack towards +z.
 */
export const LANES = 8;
export const LANE_W = 1.22;
export const TRACK_W = LANES * LANE_W;
export const INNER_R = 36.5;
export const HALF_STRAIGHT = 42.2;
export const CX = 57.8;
export const CZ = -INNER_R;

export const laneZ = (lane: number) => (lane + 0.5) * LANE_W;

export const JUMP = { z: -6.5, start: 28, board: 88, pitStart: 89.5, pitEnd: 99.5 };
export const JAVELIN = { z: CZ, start: -18, line: 32 };
export const ARCHERY = { z: CZ, archer: 24, target: 94, height: 1.5 };
/** The bar hangs along x at `x`, and jumpers cross it towards -z. */
export const HIGH = { x: 66, z: -23 };
export const PODIUM = { x: CX, z: -18 };

export interface RingPoint { x: number; z: number; d: number }

/** Points around the track's stadium shape, `off` metres outside the inner kerb. */
export function ringPoints(off: number, straightSegs = 24, arcSegs = 40): RingPoint[] {
  const r = INNER_R + off;
  const L = HALF_STRAIGHT;
  const pts: RingPoint[] = [];
  // Distance is measured at a fixed radius so textures line up between rings.
  const arc = Math.PI * (INNER_R + 20);
  const total = 4 * L + 2 * arc;
  const push = (x: number, z: number, d: number) => pts.push({ x, z, d: d / total });
  for (let i = 0; i < straightSegs; i++) push(CX - L + (2 * L * i) / straightSegs, CZ + r, (2 * L * i) / straightSegs);
  for (let i = 0; i < arcSegs; i++) {
    const a = Math.PI / 2 - (Math.PI * i) / arcSegs;
    push(CX + L + r * Math.cos(a), CZ + r * Math.sin(a), 2 * L + (arc * i) / arcSegs);
  }
  for (let i = 0; i < straightSegs; i++)
    push(CX + L - (2 * L * i) / straightSegs, CZ - r, 2 * L + arc + (2 * L * i) / straightSegs);
  for (let i = 0; i <= arcSegs; i++) {
    const a = -Math.PI / 2 - (Math.PI * i) / arcSegs;
    push(CX - L + r * Math.cos(a), CZ + r * Math.sin(a), 4 * L + arc + (arc * i) / arcSegs);
  }
  return pts;
}
