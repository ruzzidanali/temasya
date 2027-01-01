import { readEntry } from "../src/online/marks";
import { Ghost, readMessage, Room, type Connect, type Member, type StartCall } from "../src/online/room";
import { MEETS, WEEKS, addResult, cleanName, difficultyOf, enter, gain, isCareer, leaveMeet, meetThisWeek, newCareer, nextSeason, openEvents, skillOf, trainWeek } from "../src/game/career";
import { hurdleAt, judgeJump } from "../src/game/hurdling";
import { BAR_HEIGHTS, archGain } from "../src/game/physics";
import { highJumpCards } from "../src/game/rivals";
import { driveOut, flop, hurdleMove, jumpFlightMove, jumpLanding, onMat } from "../src/game/three/moves";
import { strideLength } from "../src/game/three/human";
import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { NATIONS } from "../src/game/nations";
import * as P from "../src/game/physics";
import { archeryArrows, fieldMarks, sprintTimes } from "../src/game/rivals";
import { makeRng } from "../src/game/rng";
import { RUN_UP_ACCEL, RivalRun, Runner } from "../src/game/running";
import { CX, CZ, HALF_STRAIGHT, INNER_R, JAVELIN, JUMP } from "../src/game/three/layout";
import { best, formatMark, medalTable, rank } from "../src/game/scoring";

function race(tapsPerSecond: number): number {
  const r = new Runner();
  const dt = 1 / 120;
  let next = 0, foot = 0, t = 0;
  while (r.x < 100 && t < 60) {
    if (t >= next) { r.step(foot++ % 2 ? "right" : "left"); next += 1 / tapsPerSecond; }
    r.update(dt);
    t += dt;
  }
  return t;
}

describe("running", () => {
  it("rewards faster tapping with believable times", () => {
    expect(race(6)).toBeGreaterThan(race(8));
    expect(race(5)).toBeLessThan(13);
    expect(race(8)).toBeGreaterThan(9.8);
    expect(race(8)).toBeLessThan(10.8);
    expect(race(14)).toBeGreaterThan(9.3);
  });
  it("punishes repeating a foot", () => {
    const r = new Runner();
    r.step("left");
    const before = r.cadence;
    expect(r.step("left")).toBe(false);
    expect(r.cadence).toBeLessThan(before);
  });
  it("brings rivals over the line at their set time", () => {
    const r = new RivalRun(10.42, 0.16);
    expect(r.at(0.1).x).toBe(0);
    expect(r.at(10.42).x).toBeCloseTo(100, 3);
    expect(r.at(12).x).toBeGreaterThan(100);
  });
});

const argmax = (f: (a: number) => number) => {
  let a = 0;
  for (let i = 0; i <= 70; i++) if (f(i) > f(a)) a = i;
  return a;
};

describe("field events", () => {
  it("puts the best jump angle inside the marked window", () => {
    const a = argmax((x) => P.jumpFlight(10.5, x).distance);
    expect(a).toBeGreaterThan(P.JUMP_SWEET[0]);
    expect(a).toBeLessThan(P.JUMP_SWEET[1]);
  });
  it("gives believable jump distances", () => {
    expect(P.jumpFlight(10.5, 26).distance).toBeGreaterThan(7.2);
    expect(P.jumpFlight(11.5, 26).distance).toBeLessThan(9.6);
  });
  it("puts the best throw angle inside the marked window", () => {
    const a = argmax((x) => P.javelinDistance(10, x, 0));
    expect(a).toBeGreaterThanOrEqual(P.JAVELIN_SWEET[0]);
    expect(a).toBeLessThanOrEqual(P.JAVELIN_SWEET[1]);
  });
  it("gives believable throws and lets a tailwind help", () => {
    const d = P.javelinDistance(10, 39, 0);
    expect(d).toBeGreaterThan(70);
    expect(d).toBeLessThan(92);
    expect(P.javelinDistance(10, 39, 2)).toBeGreaterThan(d);
  });
});

describe("run-ups", () => {
  const seconds = (length: number) => {
    const r = new Runner(RUN_UP_ACCEL);
    let t = 0, next = 0, foot = 0;
    while (r.x < length) {
      if (t >= next) { r.step(foot++ % 2 ? "right" : "left"); next += 1 / 8; }
      r.update(1 / 120);
      t += 1 / 120;
    }
    return t;
  };
  it("gives a fast tapper time to build speed and line up the release", () => {
    expect(seconds(JUMP.board - JUMP.start)).toBeGreaterThan(7);
    expect(seconds(JAVELIN.line - JAVELIN.start)).toBeGreaterThan(6);
  });
  it("keeps the sand and a 100 m throw on the infield", () => {
    const inside = (x: number, z: number) => Math.hypot(Math.max(0, Math.abs(x - CX) - HALF_STRAIGHT), z - CZ) < INNER_R;
    expect(inside(JUMP.pitEnd, JUMP.z + 2)).toBe(true);
    expect(inside(JAVELIN.start - 2, JAVELIN.z)).toBe(true);
    expect(inside(JAVELIN.line + 100, JAVELIN.z)).toBe(true);
  });
});

describe("archery", () => {
  it("scores rings from the centre out", () => {
    expect(P.ringScore(0, 0)).toBe(10);
    expect(P.ringScore(0.07, 0)).toBe(9);
    expect(P.ringScore(0.6, 0)).toBe(1);
    expect(P.ringScore(0.62, 0)).toBe(0);
  });
  it("settles, then shakes", () => {
    expect(P.swayAmount(2)).toBeLessThan(P.swayAmount(0.1));
    expect(P.swayAmount(6)).toBeGreaterThan(P.swayAmount(2));
  });
});

describe("rivals", () => {
  const mean = (l: number[]) => l.reduce((a, b) => a + b, 0) / l.length;
  it("gets tougher with difficulty", () => {
    const t = (d: "easy" | "hard") => mean(sprintTimes(makeRng(1), 7, d));
    expect(t("hard")).toBeLessThan(t("easy"));
    const a = (d: "easy" | "hard") => mean(archeryArrows(makeRng(2), 7, 6, d).flat());
    expect(a("hard")).toBeGreaterThan(a("easy"));
  });
  it("never leaves a rival without a valid mark", () => {
    for (let s = 0; s < 300; s++)
      for (const m of fieldMarks(makeRng(s), "longjump", 7, 3, "medium")) expect(best("longjump", m)).not.toBeNull();
  });
});

describe("scoring", () => {
  it("ranks low times first, long throws first, and no mark last", () => {
    const rows = [{ code: "A", mark: null }, { code: "B", mark: 10.5 }, { code: "C", mark: 10.1 }];
    expect(rank("sprint", rows).map((r) => r.code)).toEqual(["C", "B", "A"]);
    expect(rank("javelin", rows).map((r) => r.code)).toEqual(["B", "C", "A"]);
  });
  it("sorts the medal table by gold, then silver", () => {
    const rows = (...c: string[]) => c.map((code) => ({ code, mark: 1 }));
    const t = medalTable(["A", "B", "C"], [
      { event: "sprint", rows: rows("B", "A", "C") },
      { event: "javelin", rows: rows("A", "C", "B") },
      { event: "archery", rows: rows("C", "A", "B") },
    ]);
    expect(t.map((r) => r.code)).toEqual(["A", "C", "B"]);
  });
  it("gives no medal without a mark", () => {
    const t = medalTable(["A"], [{ event: "sprint", rows: [{ code: "A", mark: null }] }]);
    expect(t[0].gold).toBe(0);
  });
  it("formats marks", () => {
    expect(formatMark("sprint", 9.9)).toBe("9.90 s");
    expect(formatMark("longjump", null)).toBe("No mark");
    expect(formatMark("archery", 57)).toBe("57");
  });
});

describe("athlete motion file", () => {
  const motion = JSON.parse(readFileSync("public/people/motion.json", "utf8"));
  it("has a full rotation for every bone in every frame", () => {
    const size = motion.bones.length * 4 + 3;
    for (const build of ["men", "women"]) {
      const raw = readFileSync(`public/people/motion-${build}.bin`), data = new Int16Array(raw.buffer, raw.byteOffset, raw.length / 2);
      const { gait, acts } = motion.sets[build];
      expect(gait).toHaveLength(4);
      const ends = [...gait.map((g: { at: number }) => g.at + motion.frames), ...Object.values(acts as Record<string, { at: number; frames: number }>).map((a) => a.at + a.frames)];
      expect(data.length).toBe(Math.max(...ends) * size);
      for (let f = 0; f < data.length / size; f++) for (let b = 0; b < motion.bones.length; b++) {
        const o = f * size + b * 4;
        expect(Math.abs(Math.hypot(data[o], data[o + 1], data[o + 2], data[o + 3]) / 32767 - 1)).toBeLessThan(0.001);
      }
    }
  });
});

describe("flags", () => {
  it("has a flag for every nation", () => {
    const source = readFileSync("src/game/flags.ts", "utf8");
    for (const n of NATIONS) expect(source).toMatch(new RegExp(`^  ${n.code}[:(]`, "m"));
  });
});

describe("people", () => {
  const cast = JSON.parse(readFileSync("public/people/cast.json", "utf8"));
  it("has full-size and phone pictures for every face", () => {
    for (const build of ["men", "women"])
      for (const [name, face] of Object.entries<{ hair: boolean }>(cast[build].faces))
        for (const kind of ["", "-n", ...(face.hair ? ["-hair"] : [])])
          for (const size of ["", "-s"]) expect(existsSync(`public/people/${name}${kind}${size}.webp`), name + kind + size).toBe(true);
  });
});

describe("movement", () => {
  const all = { driveOut, hurdleMove, jumpFlightMove, jumpLanding, flop, onMat };
  it.each(Object.entries(all))("%s flows without jumps", (_, m) => {
    let before = m(0);
    for (let t = 0; t <= 2; t += 0.005) {
      const now = m(t);
      for (const k of Object.keys(now) as (keyof typeof now)[]) {
        expect(Number.isFinite(now[k])).toBe(true);
        // No joint turns faster than a javelin thrower's elbow
        expect(Math.abs(now[k] - before[k])).toBeLessThan(0.16);
      }
      before = now;
    }
  });
  it("lengthens the stride with speed, at a believable step rate", () => {
    let last = 0;
    for (let v = 0.5; v <= 12.5; v += 0.5) {
      const s = strideLength(v);
      expect(s).toBeGreaterThan(last);
      last = s;
    }
    const steps = (v: number) => (2 * v) / strideLength(v);
    expect(steps(1.5)).toBeGreaterThan(1.7);
    expect(steps(1.5)).toBeLessThan(2.4);
    expect(steps(11)).toBeGreaterThan(4.3);
    expect(steps(11)).toBeLessThan(5.2);
  });
});

describe("career", () => {
  const fresh = () => newCareer("Aiman", "MAS", "men", 0, 42);
  const result = (event: "sprint" | "javelin", mark: number | null) => ({ event, rows: rank(event, [{ code: "MAS", mark }, { code: "JPN", mark: event === "sprint" ? 11 : 60 }]) });

  it("trains, tires and rests", () => {
    const a = trainWeek(fresh(), "speed");
    expect(a.skills.speed).toBeGreaterThan(34);
    expect(a.energy).toBe(76);
    expect(a.week).toBe(2);
    expect(trainWeek(a, "rest").energy).toBe(100);
  });
  it("learns more slowly when tired or already good", () => {
    const c = fresh();
    expect(gain({ ...c, energy: 20 }, "aim")).toBeLessThan(gain(c, "aim"));
    expect(gain({ ...c, skills: { ...c.skills, aim: 90 } }, "aim")).toBeLessThan(gain(c, "aim"));
  });
  it("will not train through a competition week", () => {
    const c = { ...fresh(), week: 3 };
    expect(trainWeek(c, "speed")).toBe(c);
  });
  it("qualifies by mark, once, and only entered events count", () => {
    let c = enter({ ...fresh(), week: 3 }, ["sprint", "javelin", "archery"]);
    expect(c.meet!.entered).toHaveLength(2);
    const ok = addResult(c, result("sprint", 10.9));
    expect(ok.qualified).toBe(true);
    c = ok.career;
    expect(addResult(c, result("sprint", 9.9)).career).toBe(c);
    expect(addResult(c, result("javelin", 60)).qualified).toBe(false);
    expect(openEvents(c, MEETS[3])).toEqual(["sprint"]);
  });
  it("runs a whole season and into the next", () => {
    let c = fresh(), guard = 0;
    while (c.week <= WEEKS && guard++ < 50) c = meetThisWeek(c) ? leaveMeet(c) : trainWeek(c, c.energy < 40 ? "rest" : "speed");
    expect(c.week).toBe(13);
    const n = nextSeason(c);
    expect([n.season, n.week, n.qualified.length]).toEqual([2, 1, 0]);
    expect(difficultyOf(n, MEETS[3])).toBe("hard");
  });
  it("keeps abilities in a playable range", () => {
    for (const s of [0, 34, 100]) for (const energy of [0, 100]) {
      const k = skillOf({ ...fresh(), energy, skills: { speed: s, start: s, spring: s, power: s, aim: s } });
      for (const v of Object.values(k)) { expect(v).toBeGreaterThan(0.6); expect(v).toBeLessThan(1.4); }
    }
  });
  it("accepts real names and refuses markup", () => {
    for (const n of ["Aiman", "Siti Nur", "O'Brien", "李小龙", "José-Luis"]) expect(cleanName(n)).toBe(n);
    for (const n of ["", "A", "<b>x</b>", "x".repeat(30), "123", "a@b.co"]) expect(cleanName(n)).toBeNull();
  });
  it("refuses a broken save", () => {
    expect(isCareer(fresh())).toBe(true);
    for (const x of [null, {}, { ...fresh(), code: "XXX" }, { ...fresh(), skills: {} }, { ...fresh(), week: "3" }]) expect(isCareer(x)).toBe(false);
  });
});

describe("new events", () => {
  it("rewards jumping near the strip", () => {
    expect(judgeJump(2.1).kind).toBe("clean");
    expect(judgeJump(2.1).keep).toBeGreaterThan(judgeJump(1.4).keep);
    expect([judgeJump(5).kind, judgeJump(3.2).kind, judgeJump(0.8).kind]).toEqual(["hop", "early", "late"]);
  });
  it("places the last hurdle before the finish", () => {
    expect(hurdleAt("men", 9)).toBeCloseTo(100 - 14.02, 1);
    expect(hurdleAt("women", 9)).toBeCloseTo(100 - 10.5, 1);
  });
  it("splits high jump ties on misses", () => {
    expect(rank("highjump", [{ code: "A", mark: 2.1, misses: 3 }, { code: "B", mark: 2.1, misses: 1 }]).map((r) => r.code)).toEqual(["B", "A"]);
  });
  it("gives every high jumper a consistent card", () => {
    for (const c of highJumpCards(makeRng(3), 7, [...BAR_HEIGHTS.medium], "medium")) {
      expect(c.missesAt.slice(0, c.cleared.length).every((m) => m < 3)).toBe(true);
      if (c.missesAt.length > c.cleared.length) expect(c.missesAt.at(-1)).toBe(3);
    }
  });
  it("pays for a well-timed arch", () => {
    expect(archGain(0.45)).toBeGreaterThan(archGain(0.35));
    expect(archGain(null)).toBe(0);
    expect(archGain(0.9)).toBe(0);
  });
});

describe("online", () => {
  const device = "3f2b8c1e-8a4d-4f6b-9c2e-1a2b3c4d5e6f";
  const entry = { event: "sprint", build: "men", name: "Aiman", country: "MAS", mark: 10.42, device };
  it("accepts a real mark", () => expect(readEntry(entry)).toEqual(entry));
  it("refuses impossible or malformed marks", () => {
    for (const bad of [{ mark: 5 }, { mark: 10.421 }, { mark: "10" }, { mark: NaN }, { event: "swim" }, { build: "x" }, { country: "XXX" }, { name: "<img>" }, { name: "sh1t face" , mark: 1 }, { device: "1" }, { event: "archery", mark: 30.5 }])
      expect(readEntry({ ...entry, ...bad })).toBeNull();
    for (const x of [null, 1, "a", []]) expect(readEntry(x)).toBeNull();
  });
  it("keeps a friend moving forward and smooth", () => {
    const g = new Ghost();
    for (let c = 0; c <= 3; c += 0.1) g.take(c, c * 8, 8);
    g.take(1, 2, 8);
    let last = 0;
    for (let c = 0; c < 8; c += 0.016) { const { x } = g.at(c); expect(x).toBeGreaterThanOrEqual(last - 0.9); last = x; }
    expect(g.at(20).x).toBeLessThan(33);
    g.take(3.2, 25.6, 8, 11.1);
    expect(g.time).toBe(11.1);
  });
  it("gives every browser the same rivals and each friend their own country", () => {
    const bus: { on: Parameters<Connect>[2]; me: Member }[] = [];
    const connect: Connect = (_c, me, on) => {
      const self = { on, me };
      bus.push(self);
      queueMicrotask(() => bus.forEach((b) => b.on.members(bus.map((x) => x.me))));
      return { send: (m) => bus.forEach((b) => b !== self && b.on.message(JSON.parse(JSON.stringify(m)))), close: () => {} };
    };
    const a = new Room("ABCDE", { id: "a", name: "Aiman", country: "MAS", joined: 1 }, connect), b = new Room("ABCDE", { id: "b", name: "Mei", country: "MAS", joined: 2 }, connect);
    return Promise.resolve().then(() => {
      let got: StartCall | null = null;
      b.onStart = (c) => { got = c; };
      b.start("sprint", "men", false);
      a.onStart = () => {};
      expect(a.host).toBe(true);
      a.start("hurdles", "women", true);
      const ra = a.join(got!), rb = b.join(got!);
      expect(new Set(ra.field).size).toBe(8);
      expect([...ra.field].sort()).toEqual([...rb.field].sort());
      const time = (r: typeof ra, code: string) => r.net.racers[r.field.indexOf(code) - 1].time;
      for (const code of ra.field.slice(2)) expect(time(ra, code)).toBe(time(rb, code));
      ra.net.report(2, 14, 8, undefined);
      ra.net.report(13, 100, 8, 13.01);
      expect(time(rb, ra.field[0])).toBe(13.01);
    });
  });
  it("ignores messages that are not what they claim", () => {
    for (const x of [null, {}, { kind: "run", from: "a", race: 1, c: 1, x: 9999, v: 1 }, { kind: "start", from: "a", call: { event: "sprint", build: "men", seed: 1, runners: [{ id: "a", name: "<b>", country: "MAS" }] } }]) expect(readMessage(x)).toBeNull();
  });
});
