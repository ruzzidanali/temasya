import type { Connect, Member } from "./room";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL, key = process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

/** Between tabs of one browser. Used while developing, so rooms can be tried without an account. */
const tabs: Connect = (code, me, on) => {
  const line = new BroadcastChannel(`temasya-${code}`), here = new Map<string, Member>([[me.id, me]]);
  const tell = () => on.members([...here.values()]);
  line.onmessage = ({ data }) => {
    if (data.hello) { const known = here.has(data.hello.id); here.set(data.hello.id, data.hello); if (!known) line.postMessage({ hello: me }); tell(); } else if (data.bye) { here.delete(data.bye); tell(); } else on.message(data);
  };
  line.postMessage({ hello: me });
  setTimeout(() => { on.state(true); tell(); }, 0);
  return { send: (m) => line.postMessage(m), close: () => { line.postMessage({ bye: me.id }); line.close(); } };
};

/** Loads the connection only when someone opens a room. Null when online play is not set up. */
export async function loadConnect(): Promise<Connect | null> {
  if (!url || !key) return process.env.NODE_ENV === "development" ? tabs : null;
  const { RealtimeClient } = await import("@supabase/realtime-js");
  return (code, me, on) => {
    const client = new RealtimeClient(`${url.replace(/\/$/, "").replace(/^http/, "ws")}/realtime/v1`, { params: { apikey: key, eventsPerSecond: 20 } });
    const line = client.channel(`temasya:${code}`, { config: { broadcast: { self: false }, presence: { key: me.id } } });
    line.on("broadcast", { event: "m" }, ({ payload }) => on.message(payload));
    line.on("presence", { event: "sync" }, () => on.members(Object.values(line.presenceState()).flat()));
    line.subscribe((status) => {
      on.state(status === "SUBSCRIBED");
      if (status === "SUBSCRIBED") void line.track(me);
    });
    return { send: (m) => void line.send({ type: "broadcast", event: "m", payload: m }), close: () => { void line.unsubscribe(); client.disconnect(); } };
  };
}
