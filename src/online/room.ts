import { cleanName } from "@/game/career";
import { NATIONS } from "@/game/nations";
import { hurdleTimes, sprintTimes } from "@/game/rivals";
import { between, makeRng, shuffle } from "@/game/rng";
import { RivalRun, type Racer } from "@/game/running";
import { HURDLES } from "@/game/hurdling";
import type { RaceNet } from "@/game/three/control";
import type { Build } from "@/game/three/human";

/** Racing friends: one shared channel for each room, carrying small messages between browsers. */
export type RaceEvent = "sprint" | "hurdles";
export interface Member { id: string; name: string; country: string; joined: number }
export interface StartCall { event: RaceEvent; build: Build; seed: number; night: boolean; runners: { id: string; name: string; country: string }[] }
type Message = { kind: "start"; from: string; call: StartCall } | { kind: "run"; from: string; race: number; c: number; x: number; v: number; mark?: number | null };

export interface Transport {
  send(m: Message): void;
  close(): void;
}
export type Connect = (code: string, me: Member, on: { message(m: unknown): void; members(list: unknown[]): void; state(ok: boolean): void }) => Transport;

export const MAX_RUNNERS = 8;
const LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ";
export const newCode = () => Array.from(crypto.getRandomValues(new Uint8Array(5)), (n) => LETTERS[n % LETTERS.length]).join("");
export const cleanCode = (s: string) => s.toUpperCase().replace(/[^A-Z]/g, "").slice(0, 5);

const num = (x: unknown, lo: number, hi: number): x is number => typeof x === "number" && Number.isFinite(x) && x >= lo && x <= hi;
const isCountry = (x: unknown): x is string => NATIONS.some((n) => n.code === x);

function readMember(x: unknown): Member | null {
  const m = x as Member;
  const name = typeof m?.name === "string" ? cleanName(m.name) : null;
  return name && typeof m.id === "string" && m.id.length < 60 && isCountry(m.country) && num(m.joined, 0, 1e14) ? { id: m.id, name, country: m.country, joined: m.joined } : null;
}
/** Anyone with the code can send to a room, so nothing in a message is trusted. */
export function readMessage(x: unknown): Message | null {
  const m = x as Message;
  if (!m || typeof m.from !== "string") return null;
  if (m.kind === "run") {
    if (!num(m.race, 0, 1e10) || !num(m.c, 0, 60) || !num(m.x, 0, 140) || !num(m.v, 0, 14)) return null;
    if (m.mark !== undefined && m.mark !== null && !num(m.mark, 9, 60)) return null;
    return { kind: "run", from: m.from, race: m.race, c: m.c, x: m.x, v: m.v, mark: m.mark };
  }
  if (m.kind === "start") {
    const c = m.call;
    if (!c || !["sprint", "hurdles"].includes(c.event) || !["men", "women"].includes(c.build) || !num(c.seed, 0, 1e10) || !Array.isArray(c.runners) || c.runners.length > MAX_RUNNERS) return null;
    const runners = c.runners.map((r) => readMember({ ...r, joined: 0 }));
    if (runners.some((r) => !r) || new Set(runners.map((r) => r!.country)).size !== runners.length) return null;
    return { kind: "start", from: m.from, call: { event: c.event, build: c.build, seed: c.seed, night: c.night === true, runners: runners.map((r) => ({ id: r!.id, name: r!.name, country: r!.country })) } };
  }
  return null;
}

/** A friend's runner, drawn a moment behind and carried forward so they move smoothly between messages. */
export class Ghost implements Racer {
  time: number | null = null;
  /** Left the race, or stopped sending. */
  gone = false;
  private from = { c: 0, x: 0, v: 0 };
  private to = { c: 0, x: 0, v: 0 };
  take(c: number, x: number, v: number, mark?: number | null) {
    if (c < this.to.c) return;
    // Nobody runs backwards
    this.from = this.to;
    this.to = { c, x: Math.max(x, this.to.x), v };
    if (mark !== undefined) { if (mark === null) this.gone = true; else this.time ??= mark; }
  }
  at(clock: number) {
    const { from: a, to: b } = this;
    if (clock <= b.c && b.c > a.c) { const k = Math.max(0, (clock - a.c) / (b.c - a.c)); return { x: a.x + (b.x - a.x) * k, v: a.v + (b.v - a.v) * k }; }
    // Carry on for a second at the last known speed, slowing to a stop if nothing more arrives
    const ahead = clock - b.c, glide = 0.9 * (1 - Math.exp(-ahead / 0.9));
    return { x: b.x + b.v * glide, v: b.v * Math.exp(-ahead / 0.9) };
  }
}

export class Room {
  members: Member[] = [];
  connected = false;
  private link: Transport;
  private ghosts = new Map<string, Ghost>();
  private race = -1;
  private lastSent = 0;
  onChange: () => void = () => {};
  onStart: (c: StartCall) => void = () => {};

  constructor(readonly code: string, readonly me: Member, connect: Connect) {
    this.link = connect(code, me, {
      message: (raw) => this.read(raw),
      members: (list) => {
        const seen = new Map<string, Member>();
        for (const x of list) { const m = readMember(x); if (m) seen.set(m.id, m); }
        seen.set(me.id, me);
        this.members = [...seen.values()].sort((a, b) => a.joined - b.joined || a.id.localeCompare(b.id));
        for (const [id, g] of this.ghosts) if (!seen.has(id) && g.time === null) g.gone = true;
        this.onChange();
      },
      state: (ok) => { this.connected = ok; this.onChange(); },
    });
  }

  /** Whoever has been here longest picks the race. */
  get host() { return this.members[0]?.id === this.me.id; }

  private read(raw: unknown) {
    const m = readMessage(raw);
    if (!m || m.from === this.me.id) return;
    if (m.kind === "start") { if (m.from === this.members[0]?.id) this.onStart(m.call); } else if (m.race === this.race) this.ghosts.get(m.from)?.take(m.c, m.x, m.v, m.mark);
  }

  start(event: RaceEvent, build: Build, night: boolean) {
    const taken = new Set<string>(), spare = shuffle(makeRng(Date.now() % 1e6), NATIONS.map((n) => n.code));
    const wanted = new Set(this.members.map((m) => m.country));
    // Two friends may pick the same country, and each needs their own kit
    const runners = this.members.slice(0, MAX_RUNNERS).map((m) => {
      const country = taken.has(m.country) ? spare.find((c) => !taken.has(c) && !wanted.has(c))! : m.country;
      taken.add(country);
      return { id: m.id, name: m.name, country };
    });
    const call: StartCall = { event, build, seed: Math.floor(Math.random() * 1e9), night, runners };
    this.link.send({ kind: "start", from: this.me.id, call });
    this.onStart(call);
  }

  /** Everything the race needs: who is running, and how they report to each other. */
  join(c: StartCall): { field: string[]; names: Record<string, string>; net: RaceNet } {
    this.race = c.seed;
    this.ghosts.clear();
    const mine = c.runners.find((r) => r.id === this.me.id)!, others = c.runners.filter((r) => r !== mine);
    const racers: Racer[] = others.map((r) => { const g = new Ghost(); this.ghosts.set(r.id, g); return g; });
    // Empty lanes go to computer rivals, worked out the same way in every browser
    const rng = makeRng(c.seed), used = new Set(c.runners.map((r) => r.country)), n = MAX_RUNNERS - c.runners.length;
    const extra = shuffle(rng, NATIONS.map((x) => x.code).filter((x) => !used.has(x))).slice(0, n);
    const times = c.event === "sprint" ? sprintTimes(rng, n, "medium") : hurdleTimes(rng, n, "medium", c.build === "women");
    racers.push(...times.map((t) => new RivalRun(t, between(rng, 0.13, 0.22), c.event === "sprint" ? 100 : HURDLES[c.build].distance)));
    return {
      field: [mine.country, ...others.map((r) => r.country), ...extra],
      names: Object.fromEntries(c.runners.map((r) => [r.country, r.name])),
      net: {
        racers,
        report: (clock, x, v, mark) => {
          // Ten messages a second, and the finish at once
          if (mark === undefined && clock - this.lastSent < 0.1 && clock >= this.lastSent) return;
          this.lastSent = clock;
          this.link.send({ kind: "run", from: this.me.id, race: this.race, c: +clock.toFixed(3), x: +Math.min(140, x).toFixed(2), v: +v.toFixed(2), ...(mark === undefined ? {} : { mark }) });
        },
      },
    };
  }

  close() { this.onChange = this.onStart = () => {}; this.link.close(); }
}
