import type { Action, Difficulty, EventResult, Hud, ResultRow } from "../types";
import type { Rng } from "../rng";
import type { Build } from "./human";
import type { Stage } from "./stage";

export interface Setup {
  stage: Stage;
  /** Nation codes, player first. */
  field: string[];
  difficulty: Difficulty;
  rng: Rng;
  build: Build;
  /** Gives each nation's athlete the same face, hair and skin for a whole Games. */
  looks(code: string): Rng;
  hud(patch: Partial<Hud>, now?: boolean): void;
  done(result: EventResult): void;
}

export interface EventControl {
  update(dt: number): void;
  input(action: Action, down: boolean): void;
  /** Screen pixels. Only archery uses the pointer. */
  pointer?(kind: "down" | "move" | "up", x: number, y: number): void;
  dispose(): void;
}

export const withPlayerFirst = (codes: string[], marks: (number | null)[]): ResultRow[] =>
  codes.map((code, i) => ({ code, mark: marks[i] }));

export const floor2 = (n: number) => Math.floor(n * 100 + 1e-6) / 100;
