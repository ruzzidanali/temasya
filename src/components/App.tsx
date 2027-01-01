"use client";

import gsap from "gsap";
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from "react";
import { sound } from "@/game/audio";
import { EVENTS, eventInfo } from "@/game/events";
import { nation } from "@/game/nations";
import { formatMark, medalTable } from "@/game/scoring";
import type { Conditions, TimeOfDay } from "@/game/three/ambience";
import type { Build } from "@/game/three/human";
import type { Game } from "@/game/three/game";
import type { Action, Difficulty, EventId, EventResult, Hud } from "@/game/types";
import { HudView } from "./HudView";
import { loadBests, loadCareer, loadGames, newGames, recordBest, saveCareer, saveGames, type Bests, type Games } from "./store";
import { Button, CountryList, Flag, Keys, MedalTable, Panel, Standings } from "./ui";
import { addResult, difficultyOf, enter, fieldOf, leaveMeet, meetThisWeek, newCareer, nextSeason, skillOf, trainWeek, weatherOf, type Career } from "@/game/career";
import type { RaceNet, Skill } from "@/game/three/control";
import { ONLINE } from "@/online/client";
import type { Room, StartCall } from "@/online/room";
import { CareerHome, CareerNew } from "./CareerView";
import { Friends, Leaderboard, PostMark } from "./OnlineView";

type Screen =
  | { at: "title" }
  | { at: "country" }
  | { at: "schedule" }
  | { at: "brief"; event: EventId }
  | { at: "walkout"; event: EventId }
  | { at: "play"; event: EventId }
  | { at: "result"; result: EventResult; record: boolean; qualified: boolean }
  | { at: "closing" }
  | { at: "careerNew" }
  | { at: "career" }
  | { at: "leaderboard" }
  | { at: "friends" };

/** Who is competing, and how. The Games, a career and a race with friends all play the same events. */
interface Run {
  mode: "games" | "career" | "friends";
  field: string[];
  build: Build;
  seed: number;
  difficulty: Difficulty;
  names: Record<string, string>;
  skill?: Skill;
  face?: number;
  net?: RaceNet;
}

const KEYS: Record<string, Action> = {
  ArrowLeft: "left", KeyA: "left", ArrowRight: "right", KeyD: "right",
  ArrowUp: "up", KeyW: "up", ArrowDown: "down", KeyS: "down", Space: "action", Enter: "action",
};
const LEVELS: { id: Difficulty; name: string; about: string }[] = [
  { id: "easy", name: "Regional", about: "Forgiving rivals, light wind" },
  { id: "medium", name: "Continental", about: "Steady tapping wins medals" },
  { id: "hard", name: "World", about: "Near-record rivals, strong wind" },
];
const TIMES: [TimeOfDay, string][] = [["day", "Day"], ["sunset", "Sunset"], ["night", "Night"]];
/** The Games run through one day, so each event starts later than the last. */
const ORDER: TimeOfDay[] = ["day", "day", "sunset", "sunset", "night", "night"];
const ORDINAL = ["1st", "2nd", "3rd", "4th", "5th", "6th", "7th", "8th"];

export function App() {
  const canvas = useRef<HTMLCanvasElement>(null);
  const game = useRef<Game | null>(null);
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const [screen, setScreen] = useState<Screen>({ at: "title" });
  const [hud, setHud] = useState<Hud | null>(null);
  const [games, setGames] = useState<Games | null>(null);
  const [bests, setBests] = useState<Bests>({});
  const [career, setCareer] = useState<Career | null>(null);
  const [run, setRun] = useState<Run | null>(null);
  const room = useRef<Room | null>(null);
  const [pick, setPick] = useState("MAS");
  const [level, setLevel] = useState<Difficulty>("medium");
  const [build, setBuild] = useState<Build>("men");
  const [conditions, setConditions] = useState<Conditions>({ time: "day", rain: false });
  /** Counts cuts from the tunnel to the track, to replay the flash of light. */
  const [flash, setFlash] = useState(0);
  const [paused, setPaused] = useState(false);
  const [muted, setMuted] = useState(false);

  useEffect(() => {
    setGames(loadGames());
    setBests(loadBests());
    setCareer(loadCareer());
  }, []);

  /* The 3D world loads after first paint so the title appears at once. */
  const onDone = useRef<(r: EventResult) => void>(() => {});
  useEffect(() => {
    let dead = false;
    (async () => {
      try {
        // Canvas textures need the display font before they are drawn
        const small = Math.min(window.innerWidth, window.innerHeight) < 600;
        const [{ Game }] = await Promise.all([
          import("@/game/three/game"),
          // If the models fail to load, the game falls back to its simple athletes
          import("@/game/three/human").then((m) => m.loadHumans(small)).catch((e) => console.warn("Using simple athletes:", e)),
          document.fonts.load('900 40px "Anybody Variable"').catch(() => []),
        ]);
        if (dead || !canvas.current) return;
        game.current = new Game(canvas.current, setHud, (r) => onDone.current(r));
        if (process.env.NODE_ENV === "development") {
          const w = window as unknown as Record<string, unknown>;
          w.temasya = game.current;
          void Promise.all([import("@/game/three/moves"), import("@/game/three/athlete")]).then(([m, a]) => { w.temasyaMoves = { ...m, ...a }; });
        }
        setReady(true);
        // Opened from a friend's link
        if (ONLINE && new URLSearchParams(window.location.search).has("room")) setScreen((now) => (now.at === "title" ? { at: "friends" } : now));
      } catch (e) {
        console.error(e);
        if (!dead) setFailed(true);
      }
    })();
    return () => { dead = true; game.current?.dispose(); game.current = null; };
  }, []);

  const keepCareer = useCallback((c: Career | null) => { setCareer(c); saveCareer(c); }, []);

  useEffect(() => {
    onDone.current = (result) => {
      if (!run) return;
      const me = run.field[0], mine = result.rows.find((r) => r.code === me)?.mark ?? null;
      let qualified = false;
      if (run.mode === "games" && games) {
        const next = { ...games, results: [...games.results.filter((r) => r.event !== result.event), result] };
        setGames(next);
        saveGames(next);
      } else if (run.mode === "career" && career) {
        const r = addResult(career, result);
        qualified = r.qualified;
        keepCareer(r.career);
      }
      const [b, record] = recordBest(bests, result.event, mine);
      setBests(b);
      game.current?.ceremony(result.rows, me);
      setScreen({ at: "result", result, record, qualified });
    };
  }, [run, games, career, bests, keepCareer]);

  const begin = useCallback((r: Run, event: EventId, c: Conditions, intro: boolean) => {
    const g = game.current;
    if (!g) return;
    (document.activeElement as HTMLElement | null)?.blur();
    setRun(r);
    setPaused(false);
    setScreen({ at: "play", event });
    g.setCast(r.build, r.seed, r.field, r.face);
    g.startEvent(event, r.field, r.difficulty, r.net ? r.seed : Math.floor(Math.random() * 1e9), c, { intro, skill: r.skill, net: r.net });
  }, []);

  /** The run for whichever mode the player is in. */
  const setUp = useCallback((): Run | null => {
    if (run?.mode === "career" && career) {
      const m = meetThisWeek(career);
      return m && { mode: "career", field: fieldOf(career, m), build: career.build, seed: career.seed, difficulty: difficultyOf(career, m), names: { [career.code]: career.name }, skill: skillOf(career), face: career.face };
    }
    return games && { mode: "games", field: games.field, build: games.build ?? "men", seed: games.seed, difficulty: games.difficulty, names: {} };
  }, [run, career, games]);

  const walkOut = useCallback((event: EventId) => {
    const r = setUp(), g = game.current;
    if (!r || !g) return;
    setRun(r);
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) { begin(r, event, conditions, true); return; }
    (document.activeElement as HTMLElement | null)?.blur();
    setScreen({ at: "walkout", event });
    g.setCast(r.build, r.seed, r.field, r.face);
    g.walkout(r.field, conditions, () => { setFlash((n) => n + 1); begin(r, event, conditions, true); });
  }, [setUp, conditions, begin]);

  const pause = useCallback((p: boolean) => {
    if (game.current) game.current.paused = p;
    if (p) sound.setCrowd(0);
    setPaused(p);
  }, []);

  const toCareer = useCallback((c: Career) => {
    setPaused(false);
    setRun({ mode: "career", field: [c.code], build: c.build, seed: c.seed, difficulty: "easy", names: {} });
    game.current?.setCast(c.build, c.seed, [c.code], c.face);
    game.current?.locker(c.code, c.honours.filter((h) => h.place <= 3 && h.mark !== null).slice(-6).map((h) => (["gold", "silver", "bronze"] as const)[h.place - 1]));
    setScreen({ at: "career" });
  }, []);

  const toSchedule = useCallback(() => {
    setPaused(false);
    setRun(null);
    if (games) game.current?.setCast(games.build ?? "men", games.seed, games.field);
    if (games) game.current?.locker(games.player, medalsWon(games));
    setScreen({ at: "schedule" });
  }, [games]);

  /** Back to where this event was chosen. */
  const leave = useCallback(() => {
    setPaused(false);
    if (run?.mode === "career" && career) toCareer(career);
    else if (run?.mode === "friends") { game.current?.showcase(); setScreen({ at: "friends" }); } else toSchedule();
  }, [run, career, toCareer, toSchedule]);

  const toTitle = useCallback(() => {
    room.current?.close();
    room.current = null;
    setRun(null);
    game.current?.showcase();
    setScreen({ at: "title" });
  }, []);

  const friendsStart = useCallback((r: Room, c: StartCall) => {
    if (!c.runners.some((x) => x.id === r.me.id)) return;
    const { field, names, net } = r.join(c);
    sound.unlock();
    begin({ mode: "friends", field, names, net, build: c.build, seed: c.seed, difficulty: "medium" }, c.event, { time: c.night ? "night" : "day", rain: false }, false);
  }, [begin]);

  useEffect(() => {
    if (screen.at !== "walkout") return;
    const skip = (e: KeyboardEvent) => { if (["Space", "Enter", "Escape"].includes(e.code)) { e.preventDefault(); game.current?.skip?.(); } };
    window.addEventListener("keydown", skip);
    return () => window.removeEventListener("keydown", skip);
  }, [screen.at]);

  /** Friends cannot be made to wait, so a live race has no pause. */
  const live = run?.mode === "friends";

  /* Keyboard */
  useEffect(() => {
    if (screen.at !== "play") return;
    const key = (down: boolean) => (e: KeyboardEvent) => {
      if (e.code === "Escape" && down && !e.repeat) { if (!live) pause(!paused); return; }
      const a = KEYS[e.code];
      if (!a || paused) return;
      e.preventDefault();
      if (!e.repeat) game.current?.input(a, down);
    };
    const down = key(true), up = key(false);
    const hide = () => { if (document.hidden && !live) pause(true); };
    window.addEventListener("keydown", down);
    window.addEventListener("keyup", up);
    document.addEventListener("visibilitychange", hide);
    return () => {
      window.removeEventListener("keydown", down);
      window.removeEventListener("keyup", up);
      document.removeEventListener("visibilitychange", hide);
    };
  }, [screen.at, paused, pause, live]);

  const input = useCallback((a: Action, d: boolean) => game.current?.input(a, d), []);
  const playing = screen.at === "play";

  return (
    <main className="fixed inset-0 overflow-hidden" onPointerDownCapture={() => sound.unlock()} onKeyDownCapture={() => sound.unlock()}>
      <canvas ref={canvas} aria-label="Stadium view" role="img"
        className="absolute inset-0 size-full touch-none"
        onPointerDown={(e) => { if (playing) { e.currentTarget.setPointerCapture(e.pointerId); game.current?.pointer("down", e.clientX, e.clientY); } }}
        onPointerMove={(e) => playing && game.current?.pointer("move", e.clientX, e.clientY)}
        onPointerUp={(e) => playing && game.current?.pointer("up", e.clientX, e.clientY)}
        onPointerCancel={(e) => playing && game.current?.pointer("up", e.clientX, e.clientY)}
      />

      {screen.at === "title" && (
        <Title ready={ready} failed={failed} saved={games}
          career={career}
          onCareer={() => (career ? toCareer(career) : setScreen({ at: "careerNew" }))}
          onFriends={() => setScreen({ at: "friends" })}
          onBoard={() => setScreen({ at: "leaderboard" })}
          onNew={() => setScreen({ at: "country" })}
          onResume={() => (games && games.results.length >= EVENTS.length ? closing() : toSchedule())} />
      )}

      {screen.at === "country" && (
        <Panel key="country" title="Choose your country"
          footer={<><Button onClick={() => {
            const g = newGames(pick, level, build);
            setGames(g);
            saveGames(g);
            game.current?.setCast(build, g.seed, g.field);
            setRun(null);
            game.current?.locker(pick, []);
            setScreen({ at: "schedule" });
          }}>Enter the Games</Button><Button kind="quiet" onClick={toTitle}>Back</Button></>}>
          <div role="radiogroup" aria-label="Events" className="mb-3 grid grid-cols-2 gap-2 px-4">
            {(["men", "women"] as const).map((b) => (
              <button key={b} type="button" role="radio" aria-checked={build === b} onClick={() => setBuild(b)}
                className="min-h-11 bg-mist font-display font-extrabold aria-checked:bg-hibiscus aria-checked:text-white">
                {b === "men" ? "Men's events" : "Women's events"}
              </button>
            ))}
          </div>
          <CountryList value={pick} onPick={setPick} />
          <h3 className="mt-6 px-4 font-display text-lg font-extrabold">Competition level</h3>
          <div role="radiogroup" aria-label="Competition level" className="mt-2 flex flex-col px-4 pb-4">
            {LEVELS.map((l) => (
              <button key={l.id} type="button" role="radio" aria-checked={level === l.id} onClick={() => setLevel(l.id)}
                className="group flex items-center gap-3 border-b border-indigo/12 py-2.5 text-left last:border-0">
                <span aria-hidden className="grid size-5 shrink-0 place-items-center rounded-full border-2 border-indigo"><span className="size-2.5 rounded-full bg-hibiscus opacity-0 group-aria-checked:opacity-100" /></span>
                <span className="w-28 font-display font-bold">{l.name}</span>
                <span className="text-sm leading-snug">{l.about}</span>
              </button>
            ))}
          </div>
        </Panel>
      )}

      {screen.at === "schedule" && games && (
        <Panel key="schedule" title={`Events for ${nation(games.player).name}`}
          footer={games.results.length >= EVENTS.length
            ? <Button onClick={() => { closing(); }}>Go to the closing ceremony</Button>
            : <p className="text-sm">Play the events in any order. {EVENTS.length - games.results.length} to go.</p>}
          onHome={toTitle}>
          <div className="bg-hibiscus text-white">
            {EVENTS.map((e) => {
              const r = games.results.find((x) => x.event === e.id);
              const place = r ? r.rows.findIndex((x) => x.code === games.player) : -1;
              const best = bests[e.id];
              return (
                <button key={e.id} type="button" disabled={!!r} onClick={() => { setConditions({ time: ORDER[Math.min(games.results.length, 5)], rain: false }); setScreen({ at: "brief", event: e.id }); }}
                  className="lane flex w-full items-center justify-between gap-3 border-b-2 border-white/90 px-4 py-3 text-left last:border-0 enabled:hover:bg-hibiscus-deep">
                  <span className="min-w-0">
                    <span className="lane-name block font-display text-xl font-extrabold">{e.name}</span>
                    <span className="text-sm">{best === undefined ? "No personal best yet" : `Personal best ${formatMark(e.id, best)}`}</span>
                  </span>
                  <span className={`shrink-0 px-3 py-1.5 font-display font-extrabold ${r ? "bg-white/20" : "bg-turmeric text-indigo"}`}>
                    {r ? ORDINAL[place] : "Play"}
                  </span>
                </button>
              );
            })}
          </div>
          <h3 className="px-3 pb-1 pt-5 font-display text-lg font-extrabold">Medal table</h3>
          <MedalTable rows={medalTable(games.field, games.results)} player={games.player} />
        </Panel>
      )}

      {screen.at === "brief" && (
        <Panel key={`brief-${screen.event}`} title={eventInfo(screen.event).name}
          footer={<><Button onClick={() => walkOut(screen.event)}>Start</Button><Button kind="quiet" onClick={leave}>Back</Button></>}>
          <div className="px-4 pb-4">
            <p className="text-lg leading-relaxed">{eventInfo(screen.event).goal}</p>
            <Keys title="Controls" rows={eventInfo(screen.event).keys} className="pointer-coarse:hidden" />
            <Keys title="Controls" rows={eventInfo(screen.event).touch} className="hidden pointer-coarse:block" />
            {run?.mode === "career" ? (
              <p className="mt-5"><span className="font-display text-lg font-extrabold">Conditions</span><br />{TIMES.find(([t]) => t === conditions.time)![1]}{conditions.rain ? ", rain" : ", dry"}</p>
            ) : <>
            <h3 className="mt-5 font-display text-lg font-extrabold">Conditions</h3>
            <div role="radiogroup" aria-label="Time of day" className="mt-2 grid grid-cols-3 gap-2">
              {TIMES.map(([id, name]) => (
                <button key={id} type="button" role="radio" aria-checked={conditions.time === id} onClick={() => setConditions({ ...conditions, time: id })}
                  className="min-h-11 bg-mist font-display font-extrabold aria-checked:bg-hibiscus aria-checked:text-white">{name}</button>
              ))}
            </div>
            <button type="button" role="switch" aria-checked={conditions.rain} onClick={() => setConditions({ ...conditions, rain: !conditions.rain })}
              className="group mt-2 flex min-h-11 w-full items-center justify-between bg-mist px-3 font-display font-extrabold">
              Rain
              <span aria-hidden className="h-6 w-11 rounded-full bg-indigo/25 p-0.5 group-aria-checked:bg-hibiscus"><span className="block size-5 rounded-full bg-white transition-transform group-aria-checked:translate-x-5" /></span>
            </button>
            </>}
          </div>
        </Panel>
      )}

      {screen.at === "walkout" && run && (
        <button type="button" onClick={() => game.current?.skip?.()} className="absolute inset-0 flex flex-col justify-end bg-linear-to-t from-indigo/70 via-transparent via-40% to-transparent p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] text-left text-white sm:p-10">
          <span className="flex items-center gap-4"><Flag code={run.field[0]} /><span className="font-display text-[clamp(1.75rem,5vw,4rem)] font-black leading-none">{run.names[run.field[0]] ?? nation(run.field[0]).name}</span></span>
          <span className="mt-3 text-lg font-semibold">{eventInfo(screen.event).name}. Tap or press Space to skip.</span>
        </button>
      )}
      {flash > 0 && playing && <Flash key={flash} />}

      {playing && hud && run && <HudView hud={hud} player={run.field[0]} names={run.names} onInput={input} />}

      {screen.at === "result" && run && (
        <Panel key={`result-${screen.result.event}`} title={headline(screen.result, run.field[0])}
          footer={<Button onClick={() => (run.mode === "games" && games && games.results.length >= EVENTS.length ? closing() : leave())}>Continue</Button>}>
          {screen.qualified && <p className="mx-4 mb-3 bg-leaf px-3 py-2 font-display font-extrabold text-white">You&apos;ve qualified for the Temasya Games in this event</p>}
          {screen.record && <p className="mx-4 mb-3 bg-turmeric px-3 py-2 font-display font-extrabold">New personal best</p>}
          <Standings event={screen.result.event} rows={screen.result.rows} player={run.field[0]} names={run.names} />
          {ONLINE && <PostMark event={screen.result.event} build={run.build} country={run.field[0]} mark={screen.result.rows.find((r) => r.code === run.field[0])?.mark ?? null} suggested={run.names[run.field[0]]} />}
        </Panel>
      )}

      {screen.at === "careerNew" && (
        <CareerNew preview={(code, b, face) => { game.current?.setCast(b, 1, [code], face); game.current?.locker(code, []); }}
          onBack={toTitle}
          onDone={(name, code, b, face) => { const c = newCareer(name, code, b, face, Math.floor(Math.random() * 1e9)); keepCareer(c); toCareer(c); }} />
      )}

      {screen.at === "career" && career && (
        <CareerHome key={`${career.season}-${meetThisWeek(career) ? career.week : "training"}-${career.week > 12}`} career={career} onHome={toTitle}
          onTrain={(f) => keepCareer(trainWeek(career, f))}
          onEnter={(ids) => keepCareer(enter(career, ids))}
          onLeave={() => keepCareer(leaveMeet(career))}
          onSeason={() => keepCareer(nextSeason(career))}
          onRetire={() => { keepCareer(null); toTitle(); }}
          onPlay={(event) => { setConditions(weatherOf(career, meetThisWeek(career)!, event)); setScreen({ at: "brief", event }); }} />
      )}

      {screen.at === "leaderboard" && <Leaderboard onBack={toTitle} />}
      {screen.at === "friends" && <Friends room={room} onStart={friendsStart} onBack={toTitle} />}

      {screen.at === "closing" && games && (
        <Panel key="closing" title={closingLine(games)}
          footer={<Button onClick={() => {
            setGames(null);
            saveGames(null);
            game.current?.showcase();
            setScreen({ at: "country" });
          }}>Start new Games</Button>}>
          <MedalTable rows={medalTable(games.field, games.results)} player={games.player} />
        </Panel>
      )}

      <div className="absolute right-3 top-[max(0.75rem,env(safe-area-inset-top))] z-20 flex gap-2 sm:right-5">
        {playing && !live && (
          <IconButton label={paused ? "Resume" : "Pause"} onClick={() => pause(!paused)}>
            {paused ? <path d="M7 4l13 8-13 8z" /> : <path d="M6 4h4v16H6zM14 4h4v16h-4z" />}
          </IconButton>
        )}
        <IconButton label={muted ? "Turn sound on" : "Turn sound off"} onClick={() => { setMuted(!muted); sound.setMuted(!muted); }}>
          <path d="M3 9v6h4l5 5V4L7 9z" />
          {muted
            ? <path d="M15 9l6 6m0-6l-6 6" stroke="currentColor" strokeWidth="2.2" />
            : <path d="M15 8.5a5 5 0 010 7M17.5 6a8.5 8.5 0 010 12" fill="none" stroke="currentColor" strokeWidth="2.2" />}
        </IconButton>
      </div>

      {playing && paused && (
        <div className="absolute inset-0 z-10 grid place-items-center bg-indigo/70 p-4">
          <div role="dialog" aria-label="Paused" className="flex w-full max-w-xs flex-col gap-3 bg-white p-6">
            <h2 className="font-display text-3xl font-black">Paused</h2>
            <Button onClick={() => pause(false)}>Resume</Button>
            {run?.mode === "games" && <Button kind="quiet" onClick={() => begin(run, screen.event, conditions, false)}>Restart event</Button>}
            <Button kind="quiet" onClick={leave}>Leave event</Button>
          </div>
        </div>
      )}
    </main>
  );

  function closing() {
    if (!games) return;
    game.current?.setCast(games.build ?? "men", games.seed, games.field);
    const rows = medalTable(games.field, games.results).map((r) => ({ code: r.code, mark: r.gold + r.silver + r.bronze || null }));
    game.current?.ceremony(rows, games.player, "Top nation");
    setScreen({ at: "closing" });
  }
}

function medalsWon(g: Games) {
  return (["gold", "silver", "bronze"] as const).flatMap((m, i) => g.results.filter((r) => r.rows[i]?.code === g.player && r.rows[i].mark !== null).map(() => m));
}

/** Stepping out of the tunnel: the light takes a moment to settle. */
function Flash() {
  const el = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const t = gsap.fromTo(el.current, { opacity: 1 }, { opacity: 0, duration: 0.9, ease: "power2.out" });
    return () => { t.kill(); };
  }, []);
  return <div ref={el} aria-hidden className="pointer-events-none absolute inset-0 bg-white" />;
}

function headline(r: EventResult, player: string) {
  const i = r.rows.findIndex((x) => x.code === player);
  if (r.rows[i].mark === null) return "No mark this time";
  return ["Gold medal", "Silver medal", "Bronze medal"][i] ?? `You finished ${ORDINAL[i]}`;
}

function closingLine(g: Games) {
  const rows = medalTable(g.field, g.results);
  const i = rows.findIndex((r) => r.code === g.player);
  const name = nation(g.player).name;
  if (rows[i].gold + rows[i].silver + rows[i].bronze === 0) return `${name} leaves without a medal`;
  return i === 0 ? `${name} tops the medal table` : `${name} finishes ${ORDINAL[i]}`;
}

function Title({ ready, failed, saved, career, onNew, onResume, onCareer, onFriends, onBoard }: {
  ready: boolean; failed: boolean; saved: Games | null; career: Career | null;
  onNew: () => void; onResume: () => void; onCareer: () => void; onFriends: () => void; onBoard: () => void;
}) {
  const word = useRef<HTMLHeadingElement>(null);
  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = gsap.fromTo(word.current, { fontStretch: "50%" }, { fontStretch: "150%", duration: 1.5, ease: "expo.out", delay: 0.15 });
    return () => { t.kill(); };
  }, []);
  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-end bg-linear-to-t from-indigo/75 via-indigo/20 via-45% to-transparent p-5 pb-[max(1.75rem,env(safe-area-inset-bottom))] sm:p-10">
      <h1 ref={word} className="font-display text-[min(11.6vw,12rem)] font-black leading-[0.85] text-white" style={{ fontStretch: "150%" }}>Temasya</h1>
      <div className="mt-5 flex flex-wrap items-end justify-between gap-x-10 gap-y-5 sm:mt-7">
      <p className="max-w-md text-lg font-medium leading-snug text-white sm:text-xl">Six events, eight countries, one stadium in Kuala Lumpur. Run, jump, throw and shoot for the medal table.</p>
      <div className="pointer-events-auto flex flex-wrap gap-3">
        {failed ? (
          <p className="bg-white px-4 py-3">This browser couldn&apos;t start 3D graphics. Turn on hardware acceleration, or try another browser.</p>
        ) : !ready ? <Button onClick={onNew} disabled>Opening the stadium</Button> : (
          <>
            {saved
              ? <><Button onClick={onResume}>Continue as {nation(saved.player).name}</Button><Button kind="onScene" onClick={onNew}>New Games</Button></>
              : <Button onClick={onNew}>Choose your country</Button>}
            <Button kind="onScene" onClick={onCareer}>{career ? `${career.name}'s career` : "Career"}</Button>
            {ONLINE && <><Button kind="onScene" onClick={onFriends}>Race friends</Button><Button kind="onScene" onClick={onBoard}>Leaderboard</Button></>}
          </>
        )}
      </div>
      </div>
    </div>
  );
}

function IconButton({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" aria-label={label} title={label} onClick={onClick} className="grid size-11 place-items-center bg-white text-indigo hover:bg-mist">
      <svg width="22" height="22" viewBox="0 0 24 24" fill="currentColor" aria-hidden>{children}</svg>
    </button>
  );
}
