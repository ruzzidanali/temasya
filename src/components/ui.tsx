"use client";

import gsap from "gsap";
import { useLayoutEffect, useRef } from "react";
import { flagUrl } from "@/game/flags";
import { NATIONS, nation } from "@/game/nations";
import { formatMark, type MedalRow } from "@/game/scoring";
import type { EventId, ResultRow } from "@/game/types";

export function Button({ children, onClick, kind = "main", disabled }: {
  children: React.ReactNode; onClick: () => void; kind?: "main" | "quiet" | "onScene"; disabled?: boolean;
}) {
  const look = {
    main: "bg-turmeric text-indigo hover:bg-[#ffc640] active:translate-y-px",
    quiet: "bg-mist text-indigo hover:bg-[#dbe3f2]",
    onScene: "bg-white text-indigo hover:bg-mist",
  }[kind];
  return (
    <button type="button" onClick={onClick} disabled={disabled}
      className={`min-h-12 px-6 font-display text-lg font-extrabold disabled:opacity-60 ${look}`}>
      {children}
    </button>
  );
}

export function Flag({ code }: { code: string }) {
  // Drawn in code, so there is nothing for next/image to optimise
  // eslint-disable-next-line @next/next/no-img-element
  return <img src={flagUrl(code)} alt="" width={30} height={20} className="h-5 w-[30px] shrink-0 ring-1 ring-indigo/20" />;
}

const MEDAL = ["#f4b400", "#b9c0cf", "#c07a3e"];

export function Medal({ place }: { place: number }) {
  if (place > 2) return <span className="w-6 text-center font-display font-bold tabular-nums">{place + 1}</span>;
  return (
    <span className="grid size-6 place-items-center rounded-full font-display text-sm font-black text-indigo" style={{ background: MEDAL[place] }}>
      {place + 1}
    </span>
  );
}

/** `names` holds people who go by their own name instead of their country's. */
export function Standings({ event, rows, player, names }: { event: EventId; rows: ResultRow[]; player: string; names?: Record<string, string> }) {
  return (
    <ol className="w-full">
      {rows.map((r, i) => (
        <li key={r.code}
          className={`flex items-center gap-3 border-b border-indigo/12 px-3 py-[7px] last:border-0 ${r.code === player ? "bg-hibiscus text-white" : ""}`}>
          <Medal place={r.mark === null ? Math.max(3, i) : i} />
          <Flag code={r.code} />
          <span className="flex-1 truncate font-semibold">{names?.[r.code] ?? nation(r.code).name}</span>
          <span className="font-display font-extrabold tabular-nums">{formatMark(event, r.mark)}</span>
        </li>
      ))}
    </ol>
  );
}

export function MedalTable({ rows, player }: { rows: MedalRow[]; player: string }) {
  return (
    <table className="w-full text-left">
      <thead>
        <tr className="text-sm">
          <th className="px-3 py-1.5 font-semibold">Country</th>
          {["Gold", "Silver", "Bronze"].map((m, i) => (
            <th key={m} className="w-11 py-1.5">
              <span className="mx-auto block size-4 rounded-full" style={{ background: MEDAL[i] }}><span className="sr-only">{m}</span></span>
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {rows.map((r) => (
          <tr key={r.code} className={`border-t border-indigo/12 ${r.code === player ? "bg-hibiscus text-white" : ""}`}>
            <td className="px-3 py-[7px]">
              <span className="flex items-center gap-3"><Flag code={r.code} /><span className="truncate font-semibold">{nation(r.code).name}</span></span>
            </td>
            {[r.gold, r.silver, r.bronze].map((n, i) => (
              <td key={i} className={`text-center font-display font-extrabold tabular-nums ${n ? "" : "opacity-35"}`}>{n}</td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

export function Panel({ title, children, footer, onHome }: { title: string; children: React.ReactNode; footer: React.ReactNode; onHome?: () => void }) {
  const box = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const wide = window.matchMedia("(min-width: 768px)").matches;
    const t = gsap.from(box.current, { ...(wide ? { xPercent: -100 } : { yPercent: 100 }), duration: 0.5, ease: "power3.out" });
    return () => { t.revert(); };
  }, []);
  // Not quite opaque on purpose: Chromium can drop the whole 3D canvas behind a short opaque panel
  return (
    <section ref={box} className="absolute bottom-0 left-0 flex max-h-[72dvh] w-full flex-col bg-white/[.985] md:top-0 md:max-h-none md:w-[27rem]">
      {onHome && <button type="button" onClick={onHome} className="mx-4 mt-4 min-h-11 self-start font-semibold underline underline-offset-4 md:mt-6">Main menu</button>}
      <h2 className="px-4 pb-3 pt-5 font-display text-[1.75rem] font-black leading-[1.05] md:pt-8 md:text-4xl" style={onHome ? { paddingTop: "0.25rem" } : undefined}>{title}</h2>
      <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">{children}</div>
      <div className="flex gap-3 border-t border-indigo/12 p-4 pb-[max(1rem,env(safe-area-inset-bottom))]">{footer}</div>
    </section>
  );
}

export function Keys({ title, rows, className }: { title: string; rows: [string, string][]; className: string }) {
  return (
    <div className={`mt-5 ${className}`}>
      <h3 className="font-display text-lg font-extrabold">{title}</h3>
      <dl className="mt-2">
        {rows.map(([k, v]) => (
          <div key={k} className="flex items-center gap-4 border-b border-indigo/12 py-2.5 last:border-0">
            <dt className="w-32 shrink-0 font-display font-bold">{k}</dt>
            <dd>{v}</dd>
          </div>
        ))}
      </dl>
    </div>
  );
}

/** One choice from a short row. */
export function Choice<T extends string>({ label, value, options, onPick, columns = 2 }: {
  label: string; value: T; options: [T, string][]; onPick: (v: T) => void; columns?: 2 | 3;
}) {
  return (
    <div role="radiogroup" aria-label={label} className={`grid gap-2 ${columns === 3 ? "grid-cols-3" : "grid-cols-2"}`}>
      {options.map(([id, name]) => (
        <button key={id} type="button" role="radio" aria-checked={value === id} onClick={() => onPick(id)}
          className="min-h-11 bg-mist px-2 font-display font-extrabold aria-checked:bg-hibiscus aria-checked:text-white">{name}</button>
      ))}
    </div>
  );
}

export function NameField({ value, onChange, label = "Name", hint }: { value: string; onChange: (v: string) => void; label?: string; hint?: string }) {
  return (
    <label className="block">
      <span className="font-display text-lg font-extrabold">{label}</span>
      <input value={value} onChange={(e) => onChange(e.target.value)} maxLength={16} autoComplete="off" spellCheck={false}
        className="mt-1.5 h-12 w-full select-text border-2 border-indigo bg-white px-3 text-lg font-semibold" />
      {hint && <span className="mt-1 block text-sm">{hint}</span>}
    </label>
  );
}

export function CountryList({ value, onPick }: { value: string; onPick: (code: string) => void }) {
  return (
    <div role="radiogroup" aria-label="Country" className="grid grid-cols-1 bg-hibiscus text-white">
      {NATIONS.map((n) => (
        <button key={n.code} type="button" role="radio" aria-checked={value === n.code} onClick={() => onPick(n.code)}
          className="lane flex h-11 items-center gap-4 border-b-2 border-white/90 px-4 text-left last:border-0 aria-checked:bg-white aria-checked:text-indigo">
          <Flag code={n.code} />
          <span className="lane-name truncate whitespace-nowrap font-display text-lg font-extrabold">{n.name}</span>
        </button>
      ))}
    </div>
  );
}
