"use client";

import { flagUrl } from "@/game/flags";
import { nation } from "@/game/nations";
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

export function Standings({ event, rows, player }: { event: EventId; rows: ResultRow[]; player: string }) {
  return (
    <ol className="w-full">
      {rows.map((r, i) => (
        <li key={r.code}
          className={`flex items-center gap-3 border-b border-indigo/12 px-3 py-[7px] last:border-0 ${r.code === player ? "bg-hibiscus text-white" : ""}`}>
          <Medal place={r.mark === null ? Math.max(3, i) : i} />
          <Flag code={r.code} />
          <span className="flex-1 truncate font-semibold">{nation(r.code).name}</span>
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
