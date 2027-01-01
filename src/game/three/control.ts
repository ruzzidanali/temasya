import type { Action, Difficulty, EventResult, Hud, ResultRow } from "../types";
import type { Rng } from "../rng";
import type { Build } from "./human";
import type { Racer } from "../running";
import type { Reel, Replay } from "./reel";
import type { Stage } from "./stage";

export interface Skill { speed: number; start: number; spring: number; power: number; aim: number }
export const FULL_SKILL: Skill = { speed: 1, start: 1, spring: 1, power: 1, aim: 1 };

/** A race against friends. Racers are in the same order as the field, without the player. */
export interface RaceNet {
  racers: Racer[];
  report(clock: number, x: number, v: number, mark: number | null | undefined): void;
}

export interface Setup {
  stage: Stage;
  /** Nation codes, player first. */
  field: string[];
  difficulty: Difficulty;
  rng: Rng;
  build: Build;
  /** Gives each nation's athlete the same face, hair and skin for a whole Games. */
  looks(code: string): Rng;
  /** The player's abilities, where 1 is a full international. Career athletes start lower. */
  skill: Skill;
  /** True the first time an event is shown, for the introductions. */
  intro: boolean;
  reel: Reel;
  /** Shows a recorded moment, then carries on. */
  replay(r: Replay): void;
  /** Set when racing friends. */
  net?: RaceNet;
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
