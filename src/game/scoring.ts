import { eventInfo } from "./events";
import type { EventId, EventResult, Medals, ResultRow } from "./types";

export const timed = (e: EventId) => e === "sprint" || e === "hurdles";

/** Best first. No mark goes last. Ties keep input order, so list the player first. */
export function rank(event: EventId, rows: ResultRow[]): ResultRow[] {
  const dir = eventInfo(event).higherWins ? -1 : 1;
  return [...rows].sort((a, b) => {
    if (a.mark === null || b.mark === null) return Number(a.mark === null) - Number(b.mark === null);
    return (a.mark - b.mark) * dir || (a.misses ?? 0) - (b.misses ?? 0);
  });
}

export function best(event: EventId, marks: (number | null)[]): number | null {
  const valid = marks.filter((m): m is number => m !== null);
  if (!valid.length) return null;
  return eventInfo(event).higherWins ? Math.max(...valid) : Math.min(...valid);
}

export function formatMark(event: EventId, mark: number | null): string {
  if (mark === null) return timed(event) ? "DQ" : "No mark";
  if (event === "archery") return String(mark);
  return mark.toFixed(2) + (timed(event) ? " s" : " m");
}

export const isBetter = (event: EventId, a: number, b: number) =>
  eventInfo(event).higherWins ? a > b : a < b;

export interface MedalRow extends Medals {
  code: string;
}

/** Ranked by gold, then silver, then bronze. `codes` sets the order for ties. */
export function medalTable(codes: string[], results: EventResult[]): MedalRow[] {
  const table = codes.map((code) => ({ code, gold: 0, silver: 0, bronze: 0 }));
  const kinds = ["gold", "silver", "bronze"] as const;
  for (const r of results) {
    r.rows.slice(0, 3).forEach((row, i) => {
      if (row.mark === null) return;
      const entry = table.find((t) => t.code === row.code);
      if (entry) entry[kinds[i]]++;
    });
  }
  return table.sort((a, b) => b.gold - a.gold || b.silver - a.silver || b.bronze - a.bronze);
}
