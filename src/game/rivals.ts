import { rivalArrow } from "./physics";
import { between, type Rng } from "./rng";
import type { Difficulty } from "./types";

/** Worst to best mark a rival can produce, by difficulty. */
const RANGE = {
  sprint: { easy: [12.4, 11.0], medium: [11.5, 10.35], hard: [10.7, 9.85] },
  hurdles: { easy: [16.2, 14.3], medium: [15, 13.35], hard: [13.9, 12.85] },
  longjump: { easy: [5.7, 6.9], medium: [6.5, 7.6], hard: [7.2, 8.3] },
  javelin: { easy: [54, 70], medium: [64, 80], hard: [73, 88] },
} as const;

/** Spread of a rival's arrows in metres. Smaller is better. */
const SPREAD: Record<Difficulty, [number, number]> = {
  easy: [0.25, 0.16],
  medium: [0.17, 0.1],
  hard: [0.11, 0.065],
};

/** Seven skill levels spread from weak to strong, so every field has a favourite and a tail. */
function skills(rng: Rng, n: number): number[] {
  const list = Array.from({ length: n }, (_, i) => (i + rng()) / n);
  for (let i = n - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [list[i], list[j]] = [list[j], list[i]];
  }
  return list;
}

const round2 = (n: number) => Math.round(n * 100) / 100;

export function sprintTimes(rng: Rng, n: number, difficulty: Difficulty): number[] {
  const [worst, top] = RANGE.sprint[difficulty];
  return skills(rng, n).map((s) => round2(worst + (top - worst) * s));
}

/** The women's race is shorter and lower, so it runs about a second quicker. */
export function hurdleTimes(rng: Rng, n: number, difficulty: Difficulty, women = false): number[] {
  const [worst, top] = RANGE.hurdles[difficulty];
  return skills(rng, n).map((s) => round2(worst + (top - worst) * s - (women ? 1.1 : 0)));
}

/** The best height each rival can clear on a perfect day, before the women's bar is taken into account. */
const SPRING: Record<Difficulty, [number, number]> = { easy: [1.8, 2.02], medium: [1.95, 2.22], hard: [2.1, 2.36] };

/** Each rival's whole competition over `heights`: what they cleared, and how many misses it took. */
export function highJumpCards(rng: Rng, n: number, heights: number[], difficulty: Difficulty): { cleared: number[]; missesAt: number[] }[] {
  const [low, high] = SPRING[difficulty];
  return skills(rng, n).map((s) => {
    const limit = low + (high - low) * s, cleared: number[] = [], missesAt: number[] = [];
    for (const h of heights) {
      const p = h > limit ? 0 : Math.min(0.97, 0.5 + (limit - h) * 7);
      let miss = 0;
      while (miss < 3 && rng() >= p) miss++;
      missesAt.push(miss);
      if (miss === 3) break;
      cleared.push(h);
    }
    return { cleared, missesAt };
  });
}

/** marks[rival][round]. About one attempt in eight is a foul, but never all three. */
export function fieldMarks(
  rng: Rng, event: "longjump" | "javelin", n: number, rounds: number, difficulty: Difficulty,
): (number | null)[][] {
  const [worst, top] = RANGE[event][difficulty];
  return skills(rng, n).map((s) => {
    const marks = Array.from({ length: rounds }, (): number | null => {
      if (rng() < 0.12) return null;
      const q = Math.min(1, Math.max(0, s + between(rng, -0.22, 0.04)));
      return round2(worst + (top - worst) * q);
    });
    if (!marks.some((m) => m !== null)) marks[rounds - 1] = round2(worst);
    return marks;
  });
}

/** arrows[rival][arrow] */
export function archeryArrows(rng: Rng, n: number, arrows: number, difficulty: Difficulty): number[][] {
  const [worst, top] = SPREAD[difficulty];
  return skills(rng, n).map((s) =>
    Array.from({ length: arrows }, () => rivalArrow(rng, worst + (top - worst) * s)),
  );
}
