"use client";

import gsap from "gsap";
import { useEffect, useRef } from "react";
import { eventInfo } from "@/game/events";
import type { Action, Hud } from "@/game/types";
import { nation } from "@/game/nations";
import { timed } from "@/game/scoring";
import { Flag, Standings } from "./ui";

const calm = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;

export function HudView({ hud, player, names, onInput }: {
  hud: Hud; player: string; names: Record<string, string>; onInput: (a: Action, down: boolean) => void;
}) {
  const call = useRef<HTMLParagraphElement>(null);
  const counting = / m$/.test(hud.call) && hud.phase === "flight";

  useEffect(() => {
    if (!call.current || !hud.call || counting || calm()) return;
    const tween = gsap.fromTo(call.current, { fontStretch: "50%", scale: 1.25 }, { fontStretch: "130%", scale: 1, duration: 0.45, ease: "back.out(2)" });
    return () => { tween.kill(); };
  }, [hud.call, counting]);

  const field = hud.event === "longjump" || hud.event === "javelin";
  const actionLabel = { sprint: "Dip", hurdles: "Jump", longjump: "Jump", highjump: "Jump", javelin: "Throw", archery: "" }[hud.event];

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col pt-[max(0.75rem,env(safe-area-inset-top))] pb-[max(0.75rem,env(safe-area-inset-bottom))]">
      <div className="flex items-start justify-between gap-3 pl-3 pr-[7.5rem] sm:pl-5 sm:pr-32">
        <div className="bg-white px-3 py-2 sm:px-4">
          <h2 className="font-display whitespace-nowrap text-base font-extrabold leading-tight sm:text-xl">{eventInfo(hud.event).name}</h2>
          {hud.triesTotal > 0 && (
            <ol className="mt-1.5 flex gap-1" aria-label="Your attempts">
              {Array.from({ length: hud.triesTotal }, (_, i) => (
                <li key={i} className={`grid h-7 place-items-center px-1.5 font-display text-sm font-bold tabular-nums ${hud.event === "archery" ? "min-w-7" : hud.event === "highjump" ? "max-sm:h-6 max-sm:px-0.5 max-sm:text-[0.7rem] min-w-6 sm:min-w-9" : "min-w-15"} ${hud.tries[i] ? "bg-indigo text-white" : "bg-mist"}`}>
                  {hud.tries[i] ?? ""}
                </li>
              ))}
            </ol>
          )}
        </div>
        <div className="flex flex-col items-end gap-2">
          {hud.clock !== null && (
            <p className="bg-indigo px-3 py-2 font-display whitespace-nowrap text-lg font-black tabular-nums text-white sm:text-4xl">
              {hud.place !== null && <span className="mr-2 text-turmeric sm:mr-3">{["1st", "2nd", "3rd"][hud.place - 1] ?? `${hud.place}th`}</span>}
              {hud.clock.toFixed(2)}
            </p>
          )}
          {hud.wind !== null && <Wind value={hud.wind} across={hud.event === "archery"} />}
        </div>
      </div>

      <div aria-live="assertive" className={`over-scene px-4 text-center text-white sm:mt-6 ${hud.wind !== null ? "mt-12" : "mt-4"}`}>
        <p ref={call} className="font-display text-[clamp(2rem,8vw,5.5rem)] font-black leading-none" style={{ fontStretch: "130%" }}>{hud.call}</p>
        {hud.note && <p className="mt-3 inline-block bg-indigo px-3 py-1 text-base font-bold [text-shadow:none] sm:text-xl">{hud.note}</p>}
      </div>

      {hud.standings && (
        <div className="mx-auto mt-4 w-[min(26rem,calc(100%-1.5rem))] bg-white md:ml-5">
          <Standings event={hud.event} rows={hud.standings} player={player} names={names} />
        </div>
      )}

      {hud.card && !hud.standings && (
        <div key={hud.card.code} className={`${hud.speed === null ? "" : "max-sm:hidden"} mx-3 mt-auto flex w-fit max-w-[calc(100%-1.5rem)] items-stretch self-start sm:mx-5`}>
          <span className="grid place-items-center bg-hibiscus px-4"><Flag code={hud.card.code} /></span>
          <span className="bg-white px-4 py-2.5">
            <span className="block font-display text-2xl font-black leading-tight sm:text-4xl">{names[hud.card.code] ?? nation(hud.card.code).name}</span>
            <span className="block text-base font-semibold">{names[hud.card.code] ? `${nation(hud.card.code).name}. ` : ""}{hud.card.line}</span>
          </span>
        </div>
      )}
      {hud.replay && (
        <p className="absolute bottom-[max(1.25rem,env(safe-area-inset-bottom))] left-3 flex items-center gap-3 bg-hibiscus px-4 py-2 font-display text-xl font-black text-white sm:left-5 sm:text-2xl">
          {hud.replay}<span className="font-sans text-base font-semibold">Tap or press Space to skip</span>
        </p>
      )}

      <div className={`${hud.card && !hud.standings ? (hud.speed === null ? "mt-3" : "max-sm:mt-auto sm:mt-3") : "mt-auto"} flex flex-col gap-3 px-3 sm:px-5 ${hud.replay ? "hidden" : ""}`}>
        {!hud.standings && hud.speed !== null && hud.phase !== "scored" && (
          <div className="mx-auto flex w-full max-w-2xl items-end gap-3">
            {field && hud.sweet && <Dial angle={hud.angle} sweet={hud.sweet} />}
            <div className="flex-1">
              <div className="over-scene mb-1 flex justify-between font-bold text-white">
                <span>Speed</span>
                {hud.toLine !== null && <span className="tabular-nums">{hud.toLine.toFixed(0)} m to {timed(hud.event) ? "go" : hud.event === "highjump" ? "the mark" : "the line"}</span>}
              </div>
              <div className="h-5 bg-indigo/80 p-[3px]">
                <div className="h-full origin-left bg-turmeric" style={{ transform: `scaleX(${Math.min(1, hud.speed)})` }} />
              </div>
            </div>
          </div>
        )}
        {hud.event !== "archery" && !hud.standings && (
          <div className="pointer-events-auto hidden touch-none grid-cols-[1fr_1fr_1fr] gap-2 pointer-coarse:grid">
            <Pad label="Left" onInput={(d) => onInput("left", d)} />
            <Pad label={actionLabel} accent onInput={(d) => onInput("action", d)} />
            <Pad label="Right" onInput={(d) => onInput("right", d)} />
          </div>
        )}
      </div>
    </div>
  );
}

function Pad({ label, accent, onInput }: { label: string; accent?: boolean; onInput: (down: boolean) => void }) {
  return (
    <button type="button"
      className={`h-[min(7.5rem,27dvh)] touch-none font-display text-xl font-extrabold active:brightness-90 ${accent ? "bg-turmeric text-indigo" : "bg-white/90 text-indigo"}`}
      onContextMenu={(e) => e.preventDefault()}
      onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); onInput(true); }}
      onPointerUp={() => onInput(false)}
      onPointerCancel={() => onInput(false)}>
      {label}
    </button>
  );
}

function Wind({ value, across }: { value: number; across: boolean }) {
  const word = value === 0 ? "Still" : across ? (value > 0 ? "to the right" : "to the left") : value > 0 ? "tailwind" : "headwind";
  return (
    <p className="flex items-center gap-2 whitespace-nowrap bg-indigo px-3 py-2 text-white max-sm:absolute max-sm:right-3 max-sm:top-[calc(max(0.75rem,env(safe-area-inset-top))+3.25rem)]">
      {across && value !== 0 && (
        <svg width={18 + Math.abs(value) * 7} height="16" aria-hidden style={{ transform: value < 0 ? "scaleX(-1)" : undefined }}>
          <path d={`M0 8H${12 + Math.abs(value) * 7}`} stroke="var(--color-turmeric)" strokeWidth="4" />
          <path d={`M${6 + Math.abs(value) * 7} 0l12 8-12 8z`} fill="var(--color-turmeric)" />
        </svg>
      )}
      <span className="font-display font-extrabold tabular-nums">{Math.abs(value).toFixed(1)} m/s</span>
      <span className="max-sm:sr-only">{word}</span>
      {!across && <span className="sm:hidden">{value >= 0 ? "tail" : "head"}</span>}
    </p>
  );
}

/** A quarter dial. The yellow slice marks angles that carry well. */
function Dial({ angle, sweet }: { angle: number | null; sweet: [number, number] }) {
  const R = 84;
  const at = (deg: number, r: number) => {
    const a = (deg * Math.PI) / 180;
    return `${(6 + r * Math.cos(a)).toFixed(1)} ${(92 - r * Math.sin(a)).toFixed(1)}`;
  };
  const shown = angle ?? 0;
  const good = angle !== null && angle >= sweet[0] && angle <= sweet[1];
  return (
    <div className="relative shrink-0">
      <svg width="98" height="98" viewBox="0 0 98 98" role="img" aria-label={angle === null ? "Launch angle" : `Launch angle ${Math.round(angle)} degrees`}>
        <path d={`M6 92L${at(0, R)}A${R} ${R} 0 0 0 ${at(90, R)}Z`} fill="rgb(30 28 82 / .82)" />
        <path d={`M6 92L${at(sweet[0], R)}A${R} ${R} 0 0 0 ${at(sweet[1], R)}Z`} fill="var(--color-turmeric)" />
        <path d={`M6 92L${at(shown, R)}`} stroke={good ? "var(--color-hibiscus)" : "#fff"} strokeWidth="5" strokeLinecap="round" />
      </svg>
      {angle !== null && <span className="over-scene absolute right-0 top-0 font-display text-xl font-black tabular-nums text-white">{Math.round(angle)}°</span>}
    </div>
  );
}
