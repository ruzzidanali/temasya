export type EventId = "sprint" | "hurdles" | "longjump" | "highjump" | "javelin" | "archery";
export type Difficulty = "easy" | "medium" | "hard";
export type Action = "left" | "right" | "up" | "down" | "action";

export interface Nation {
  code: string;
  name: string;
  /** Singlet, shorts, and the trim used on bibs and shoes. */
  kit: [string, string, string];
}

/** One athlete's outcome. `mark` is null for no valid mark (fouls, disqualified). */
export interface ResultRow {
  code: string;
  mark: number | null;
  /** High jump: failed attempts, which split ties. */
  misses?: number;
}

export interface EventResult {
  event: EventId;
  rows: ResultRow[];
}

export interface Medals {
  gold: number;
  silver: number;
  bronze: number;
}

export interface Hud {
  event: EventId;
  phase: "ready" | "set" | "live" | "flight" | "scored" | "done";
  /** Big centred call, such as "Set" or "Foul". */
  call: string;
  /** One line of help or explanation under the call. */
  note: string;
  clock: number | null;
  /** Live position in the race, from 1. */
  place: number | null;
  /** 0 to 1, relative to a world-class top speed. */
  speed: number | null;
  /** Current launch angle in degrees while holding. */
  angle: number | null;
  /** Good launch window in degrees. */
  sweet: [number, number] | null;
  /** Metres to the board or line. */
  toLine: number | null;
  /** Metres per second. Archery: positive blows right. Javelin: positive is a tailwind. */
  wind: number | null;
  /** Labels for attempts or arrows already taken. */
  tries: string[];
  triesTotal: number;
  standings: ResultRow[] | null;
  /** Broadcast caption: whose picture this is, and a line about them. */
  card: { code: string; line: string } | null;
  /** Shown over a replay. Empty when the action is live. */
  replay: string;
}
