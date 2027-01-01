import { rivalArrow } from "./physics";
import { between, type Rng } from "./rng";
import type { Difficulty } from "./types";

/** Worst to best mark a rival can produce, by difficulty. */
const RANGE = {
  sprint: { easy: [12.4, 11.0], medium: [11.5, 10.35], hard: [10.7, 9.85] },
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
