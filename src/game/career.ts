import { EVENTS, eventInfo } from "./events";
import { NATIONS } from "./nations";
import { makeRng, shuffle } from "./rng";
import type { Skill } from "./three/control";
import type { Conditions } from "./three/ambience";
import type { Build } from "./three/human";
import type { Difficulty, EventId, EventResult } from "./types";

export type Ability = keyof Skill;
export const ABILITIES: { id: Ability; name: string; about: string; helps: EventId[] }[] = [
  { id: "speed", name: "Speed", about: "Top speed on the track and the runway", helps: ["sprint", "hurdles", "longjump", "highjump", "javelin"] },
  { id: "start", name: "Acceleration", about: "How quickly you reach it", helps: ["sprint", "hurdles", "highjump"] },
  { id: "spring", name: "Spring", about: "Height and distance off the ground", helps: ["longjump", "highjump"] },
  { id: "power", name: "Throwing", about: "Speed of the javelin from your hand", helps: ["javelin"] },
  { id: "aim", name: "Steadiness", about: "How still you hold the bow", helps: ["archery"] },
];

export interface Meet {
  id: string;
  name: string;
  week: number;
  /** How many events you may enter. */
  entries: number;
}
export const WEEKS = 12;
export const MEETS: Meet[] = [
  { id: "open", name: "Kuala Lumpur Open", week: 3, entries: 2 },
  { id: "invitational", name: "Straits Invitational", week: 6, entries: 3 },
  { id: "grandprix", name: "Asia Pacific Grand Prix", week: 9, entries: 3 },
  { id: "temasya", name: "Temasya Games", week: 12, entries: 6 },
];

/** Marks that earn a place at the Temasya Games. Women's figures differ where the equipment does. */
const STANDARD: Record<Build, Record<EventId, number>> = {
  men: { sprint: 11.2, hurdles: 14.9, longjump: 6.9, highjump: 2.01, javelin: 68, archery: 46 },
  women: { sprint: 11.2, hurdles: 14.1, longjump: 6.9, highjump: 1.71, javelin: 68, archery: 46 },
};
export const standard = (b: Build, e: EventId) => STANDARD[b][e];

export interface Honour { season: number; meet: string; event: EventId; place: number; mark: number | null }

export interface Career {
  name: string;
  code: string;
  build: Build;
  /** Which face, by position in the cast. */
  face: number;
  seed: number;
  season: number;
  /** From 1 to 12. Past 12, the season is over. */
  week: number;
  /** 0 to 100. Tired athletes train and compete below their best. */
  energy: number;
  /** 0 to 100 each. */
  skills: Record<Ability, number>;
  /** Events that have met the standard this season. */
  qualified: EventId[];
  /** Entries and results at the meet in progress. */
  meet: { entered: EventId[]; results: EventResult[] } | null;
  honours: Honour[];
}

export function newCareer(name: string, code: string, build: Build, face: number, seed: number): Career {
  return { name, code, build, face, seed, season: 1, week: 1, energy: 100, skills: { speed: 34, start: 34, spring: 34, power: 34, aim: 34 }, qualified: [], meet: null, honours: [] };
}

export const meetThisWeek = (c: Career) => MEETS.find((m) => m.week === c.week) ?? null;
export const nextMeet = (c: Career) => MEETS.find((m) => m.week >= c.week) ?? null;

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));
const TRAINING_COST = 24;
const REST = 45;

/** Points a week's work would add. The better you are, the slower it comes. */
export function gain(c: Career, a: Ability): number {
  const fresh = c.energy >= 60 ? 1 : c.energy >= 30 ? 0.7 : 0.35;
  return Math.max(1, Math.round(11 * (1 - c.skills[a] / 118) * fresh));
}

/** One week of training or rest. Ignored in a competition week. */
export function trainWeek(c: Career, focus: Ability | "rest"): Career {
  if (meetThisWeek(c) || c.week > WEEKS) return c;
  if (focus === "rest") return { ...c, week: c.week + 1, energy: clamp(c.energy + REST, 0, 100) };
  return {
    ...c, week: c.week + 1, energy: clamp(c.energy - TRAINING_COST, 0, 100),
    skills: { ...c.skills, [focus]: clamp(c.skills[focus] + gain(c, focus), 0, 100) },
  };
}

/** Abilities as the events use them, where 1 is a full international. */
export function skillOf(c: Career): Skill {
  const form = 0.97 + 0.03 * (c.energy / 100);
  const at = (a: Ability, low: number, high: number) => (low + ((high - low) * c.skills[a]) / 100) * form;
  return { speed: at("speed", 0.88, 1.04), start: at("start", 0.78, 1.12), spring: at("spring", 0.9, 1.04), power: at("power", 0.84, 1.05), aim: at("aim", 0.65, 1.35) };
}

export function difficultyOf(c: Career, m: Meet): Difficulty {
  const step = { open: 0, invitational: 0, grandprix: 1, temasya: 1 }[m.id]! + (c.season > 1 ? 1 : 0);
  return (["easy", "medium", "hard"] as const)[Math.min(2, step)];
}

/** Events open to you at a meet. The Temasya Games takes only those who have met the standard. */
export const openEvents = (c: Career, m: Meet): EventId[] => EVENTS.map((e) => e.id).filter((e) => m.id !== "temasya" || c.qualified.includes(e));

/** The seven you face, the same for a whole meet. */
export function fieldOf(c: Career, m: Meet): string[] {
  const rng = makeRng(c.seed + c.season * 101 + m.week * 13);
  return [c.code, ...shuffle(rng, NATIONS.map((n) => n.code).filter((x) => x !== c.code)).slice(0, 7)];
}

export function weatherOf(c: Career, m: Meet, event: EventId): Conditions {
  const rng = makeRng(c.seed + c.season * 7 + m.week * 31 + EVENTS.findIndex((e) => e.id === event) * 17);
  return { time: (["day", "day", "sunset", "night"] as const)[Math.floor(rng() * 4)], rain: rng() < 0.18 };
}

export function enter(c: Career, events: EventId[]): Career {
  const m = meetThisWeek(c);
  if (!m || c.meet) return c;
  const open = openEvents(c, m);
  const entered = events.filter((e) => open.includes(e)).slice(0, m.entries);
  return entered.length ? { ...c, meet: { entered, results: [] } } : c;
}

export function addResult(c: Career, r: EventResult): { career: Career; qualified: boolean } {
  const m = meetThisWeek(c);
  if (!m || !c.meet || !c.meet.entered.includes(r.event) || c.meet.results.some((x) => x.event === r.event)) return { career: c, qualified: false };
  const place = r.rows.findIndex((x) => x.code === c.code) + 1, mark = r.rows[place - 1]?.mark ?? null;
  const ok = mark !== null && (eventInfo(r.event).higherWins ? mark >= standard(c.build, r.event) : mark <= standard(c.build, r.event));
  const qualified = ok && !c.qualified.includes(r.event) && m.id !== "temasya";
  return {
    qualified,
    career: {
      ...c, energy: clamp(c.energy - 8, 0, 100),
      qualified: qualified ? [...c.qualified, r.event] : c.qualified,
      meet: { ...c.meet, results: [...c.meet.results, r] },
      honours: [...c.honours, { season: c.season, meet: m.id, event: r.event, place, mark }],
    },
  };
}

/** Leave the meet, finished or not, and move on a week. */
export function leaveMeet(c: Career): Career {
  return meetThisWeek(c) ? { ...c, meet: null, week: c.week + 1, energy: clamp(c.energy + 20, 0, 100) } : c;
}

export function nextSeason(c: Career): Career {
  return c.week > WEEKS ? { ...c, season: c.season + 1, week: 1, energy: 100, qualified: [], meet: null } : c;
}

export const medals = (c: Career, meet?: string) => [1, 2, 3].map((p) => c.honours.filter((h) => h.place === p && h.mark !== null && (!meet || h.meet === meet)).length);

/** Letters, spaces, hyphens and apostrophes from any language, 2 to 16 long. */
export function cleanName(raw: string): string | null {
  const s = raw.normalize("NFC").replace(/\s+/g, " ").trim();
  return /^[\p{L}\p{M}][\p{L}\p{M} '.-]{1,15}$/u.test(s) ? s : null;
}

/** Guards against a save that was edited or cut short. */
export function isCareer(x: unknown): x is Career {
  const c = x as Career;
  return !!c && typeof c.name === "string" && NATIONS.some((n) => n.code === c.code) && (c.build === "men" || c.build === "women")
    && [c.face, c.seed, c.season, c.week, c.energy].every(Number.isFinite) && ABILITIES.every((a) => Number.isFinite(c.skills?.[a.id]))
    && Array.isArray(c.qualified) && Array.isArray(c.honours) && (c.meet === null || (Array.isArray(c.meet?.entered) && Array.isArray(c.meet?.results)));
}
