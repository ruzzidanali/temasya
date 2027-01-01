"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import { cleanName } from "@/game/career";
import { EVENTS, eventInfo } from "@/game/events";
import { nation } from "@/game/nations";
import { formatMark } from "@/game/scoring";
import type { Build } from "@/game/three/human";
import type { EventId } from "@/game/types";
import { fetchBoard, postMark } from "@/online/client";
import { loadConnect } from "@/online/connect";
import { readEntry, type BoardRow } from "@/online/marks";
import { cleanCode, MAX_RUNNERS, newCode, Room, type RaceEvent, type StartCall } from "@/online/room";
import { loadProfile, saveProfile } from "./store";
import { Button, Choice, CountryList, Flag, NameField, Panel } from "./ui";

/** Offered after a result. Nothing is sent until the player presses the button. */
export function PostMark({ event, build, country, mark, suggested }: { event: EventId; build: Build; country: string; mark: number | null; suggested?: string }) {
  const [name, setName] = useState(() => loadProfile().name || suggested || "");
  const [state, setState] = useState<"idle" | "sending" | number | string>("idle");
  if (mark === null) return null;
  const send = async () => {
    const p = loadProfile(), e = readEntry({ event, build, country, mark, name, device: p.device });
    if (!e) { setState("That name can't be used. Try 2 to 16 letters."); return; }
    setState("sending");
    try {
      const place = await postMark(e);
      saveProfile({ ...p, name: e.name, country });
      setState(place);
    } catch (x) {
      setState((x as Error).message === "429" ? "You've posted a lot of marks. Try again in an hour." : "The leaderboard can't be reached. Your mark is still saved here.");
    }
  };
  return (
    <div className="border-t border-indigo/12 p-4">
      {typeof state === "number" ? <p className="font-display text-lg font-extrabold">You&apos;re {ordinal(state)} in the world.</p> : (
        <>
          <NameField label="Post to the leaderboard" value={name} onChange={setName} hint="Your name, country and mark will be public." />
          <div className="mt-3"><Button kind="quiet" disabled={state === "sending" || !cleanName(name)} onClick={send}>{state === "sending" ? "Posting" : "Post mark"}</Button></div>
          {state !== "idle" && state !== "sending" && <p role="alert" className="mt-2 font-semibold text-hibiscus-deep">{state}</p>}
        </>
      )}
    </div>
  );
}

function ordinal(n: number) {
  const t = n % 100;
  return n + (t > 10 && t < 14 ? "th" : ["th", "st", "nd", "rd"][n % 10] ?? "th");
}

export function Leaderboard({ onBack }: { onBack: () => void }) {
  const [event, setEvent] = useState<EventId>("sprint"), [build, setBuild] = useState<Build>("men");
  const [rows, setRows] = useState<BoardRow[] | null>(null), [failed, setFailed] = useState(false), [again, retry] = useReducer((n: number) => n + 1, 0);
  useEffect(() => {
    const stop = new AbortController();
    setRows(null);
    setFailed(false);
    fetchBoard(event, build, loadProfile().device, stop.signal).then(setRows, () => { if (!stop.signal.aborted) setFailed(true); });
    return () => stop.abort();
  }, [event, build, again]);
  return (
    <Panel title="Leaderboard" footer={<Button kind="quiet" onClick={onBack}>Back</Button>}>
      <div className="flex flex-col gap-2 px-4 pb-4">
        <Choice label="Events" value={build} options={[["men", "Men's events"], ["women", "Women's events"]]} onPick={setBuild} />
        <Choice label="Event" columns={3} value={event} options={EVENTS.map((e) => [e.id, e.name])} onPick={setEvent} />
      </div>
      {failed ? <div className="px-4"><p className="mb-3">The leaderboard can&apos;t be reached right now.</p><Button kind="quiet" onClick={retry}>Try again</Button></div>
        : !rows ? <p className="px-4">Loading marks</p>
        : !rows.length ? <p className="px-4">No marks yet. Win the event, then post yours.</p>
        : (
          <ol>
            {rows.map((r, i) => (
              <li key={i} className={`flex items-center gap-3 border-b border-indigo/12 px-4 py-2 ${r.mine ? "bg-hibiscus text-white" : ""}`}>
                <span className="w-8 font-display font-extrabold tabular-nums">{r.place}</span>
                <Flag code={r.country} />
                <span className="flex-1 truncate font-semibold">{r.name}</span>
                <span className="font-display font-extrabold tabular-nums">{formatMark(event, r.mark)}</span>
              </li>
            ))}
          </ol>
        )}
    </Panel>
  );
}

/** The room outlives this screen, so friends stay together between races. */
export function Friends({ room, onStart, onBack }: { room: React.RefObject<Room | null>; onStart: (r: Room, c: StartCall) => void; onBack: () => void }) {
  const [, refresh] = useReducer((n: number) => n + 1, 0);
  const [profile, setProfile] = useState({ name: "", device: "", country: "MAS" });
  const [code, setCode] = useState(""), [note, setNote] = useState("");
  const [event, setEvent] = useState<RaceEvent>("sprint"), [build, setBuild] = useState<Build>("men"), [night, setNight] = useState<"day" | "night">("day");
  const [copied, setCopied] = useState(false);
  const start = useRef(onStart);
  useEffect(() => { start.current = onStart; }, [onStart]);

  useEffect(() => {
    setProfile(loadProfile());
    setCode(cleanCode(new URLSearchParams(window.location.search).get("room") ?? ""));
    if (room.current) { room.current.onChange = refresh; refresh(); }
    const r = room;
    return () => { if (r.current) r.current.onChange = () => {}; };
  }, [room]);

  const name = cleanName(profile.name);
  const open = async (to: string) => {
    if (!name) return;
    setNote("Connecting");
    try {
      const connect = await loadConnect();
      if (!connect) { setNote("Racing friends isn't set up on this site yet."); return; }
      saveProfile({ ...profile, name });
      const r = new Room(to, { id: crypto.randomUUID(), name, country: profile.country, joined: Date.now() }, connect);
      r.onChange = refresh;
      r.onStart = (c) => start.current(r, c);
      room.current = r;
      setNote("");
      refresh();
    } catch { setNote("Couldn't connect. Check your internet and try again."); }
  };

  const r = room.current;
  if (r) {
    const link = `${window.location.origin}/?room=${r.code}`;
    return (
      <Panel title={`Room ${r.code}`}
        footer={<>{r.host ? <Button disabled={!r.connected} onClick={() => r.start(event, build, night === "night")}>Start race</Button> : <p className="flex-1 self-center text-sm">{r.members[0]?.name} will start the race.</p>}<Button kind="quiet" onClick={onBack}>Leave</Button></>}>
        <div className="px-4 pb-4">
          <p className="mb-3">Send friends this code, or the link. Empty lanes are filled by computer rivals.</p>
          <Button kind="quiet" onClick={async () => { try { if (navigator.share && window.matchMedia("(pointer: coarse)").matches) await navigator.share({ title: "Race me on Temasya", url: link }); else { await navigator.clipboard.writeText(link); setCopied(true); } } catch { /* closed the share sheet */ } }}>{copied ? "Link copied" : "Share link"}</Button>
          {!r.connected && <p role="status" className="mt-3 font-semibold text-hibiscus-deep">Connecting. If this stays, check your internet.</p>}
        </div>
        <ol>
          {r.members.map((m, i) => (
            <li key={m.id} className={`flex items-center gap-3 border-b border-indigo/12 px-4 py-2.5 ${m.id === r.me.id ? "bg-hibiscus text-white" : ""}`}>
              <Flag code={m.country} /><span className="flex-1 truncate font-semibold">{m.name}</span><span className="text-sm">{i >= MAX_RUNNERS ? "Watching" : i === 0 ? "Host" : nation(m.country).name}</span>
            </li>
          ))}
        </ol>
        {r.host && (
          <div className="flex flex-col gap-2 p-4">
            <h3 className="font-display text-lg font-extrabold">Race</h3>
            <Choice label="Race" value={event} options={[["sprint", eventInfo("sprint").name], ["hurdles", eventInfo("hurdles").name]]} onPick={setEvent} />
            <Choice label="Events" value={build} options={[["men", "Men's"], ["women", "Women's"]]} onPick={setBuild} />
            <Choice label="Time of day" value={night} options={[["day", "Day"], ["night", "Night"]]} onPick={setNight} />
          </div>
        )}
      </Panel>
    );
  }
  return (
    <Panel title="Race friends" footer={<Button kind="quiet" onClick={onBack}>Back</Button>}>
      <div className="flex flex-col gap-4 px-4 pb-5">
        <NameField value={profile.name} onChange={(v) => setProfile({ ...profile, name: v })} hint={profile.name && !name ? "Use 2 to 16 letters. Spaces and hyphens are fine." : "Friends in your room will see this."} />
        <Button disabled={!name} onClick={() => open(newCode())}>Create a room</Button>
        <div>
          <label className="block"><span className="font-display text-lg font-extrabold">Room code</span>
            <input value={code} onChange={(e) => setCode(cleanCode(e.target.value))} autoCapitalize="characters" autoComplete="off" spellCheck={false}
              className="mt-1.5 h-12 w-full select-text border-2 border-indigo bg-white px-3 font-display text-xl font-black" /></label>
          <div className="mt-3"><Button kind="quiet" disabled={!name || code.length !== 5} onClick={() => open(code)}>Join room</Button></div>
        </div>
        {note && <p role="status" className="font-semibold">{note}</p>}
      </div>
      <h3 className="px-4 pb-2 font-display text-lg font-extrabold">Run for</h3>
      <CountryList value={profile.country} onPick={(country) => setProfile({ ...profile, country })} />
    </Panel>
  );
}
