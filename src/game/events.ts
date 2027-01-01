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
    id: "longjump",
    name: "Long jump",
    goal: "Build speed down the runway, hold to set your angle, and let go before the white board ends.",
    keys: [["← →", "Run"], ["Space", "Hold for angle, release to jump"]],
    touch: [["Left, Right", "Run"], ["Jump", "Hold for angle, release to jump"]],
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
