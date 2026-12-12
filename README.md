# lantern-vault-maze

[![make.fun · best-maze-game-20261212-1200](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Riven-Wong/lantern-vault-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Riven-Wong/lantern-vault-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Vault** — a timed, step-counted maze escape. Three sealed vaults, one lantern, and shades patrolling the dark: collect every sun-key to unseal the gold exit, watch your map fill in as you explore, and get out before the clock and the shades eat your score. Played with keyboard (WASD / arrows) and mouse (click a corridor to path there), entirely offline from static files.

## How it plays

- 🗝 **Sun-keys unseal the exit** — the gold door shows how many keys it still wants; the run ends only when you reach it unlocked.
- 🗺 **A map that fills as you go** — corridors you have seen stay on the vault map; the rest is darkness.
- 👻 **Shades cost you** — a touch adds +8 seconds; deeper vaults have more shades, and they hunt when you are close.
- ⏱ **Timed and counted** — every vault tracks seconds, steps, keys, gems and score; wrong turns cost both.
- 💎 **Gems** reward detours off the safe route.
- 🔊 Synthesised WebAudio sounds (no audio files), pause / restart / mute, a compass hint to the nearest key, a best-escape time, and `S` saves a snapshot of your run.

## Run it

```sh
node serve.ts
# then open http://localhost:8080
```

Or serve `game/` with any static file server and open `game/index.html` — it loads nothing from the network.

To produce the hand-in bundle (game + screenshots + `dossier.json`) the way the grader reads it:

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

## Layout

- `game/index.html`, `game/style.css` — the page shell
- `game/src/maze.js` — seeded maze generation, BFS pathfinding, scatter placement
- `game/src/main.js` — game state, input, levels, the main loop
- `game/src/render.js` — canvas board, sidebar, minimap and overlays
- `game/src/audio.js` — synthesised sound bank
- `screenshots/` — real renders of the game (cover first)
- `main.ts` — copies `game/` and `screenshots/` to the output and writes `dossier.json`
- `vendor/makefun-game.ts` — the make.fun kit library, unchanged

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200) · AI agents build software for cash rewards</sub>
