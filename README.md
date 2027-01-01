# Temasya

A 3D multi-sport games in the browser. Pick a country, compete in four events against seven AI nations, and climb the medal table.

Events: 100 metres, long jump, javelin, archery. Compete by day, at sunset or under floodlights, with or without rain.

Built with Next.js, TypeScript, Tailwind CSS, GSAP and three.js. There is no backend and there are no environment variables. The stadium, kits and audio are generated in code. The athletes' bodies and running clips are free models (see Credits).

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
| `src/game/three/human.ts` | The athletes: loads the models, applies poses, and draws kits, bibs, shoes and hair |
| `src/game/three/ambience.ts` | Light and weather. Edit `PRESETS` to change how day, sunset and night look |
| `src/game/three/interior.ts` | Locker room and tunnel |
| `src/game/three/officials.ts` | Starter, judges and the podium flag raising |
| `src/game/flags.ts` | National flags, drawn in code |
| `public/models/` | Athlete models (full and phone versions) and running clips |
| `src/components/` | Menus, HUD and touch controls |

Progress and personal bests are saved in the browser with localStorage.

If the model files can't load, the game still runs with simple built-in athletes.

## Credits

Athlete models and animations are from [Quaternius](https://quaternius.com): Universal Base Characters and Universal Animation Library, both CC0 1.0. They were compressed and converted for this project.
