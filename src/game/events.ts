import type { EventId } from "./types";

export interface EventInfo {
  id: EventId;
  name: string;
  /** What you do, in one sentence. */
  goal: string;
  keys: [string, string][];
  touch: [string, string][];
  /** False when a smaller mark wins. */
  higherWins: boolean;
}

export const EVENTS: EventInfo[] = [
  {
    id: "sprint",
    name: "100 metres",
    goal: "Wait for the gun, then alternate your feet as fast as you can. Repeating a foot costs speed.",
    keys: [["← →", "Left foot, right foot"], ["Space", "Dip for the line in the last 3 metres"]],
    touch: [["Left, Right", "Alternate thumbs"], ["Dip", "Press in the last 3 metres"]],
    higherWins: false,
  },
  {
    id: "hurdles",
    name: "Hurdles",
    goal: "Sprint, and jump each of the ten hurdles as your foot reaches the yellow strip. Hitting one costs speed.",
    keys: [["← →", "Left foot, right foot"], ["Space", "Jump at the yellow strip"]],
    touch: [["Left, Right", "Alternate thumbs"], ["Jump", "Press at the yellow strip"]],
    higherWins: false,
  },
  {
    id: "longjump",
    name: "Long jump",
    goal: "Build speed down the runway, hold to set your angle, and let go before the white board ends.",
    keys: [["← →", "Run"], ["Space", "Hold for angle, release to jump"]],
    touch: [["Left, Right", "Run"], ["Jump", "Hold for angle, release to jump"]],
    higherWins: true,
  },
  {
    id: "highjump",
    name: "High jump",
    goal: "Build speed round the curve and jump at the yellow mark. Press again at the top to arch over the bar. Three misses in a row and you're out.",
    keys: [["← →", "Run"], ["Space", "Jump, then press again to arch"]],
    touch: [["Left, Right", "Run"], ["Jump", "Jump, then press again to arch"]],
    higherWins: true,
  },
  {
    id: "javelin",
    name: "Javelin",
    goal: "Run up, hold to raise the javelin, and release before the curved line. A tailwind carries it further.",
    keys: [["← →", "Run"], ["Space", "Hold for angle, release to throw"]],
    touch: [["Left, Right", "Run"], ["Throw", "Hold for angle, release to throw"]],
    higherWins: true,
  },
  {
    id: "archery",
    name: "Archery",
    goal: "Six arrows at 70 metres. Your aim settles, then shakes as you tire. Aim into the wind.",
    keys: [["Mouse", "Hold to draw, move to aim, release to shoot"], ["Space + arrows", "The same, on keys"]],
    touch: [["Touch and hold", "Draw the bow"], ["Drag, then lift", "Aim, then shoot"]],
    higherWins: true,
  },
];

export function eventInfo(id: EventId): EventInfo {
  return EVENTS.find((e) => e.id === id)!;
}

/** The full name on scoreboards. Hurdles are run over different distances. */
export const eventTitle = (id: EventId, women: boolean) => (id === "hurdles" ? (women ? "100 metres hurdles" : "110 metres hurdles") : eventInfo(id).name);
