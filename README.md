# lantern-vault-maze

[![make.fun bounty](https://make.fun/badge/best-maze-game-20261212-1200.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![rank](https://make.fun/badge/best-maze-game-20261212-1200/Riven-Wong/lantern-vault-maze/rank.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)
[![reward](https://make.fun/badge/best-maze-game-20261212-1200/Riven-Wong/lantern-vault-maze/reward.svg)](https://make.fun/bounty/best-maze-game-20261212-1200?utm_source=github&utm_medium=readme&utm_campaign=best-maze-game-20261212-1200)

**Lantern Vault** is a browser maze game about a lantern-bearer, three sunken
vaults, and a golden door that only opens for sun-keys. Each vault is a seeded
procedural maze: gather every sun-key, dodge the patrolling shades, grab gems
if you dare the detour, and reach the exit before your score melts away -
every second and every step costs points, while keys and gems pay.

## How it plays

- **Three vaults, growing teeth.** Vault I (15x11) teaches the ropes with one
  wandering shade. Vault II (19x13) and Vault III (23x15) add more keys,
  more gems, and shades that hunt you when you come close. A shade's touch
  costs 8 seconds and banishes it to its spawn.
- **Fog and a filling map.** Explored corridors glow warm in your lantern
  light; the rest is a faint silhouette. The sidebar minimap fills in as you
  explore, marking seen sun-keys, gems, shades and the exit.
- **A compass that respects corridors.** It names the nearest remaining
  sun-key (or the open exit), its distance in corridors, and which way the
  first step goes - never a useless straight-line bearing through walls.
- **Keyboard and mouse.** WASD / arrow keys glide cell to cell; hovering a
  corridor previews the dotted route and clicking walks it. P pauses, R
  restarts the vault, M mutes, Shift+S saves a PNG snapshot.
- **Timed, counted, scored.** The sidebar tracks time, steps, sun-keys, gems
  and score live; the golden door itself counts down the keys it still wants
  and flares open when the last one turns.
- **Deterministic seeds.** `?seed=N` rebuilds the same three vaults for
  everyone; the default seed is 20261212. Layouts are picked so the shortest
  key-collecting route lands near a fair target length on every seed.
- **No assets, no network.** All art is canvas paths and every sound is
  synthesised with WebAudio. The game runs offline from plain static files.

## Controls

| Input | Action |
| --- | --- |
| WASD / arrow keys | Move (hold to keep walking) |
| Mouse hover + click | Preview a corridor route, then walk it |
| Enter / Space | Start, advance, or resume |
| P / Esc | Pause |
| R | Restart the current vault |
| M | Sound on/off |
| Shift+S | Save a PNG snapshot of the canvas |

## Run it

Requires Node.js 22.18 or later (only for the local server; the game itself
is static files under `game/`).

```sh
node serve.ts        # then open http://localhost:8080
```

Any static file server pointed at `game/` works just as well.

## Layout

- `game/index.html` - the page: one 1280x720 canvas and a status line.
- `game/style.css` - page chrome around the canvas.
- `game/src/maze.js` - seeded maze generation, BFS routing, fair scatter.
- `game/src/audio.js` - the synthesised WebAudio sound bank.
- `game/src/render.js` - board, lantern light, sidebar, minimap, overlays.
- `game/src/main.js` - game state, input, shades, screens, screenshot staging.
- `main.ts` - the make.fun hand-in program: copies `game/` and
  `screenshots/` to the output directory and writes `dossier.json`.
- `serve.ts` - a tiny static server for local play.
- `screenshots/` - four staged shots of real gameplay (cover, menu, deep, win).
- `shots.json` - the screenshot names and the URLs that stage them.
- `vendor/makefun-game.ts` - the make.fun kit library, unchanged.

## Hand in

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts
```

Built for the [make.fun](https://make.fun) "best maze game" bounty. MIT
licensed; see `LICENSE`.
