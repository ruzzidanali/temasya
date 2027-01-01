import type { Build } from "@/game/three/human";
import type { EventId } from "@/game/types";
import type { BoardRow, MarkEntry } from "./marks";

/** Online features appear only when the site has been given its Supabase details. */
export const ONLINE = !!process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.NODE_ENV === "development";

export async function fetchBoard(event: EventId, build: Build, device: string, signal: AbortSignal): Promise<BoardRow[]> {
  const res = await fetch(`/api/marks?${new URLSearchParams({ event, build, device })}`, { signal });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()).rows;
}

export async function postMark(e: MarkEntry): Promise<number> {
  const res = await fetch("/api/marks", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(e) });
  if (!res.ok) throw new Error(String(res.status));
  return (await res.json()).place;
}
