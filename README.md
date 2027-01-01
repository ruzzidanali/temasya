# Temasya

A 3D multi-sport games in the browser. Pick a country, compete in four events against seven AI nations, and climb the medal table.

Events: 100 metres, long jump, javelin, archery.

Built with Next.js, TypeScript, Tailwind CSS, GSAP and three.js. There is no backend, no environment variables, and no image, model or sound files: the stadium, athletes and audio are all generated in code.

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. Other commands: `npm run build`, `npm test`, `npm run typecheck`.

## Controls

| Event | Keyboard and mouse | Touch |
| --- | --- | --- |
| 100 metres | Alternate Left and Right (or A and D). Space to dip in the last 3 m | Left, Right, Dip |
| Long jump, javelin | Alternate Left and Right. Hold Space for angle, release to go | Left, Right, hold Jump or Throw |
| Archery | Hold the mouse to draw, move to aim, release. Or Space and the arrow keys | Hold, drag, lift |

Esc pauses.

## Where things are

| Path | What it does |
| --- | --- |
| `src/game/*.ts` | Rules: running, flight, archery scoring, AI rivals, medal table. No 3D code, covered by tests |
| `src/game/rivals.ts` | How good the AI is at each level. Change `RANGE` and `SPREAD` to tune difficulty |
| `src/game/nations.ts` | Countries and kit colours |
| `src/game/three/` | Stadium, athlete rig and poses, camera, and one controller for each event |
| `src/components/` | Menus, HUD and touch controls |

Progress and personal bests are saved in the browser with localStorage.
