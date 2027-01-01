import { createHash } from "node:crypto";
import { isBuild, isDevice, isEvent, readEntry, type BoardRow } from "@/online/marks";

/** The world leaderboard. Only this route talks to the database, with a key the browser never sees. */
export const dynamic = "force-dynamic";

const settings = () => {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.SUPABASE_SECRET_KEY;
  return url && key ? { url: url.replace(/\/$/, ""), key } : null;
};
const say = (status: number, body: unknown) => Response.json(body, { status, headers: { "Cache-Control": "no-store" } });

async function call(s: { url: string; key: string }, fn: string, args: object) {
  const res = await fetch(`${s.url}/rest/v1/rpc/${fn}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json", "Content-Profile": "temasya", apikey: s.key,
      // Older projects use a signed service key, which also has to be sent this way
      ...(s.key.startsWith("eyJ") ? { Authorization: `Bearer ${s.key}` } : {}),
    },
    body: JSON.stringify(args), cache: "no-store", signal: AbortSignal.timeout(8000),
  });
  if (!res.ok) {
    console.error("Leaderboard database error", res.status, (await res.text()).slice(0, 300));
    throw new Error("database");
  }
  return res.json();
}

export async function GET(req: Request) {
  const s = settings();
  if (!s) return say(503, { error: "off" });
  const q = new URL(req.url).searchParams, event = q.get("event"), build = q.get("build"), device = q.get("device");
  if (!isEvent(event) || !isBuild(build)) return say(400, { error: "bad request" });
  try {
    const rows = (await call(s, "top_marks", { p_event: event, p_build: build, p_device: isDevice(device) ? device : null })) as BoardRow[];
    return say(200, { rows: rows.map((r) => ({ place: Number(r.place), name: r.name, country: r.country, mark: Number(r.mark), mine: r.mine === true })) });
  } catch { return say(502, { error: "unavailable" }); }
}

export async function POST(req: Request) {
  const s = settings();
  if (!s) return say(503, { error: "off" });
  const origin = req.headers.get("origin");
  if (origin && origin.replace(/^https?:\/\//, "") !== req.headers.get("host")) return say(403, { error: "forbidden" });
  const text = await req.text();
  if (text.length > 1000) return say(413, { error: "too large" });
  let body: unknown;
  try { body = JSON.parse(text); } catch { return say(400, { error: "bad request" }); }
  const e = readEntry(body);
  if (!e) return say(400, { error: "bad request" });
  // Kept only as a scrambled code, to limit how often one connection can post
  const ip = (req.headers.get("x-forwarded-for") ?? "").split(",")[0].trim();
  const from = createHash("sha256").update(`${s.key}:${ip}`).digest("hex").slice(0, 32);
  try {
    const place = await call(s, "submit_mark", { p_event: e.event, p_build: e.build, p_name: e.name, p_country: e.country, p_mark: e.mark, p_device: e.device, p_from: from });
    return place === null ? say(429, { error: "slow down" }) : say(200, { place: Number(place) });
  } catch { return say(502, { error: "unavailable" }); }
}
