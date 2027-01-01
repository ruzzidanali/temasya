import { cleanName } from "@/game/career";
import { EVENTS } from "@/game/events";
import { NATIONS } from "@/game/nations";
import type { Build } from "@/game/three/human";
import type { EventId } from "@/game/types";

/** Shared by the browser and the server, so both agree on what a mark looks like. */
export interface MarkEntry { event: EventId; build: Build; name: string; country: string; mark: number; device: string }
export interface BoardRow { place: number; name: string; country: string; mark: number; mine: boolean }

/** What the game can really produce. Anything outside was not played. */
const LIMITS: Record<EventId, [number, number]> = {
  sprint: [9.2, 32], hurdles: [10.9, 32], longjump: [0.5, 9.3], highjump: [1.4, 2.4], javelin: [5, 105], archery: [1, 60],
};
const RUDE = /(f+u+c+k|s+h+i+t|c+u+n+t|n+i+g+g|b+i+t+c+h|puki|pantat|kontol|lancau|babi)/i;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

export const isEvent = (x: unknown): x is EventId => EVENTS.some((e) => e.id === x);
export const isBuild = (x: unknown): x is Build => x === "men" || x === "women";
export const isDevice = (x: unknown): x is string => typeof x === "string" && UUID.test(x);

/** Returns a clean entry, or null if any part of it is wrong. */
export function readEntry(x: unknown): MarkEntry | null {
  if (typeof x !== "object" || x === null) return null;
  const e = x as Record<string, unknown>;
  if (!isEvent(e.event) || !isBuild(e.build) || !isDevice(e.device) || typeof e.name !== "string" || typeof e.mark !== "number" || !Number.isFinite(e.mark)) return null;
  const name = cleanName(e.name), [lo, hi] = LIMITS[e.event];
  if (!name || RUDE.test(name.replace(/[^\p{L}]/gu, "")) || !NATIONS.some((n) => n.code === e.country)) return null;
  if (e.mark < lo || e.mark > hi || Math.abs(e.mark * 100 - Math.round(e.mark * 100)) > 1e-6) return null;
  if (e.event === "archery" && !Number.isInteger(e.mark)) return null;
  return { event: e.event, build: e.build, name, country: e.country as string, mark: Math.round(e.mark * 100) / 100, device: e.device };
}
