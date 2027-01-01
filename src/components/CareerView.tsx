"use client";

import { useState } from "react";
import { ABILITIES, MEETS, WEEKS, cleanName, gain, medals, meetThisWeek, nextMeet, openEvents, standard, type Ability, type Career } from "@/game/career";
import { eventInfo } from "@/game/events";
import { nation } from "@/game/nations";
import { formatMark, timed } from "@/game/scoring";
import type { Build } from "@/game/three/human";
import type { EventId } from "@/game/types";
import { Button, Choice, CountryList, Flag, Medal, NameField, Panel } from "./ui";

const place = (n: number) => ["1st", "2nd", "3rd"][n - 1] ?? `${n}th`;

export function CareerNew({ preview, onDone, onBack }: {
  preview: (code: string, build: Build, face: number) => void;
  onDone: (name: string, code: string, build: Build, face: number) => void; onBack: () => void;
}) {
  const [name, setName] = useState(""), [code, setCode] = useState("MAS"), [build, setBuild] = useState<Build>("men"), [face, setFace] = useState(4);
  const [shown, setShown] = useState(false);
  const good = cleanName(name);
  const show = (c: string, b: Build, f: number) => { setShown(true); setCode(c); setBuild(b); setFace(f); preview(c, b, f); };
  return (
    <Panel title="Create your athlete"
      footer={<><Button disabled={!good} onClick={() => good && onDone(good, code, build, face)}>Start career</Button><Button kind="quiet" onClick={onBack}>Back</Button></>}>
      <div className="flex flex-col gap-4 px-4 pb-5">
        <NameField value={name} onChange={setName} hint={name && !good ? "Use 2 to 16 letters. Spaces and hyphens are fine." : undefined} />
        <Choice label="Events" value={build} options={[["men", "Men's events"], ["women", "Women's events"]]} onPick={(b) => show(code, b, face)} />
        <Button kind="quiet" onClick={() => show(code, build, shown ? face + 1 : face)}>{shown ? "Try another face" : "Choose a face"}</Button>
      </div>
      <h3 className="px-4 pb-2 font-display text-lg font-extrabold">Country</h3>
      <CountryList value={code} onPick={(c) => show(c, build, face)} />
    </Panel>
  );
}

export function CareerHome({ career: c, onTrain, onEnter, onLeave, onPlay, onSeason, onRetire, onHome }: {
  career: Career; onTrain: (a: Ability | "rest") => void; onEnter: (events: EventId[]) => void; onLeave: () => void;
  onPlay: (e: EventId) => void; onSeason: () => void; onRetire: () => void; onHome: () => void;
}) {
  const meet = meetThisWeek(c), next = nextMeet(c), over = c.week > WEEKS;
  const [picked, setPicked] = useState<EventId[]>([]);
  const [leaving, setLeaving] = useState(false);
  const open = meet ? openEvents(c, meet) : [];
  const toggle = (e: EventId) => setPicked((p) => (p.includes(e) ? p.filter((x) => x !== e) : p.length < meet!.entries ? [...p, e] : p));
  const done = c.meet ? c.meet.results.length === c.meet.entered.length : false;

  const footer = over ? <Button onClick={onSeason}>Start season {c.season + 1}</Button>
    : !meet ? <p className="text-sm">{next!.week - c.week === 1 ? "1 week" : `${next!.week - c.week} weeks`} until the {next!.name}.</p>
    : c.meet ? <Button kind={done ? "main" : "quiet"} onClick={onLeave}>{done ? "Finish the meet" : "Withdraw from the rest"}</Button>
    : open.length ? <><Button disabled={!picked.length} onClick={() => onEnter(picked)}>Enter {picked.length || ""} {picked.length === 1 ? "event" : "events"}</Button><Button kind="quiet" onClick={onLeave}>Skip</Button></>
    : <Button onClick={onLeave}>Continue</Button>;

  return (
    <Panel title={c.name} footer={footer} onHome={onHome}>
      <div className="flex items-center gap-3 px-4"><Flag code={c.code} /><span className="font-semibold">{nation(c.code).name}</span><span className="ml-auto font-display font-extrabold">Season {c.season}</span></div>
      <ol className="mt-3 grid grid-cols-12 gap-0.5 px-4" aria-label="Season calendar">
        {Array.from({ length: WEEKS }, (_, i) => {
          const m = MEETS.find((x) => x.week === i + 1), now = c.week === i + 1;
          return (
            <li key={i} aria-current={now ? "step" : undefined} title={m?.name}
              className={`grid h-9 place-items-center font-display text-sm font-extrabold tabular-nums ${now ? "bg-indigo text-white" : m ? "bg-turmeric" : "bg-mist"} ${i + 1 < c.week ? "opacity-40" : ""}`}>{i + 1}</li>
          );
        })}
      </ol>
      <Meter label="Energy" value={c.energy} low={c.energy < 30} />

      {over && <Season c={c} />}

      {meet && (
        <section className="mt-5">
          <h3 className="px-4 font-display text-2xl font-black">{meet.name}</h3>
          <p className="px-4 pb-3">{c.meet ? "Compete in any order." : open.length ? `Choose up to ${Math.min(meet.entries, open.length)}.` : "You haven't met the standard in any event this season, so there is nothing to enter."}</p>
          <div className="bg-hibiscus text-white">
            {(c.meet ? c.meet.entered : open).map((e) => {
              const r = c.meet?.results.find((x) => x.event === e), at = r ? r.rows.findIndex((x) => x.code === c.code) + 1 : 0, on = picked.includes(e);
              return (
                <button key={e} type="button" disabled={!!r} aria-pressed={c.meet ? undefined : on} onClick={() => (c.meet ? onPlay(e) : toggle(e))}
                  className={`flex w-full items-center justify-between gap-3 border-b-2 border-white/90 px-4 py-3 text-left last:border-0 enabled:hover:bg-hibiscus-deep ${on ? "bg-hibiscus-deep" : ""}`}>
                  <span><span className="block font-display text-xl font-extrabold">{eventInfo(e).name}</span>
                    {meet.id !== "temasya" && <span className="text-sm">{c.qualified.includes(e) ? "Qualified" : `Standard ${formatMark(e, standard(c.build, e))}${timed(e) ? " or faster" : ""}`}</span>}</span>
                  <span className={`shrink-0 px-3 py-1.5 font-display font-extrabold ${r || (!c.meet && !on) ? "bg-white/20" : "bg-turmeric text-indigo"}`}>{r ? place(at) : c.meet ? "Play" : on ? "Entered" : "Enter"}</span>
                </button>
              );
            })}
          </div>
        </section>
      )}

      {!over && !c.meet && (
        <section className="mt-5">
          <h3 className="px-4 font-display text-lg font-extrabold">{meet ? "Abilities" : "This week's training"}</h3>
          {ABILITIES.map((a) => (
            <button key={a.id} type="button" disabled={!!meet} onClick={() => onTrain(a.id)} className="block w-full border-b border-indigo/12 px-4 py-2.5 text-left enabled:hover:bg-mist">
              <span className="flex items-baseline justify-between"><span className="font-display font-extrabold">{a.name}</span><span className="font-display font-extrabold tabular-nums">{c.skills[a.id]}{!meet && <span className="ml-2 text-leaf">+{gain(c, a.id)}</span>}</span></span>
              <span className="mt-1 block h-1.5 bg-mist"><span className="block h-full bg-hibiscus" style={{ width: `${c.skills[a.id]}%` }} /></span>
              <span className="mt-1 block text-sm">{a.about}</span>
            </button>
          ))}
          {!meet && <div className="p-4"><Button kind="quiet" onClick={() => onTrain("rest")}>Rest this week</Button></div>}
        </section>
      )}

      {c.qualified.length > 0 && !over && <p className="px-4 py-3"><span className="font-display font-extrabold">Qualified for the Temasya Games:</span> {c.qualified.map((e) => eventInfo(e).name).join(", ")}</p>}
      <div className="border-t border-indigo/12 p-4">
        {leaving
          ? <div><p className="mb-3">This deletes {c.name} and every result for good.</p><div className="flex gap-3"><Button onClick={onRetire}>Delete athlete</Button><Button kind="quiet" onClick={() => setLeaving(false)}>Keep</Button></div></div>
          : <button type="button" onClick={() => setLeaving(true)} className="min-h-11 font-semibold underline underline-offset-4">Retire this athlete</button>}
      </div>
    </Panel>
  );
}

function Meter({ label, value, low }: { label: string; value: number; low: boolean }) {
  return (
    <div className="mt-4 px-4">
      <div className="flex justify-between font-display font-extrabold"><span>{label}</span><span className="tabular-nums">{value}{low ? ", rest soon" : ""}</span></div>
      <div className="mt-1 h-3 bg-mist"><div className={`h-full ${low ? "bg-hibiscus" : "bg-leaf"}`} style={{ width: `${value}%` }} /></div>
    </div>
  );
}

function Season({ c }: { c: Career }) {
  const mine = c.honours.filter((h) => h.season === c.season);
  return (
    <section className="mt-5">
      <h3 className="px-4 font-display text-2xl font-black">Season {c.season} is over</h3>
      <p className="px-4 pb-2">Career medals: {["gold", "silver", "bronze"].map((m, i) => `${medals(c)[i]} ${m}`).join(", ")}.</p>
      {mine.length === 0 && <p className="px-4">You didn&apos;t compete this season.</p>}
      <ul>
        {mine.map((h, i) => (
          <li key={i} className="flex items-center gap-3 border-b border-indigo/12 px-4 py-2">
            <Medal place={h.mark === null ? 7 : h.place - 1} />
            <span className="flex-1"><span className="font-semibold">{eventInfo(h.event).name}</span><span className="block text-sm">{MEETS.find((m) => m.id === h.meet)?.name}</span></span>
            <span className="font-display font-extrabold tabular-nums">{formatMark(h.event, h.mark)}</span>
          </li>
        ))}
      </ul>
    </section>
  );
}
