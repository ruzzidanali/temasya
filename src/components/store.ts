import { isCareer, type Career } from "@/game/career";
import { NATIONS } from "@/game/nations";
import { makeRng, shuffle } from "@/game/rng";
import { isBetter } from "@/game/scoring";
import type { Build } from "@/game/three/human";
import type { Difficulty, EventId, EventResult } from "@/game/types";

/** One run through the four events. */
export interface Games {
  player: string;
  difficulty: Difficulty;
  seed: number;
  /** Missing in saves made before v1.2. */
  build?: Build;
  /** Eight nation codes, player first. */
  field: string[];
  results: EventResult[];
}

export type Bests = Partial<Record<EventId, number>>;

export function newGames(player: string, difficulty: Difficulty, build: Build): Games {
  const seed = Math.floor(Math.random() * 1e9);
  const others = shuffle(makeRng(seed), NATIONS.map((n) => n.code).filter((c) => c !== player));
  return { player, difficulty, seed, build, field: [player, ...others.slice(0, 7)], results: [] };
}

// Storage can be blocked in private windows. The game still works without it.
function read<T>(key: string): T | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? (JSON.parse(raw) as T) : null;
  } catch {
    return null;
  }
}
function write(key: string, value: unknown) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(value));
  } catch { /* not saved */ }
}

export const loadGames = () => {
  const g = read<Games>("temasya.games");
  return g && Array.isArray(g.field) && g.field.length === 8 && Array.isArray(g.results) ? g : null;
};
export const saveGames = (g: Games | null) => write("temasya.games", g);
export const loadBests = () => read<Bests>("temasya.bests") ?? {};

/** Saves the mark if it beats the old one. Returns the new bests and whether it was a record. */
export function recordBest(bests: Bests, event: EventId, mark: number | null): [Bests, boolean] {
  const old = bests[event];
  if (mark === null || (old !== undefined && !isBetter(event, mark, old))) return [bests, false];
  const next = { ...bests, [event]: mark };
  write("temasya.bests", next);
  return [next, old !== undefined];
}

export const loadCareer = (): Career | null => { const c = read<Career>("temasya.career"); return isCareer(c) ? c : null; };
export const saveCareer = (c: Career | null) => write("temasya.career", c);

/** The name used online, and a random label for this browser so your marks are recognised as yours. */
export interface Profile { name: string; device: string; country: string }
export function loadProfile(): Profile {
  const p = read<Profile>("temasya.profile");
  if (p && typeof p.name === "string" && typeof p.device === "string") return { name: p.name, device: p.device, country: NATIONS.some((n) => n.code === p.country) ? p.country : "MAS" };
  const made = { name: "", device: crypto.randomUUID(), country: "MAS" };
  write("temasya.profile", made);
  return made;
}
export const saveProfile = (p: Profile) => write("temasya.profile", p);
