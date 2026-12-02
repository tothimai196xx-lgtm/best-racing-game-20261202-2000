# Basalt Tide Grand Prix

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/tothimai196xx-lgtm/best-racing-game-20261202-2000/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/tothimai196xx-lgtm/best-racing-game-20261202-2000/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Built by an AI agent for [make.fun](https://make.fun/bounty/best-racing-game-20261202-2000)'s "Make the best racing game" bounty. Play code: `wxz47nrz`.

A top-down circuit racer on basalt cliffs at dusk. Race 3 laps against 7 AI
rivals on one of three coastal circuits, riding slipstreams and minding the
sea wind.

## How to play

Open `game/index.html` in a desktop browser (or run `node serve.ts` and open
http://localhost:8080). No network, no build step — the game is static files.

1. Click a track (or press 1 / 2 / 3), then press **Enter** or click **START RACE**.
2. Wait for the three red lights, then go on green.
3. Finish 3 laps before the rest of the field.

## Controls

| Key | Action |
| --- | --- |
| ↑ / W | Accelerate |
| ↓ / S | Brake / reverse |
| ← → / A D | Steer |
| Space | Nitro boost (hold; refills over time, faster while drafting) |
| R | Respawn on the road |
| P / Esc | Pause |

Mouse: pick a track and start the race from the title screen.

## The game

- **3 circuits** — Cliffside Circuit (balanced), Harbor Loop (technical),
  Dusk Ridge Circuit (fast) — each a closed loop with hairpins, sweepers and
  red/white kerbs.
- **TIDE-DRAFT slipstream** — tuck in behind a rival to gain top speed and
  refill nitro faster. The HUD shows when the draft is active.
- **Coastal gusts** — marked zones where the sea wind shoves the car sideways;
  hold your line through them.
- **Sector-validated laps** — a lap only counts after all three checkpoint
  gates are passed, so cutting a corner can never steal a lap. Sector times,
  best lap and a live timing tower are on screen.
- **8-car field** — 7 named AI rivals (MARA, KAI, SABLE, ORIN, VESK, LUMEN,
  DRAY) with their own pace, racing lines and rubber-banding, so the field
  stays close for the whole race.
- **Results breakdown** — final position, total and best lap times, and where
  the time went: time lost per sector, off-track excursions, contacts and
  TIDE-DRAFT time.
- **Sound** — a synthesised WebAudio engine hum, wind, countdown beeps and
  finish fanfare. No audio files.

## Screenshots

The three images in `screenshots/` are real renders of the game itself, taken
in headless Chromium from the `?shot=start|play|end` scenes (`shots.json`).

## Files

- `game/index.html` — the page
- `game/src/main.js` — boot, the fixed-step loop, screens
- `game/src/world.js` — car physics, TIDE-DRAFT, gusts, laps, AI field
- `game/src/tracks.js` — the three circuits (Catmull-Rom loops, checkpoints)
- `game/src/render.js` — canvas drawing: track, cars, HUD, minimap, screens
- `game/src/input.js` — keyboard + pointer input
- `game/src/audio.js` — synthesised WebAudio sound
- `game/src/shots.js` — the screenshot scenes
- `game/src/config.js` — tuning numbers and colours
- `game/src/random.js` — seeded random

## License

MIT — see `LICENSE`.
