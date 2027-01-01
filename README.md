# Temasya

A 3D multi-sport games in the browser. Pick a country, compete in six events against seven AI nations, and climb the medal table. Or build one athlete over a career, post marks to a world leaderboard, and race friends live.

Events: 100 metres, hurdles, long jump, high jump, javelin, archery. Compete by day, at sunset or under floodlights, with or without rain.

Built with Next.js, TypeScript, Tailwind CSS, GSAP and three.js. The game and career need no backend. The leaderboard and racing friends use Supabase, and stay hidden until it is set up. The stadium, surfaces, flags and audio are generated in code. The people are free models (see Credits).

## Run it

```bash
npm install
npm run dev
```

Open http://localhost:3000. Other commands: `npm run build`, `npm test`, `npm run typecheck`.

## Turn on the leaderboard and racing friends

1. Supabase > SQL Editor: run `supabase/setup.sql`. It makes a separate `temasya` schema.
2. Supabase > Project Settings > API (Data API): add `temasya` to the exposed schemas.
3. Add the three variables in `.env.example` to Vercel (Project > Settings > Environment Variables), then redeploy. To use them locally, put them in `.env.local`.

`SUPABASE_SECRET_KEY` is read only by the server route in `src/app/api/marks`. Visitors have no access to the tables. The server refuses marks the game can't produce and limits each connection to 60 posts an hour, but a determined person can still send a believable fake mark, as in any browser game.

Racing friends uses Supabase Realtime, with public channels allowed (the default). Anyone who knows a room's code can join it.

While developing without these variables, rooms work between two tabs of the same browser.

## Controls

| Event | Keyboard and mouse | Touch |
| --- | --- | --- |
| 100 metres | Alternate Left and Right (or A and D). Space to dip in the last 3 m | Left, Right, Dip |
| Hurdles | Alternate Left and Right. Space at the yellow strip | Left, Right, Jump |
| High jump | Alternate Left and Right. Space at the yellow mark, then again at the top | Left, Right, Jump twice |
| Long jump, javelin | Alternate Left and Right. Hold Space for angle, release to go | Left, Right, hold Jump or Throw |
| Archery | Hold the mouse to draw, move to aim, release. Or Space and the arrow keys | Hold, drag, lift |

Esc pauses. Any key or tap skips introductions and replays.

## Where things are

| Path | What it does |
| --- | --- |
| `src/game/*.ts` | Rules: running, flight, archery scoring, AI rivals, medal table. No 3D code, covered by tests |
| `src/game/rivals.ts` | How good the AI is at each level. Change `RANGE` and `SPREAD` to tune difficulty |
| `src/game/nations.ts` | Countries and kit colours |
| `src/game/three/` | Stadium, athlete rig and poses, camera, and one controller for each event |
| `src/game/career.ts` | Career mode: calendar, training, abilities and qualifying standards |
| `src/game/three/moves.ts` | Techniques written as timed key poses |
| `src/game/three/reel.ts` | Records the action for replays |
| `src/online/` | Leaderboard checks and live race rooms |
| `src/game/three/human.ts` | The athletes: loads the models, applies poses, and draws kits, bibs, shoes and hair |
| `src/game/three/ambience.ts` | Light and weather. Edit `PRESETS` to change how day, sunset and night look |
| `src/game/three/interior.ts` | Locker room and tunnel |
| `src/game/three/officials.ts` | Starter, judges and the podium flag raising |
| `src/game/flags.ts` | National flags, drawn in code |
| `src/game/three/stadium.ts`, `textures.ts`, `grass.ts` | The venue, its painted surfaces and the blades of grass |
| `src/game/three/crowd.ts` | Thousands of spectators drawn from one photo sheet |
| `src/game/three/finish.ts` | Camera effects on larger screens: glow, contrast, vignette |
| `src/game/three/stage.ts` | Lights, camera, and `watch()`, which lowers detail if a device struggles |
| `public/people/` | Athletes, faces, crowd sheet and running clips. Files ending in `-s` are for phones |
| `src/components/` | Menus, HUD and touch controls |

Progress and personal bests are saved in the browser with localStorage.

If the model files can't load, the game still runs with simple built-in athletes.

## Credits

- People: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox) avatars and motion capture (walking, running, resting, celebrating, crowd), MIT licence (`public/people/LICENSE-rocketbox.md`). Kits were recoloured, bodies and faces recombined, and the crowd sheet rendered from them.
- Hand and finger poses: Universal Animation Library by [Quaternius](https://quaternius.com), CC0 1.0.
- Javelin throw, bow shot and long jump take-off: adapted from the [Carnegie Mellon University motion capture database](http://mocap.cs.cmu.edu), free for any use, in the BVH conversion by Bruce Hahne. The database was created with funding from NSF EIA-0196217.
- Sprint legs, block start, hurdle clearance, high jump and landings: made for this game in `src/game/three/moves.ts`.
