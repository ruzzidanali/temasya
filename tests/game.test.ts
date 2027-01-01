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
    for (const clip of ["sprint", "jog", "walk", "idle"]) {
      const { q, y } = motion.clips[clip];
      expect(q).toHaveLength(motion.frames * motion.bones.length * 4);
      expect(y).toHaveLength(motion.frames);
      expect([...q, ...y].every(Number.isFinite)).toBe(true);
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
