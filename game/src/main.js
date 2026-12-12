// Lantern Vault game state, input, shades, screens and screenshot staging.
// Rendering lives in render.js, maze maths in maze.js, sound in audio.js.

import {
  DIRS, makeRng, buildVaultLayout, bfsDistances, bfsPath, openNeighbours,
  cellX, cellY, cellIndex, canStep,
} from './maze.js';
import { createSoundBank } from './audio.js';
import { VIEW, boardGeometry, layoutButtons, buttonKey, drawScene, formatTime } from './render.js';

const LEVELS = [
  { name: 'Vault I - The Gatehouse', width: 15, height: 11, keyCount: 2, gemCount: 6, shadeCount: 1, loopChance: 0.10, targetSteps: 70, shadeSpeed: 2.1, hunts: false },
  { name: 'Vault II - The Sunken Gallery', width: 19, height: 13, keyCount: 3, gemCount: 9, shadeCount: 2, loopChance: 0.08, targetSteps: 105, shadeSpeed: 2.5, hunts: true },
  { name: 'Vault III - The Deep Vault', width: 23, height: 15, keyCount: 3, gemCount: 12, shadeCount: 3, loopChance: 0.07, targetSteps: 140, shadeSpeed: 2.9, hunts: true },
];
const PLAYER_SPEED = 6.2; // cells per second
const SHADE_TOUCH_PENALTY = 8; // seconds added to the clock
const BEST_KEY = 'lantern-vault-best';

// Best score persists locally; storage may be unavailable (private mode,
// file URLs), and the game must never care.
function readBestScore() {
  try { return Number(window.localStorage.getItem(BEST_KEY) || 0); }
  catch { return 0; }
}
function writeBestScore(value) {
  try { window.localStorage.setItem(BEST_KEY, String(value)); }
  catch { /* the vault keeps no records tonight */ }
}

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
const statusLine = document.getElementById('status');
const sound = createSoundBank();
const params = new URLSearchParams(window.location.search);
const seed = Number.parseInt(params.get('seed') || '20261212', 10) || 20261212;
const shot = params.get('shot');

const state = {
  screen: 'menu', levelIndex: 0, levelCount: LEVELS.length, levelName: LEVELS[0].name,
  maze: null, start: 0, exit: 0, keys: [], gems: [], shades: [],
  player: { x: 0, y: 0, cell: 0, dirX: 1, dirY: 0, moving: false },
  explored: new Set(), seenExit: false,
  elapsed: 0, steps: 0, score: 0, keysGot: 0, gemsGot: 0,
  goalLine: '', compassLine: '', message: '',
  hoverPath: null, flash: 0, invuln: 0, animTime: 0, frozen: false,
  totals: { time: 0, steps: 0, gems: 0, gemsTotal: 0, score: 0 },
  best: readBestScore(),
  soundOn: true, seed,
};

let heldDirs = [];        // stack of held movement directions, latest first
let clickPath = [];       // remaining cells from a mouse-click route
let playerTarget = null;  // cell the player is gliding toward
let banked = { time: 0, steps: 0, gems: 0, gemsTotal: 0, score: 0 }; // finished vaults
let levelScoreBase = 0;   // score carried into this vault
let bumpCooldown = 0;
let hoverButtonKey = null;
let rng = makeRng(seed);

function announce(text) { statusLine.textContent = text; }
function say(text) { state.message = text; announce(text); }

// ---------- level setup ----------
function startLevel(index, keepBanked) {
  const spec = LEVELS[index];
  const layout = buildVaultLayout(spec, seed + index * 100003);
  state.levelIndex = index;
  state.levelName = spec.name;
  state.maze = layout.maze;
  state.start = layout.start;
  state.exit = layout.exit;
  state.keys = layout.keys.map((i) => ({ i, taken: false, seen: false }));
  state.gems = layout.gems.map((i) => ({ i, taken: false }));
  state.shades = layout.shadeSpawns.map((spawn) => ({
    x: cellX(layout.maze, spawn), y: cellY(layout.maze, spawn),
    cell: spawn, spawn, target: null, from: spawn, hunting: false,
  }));
  state.player = {
    x: cellX(layout.maze, layout.start), y: cellY(layout.maze, layout.start),
    cell: layout.start, dirX: 1, dirY: 0, moving: false,
  };
  state.explored = new Set();
  state.seenExit = false;
  state.elapsed = 0;
  state.steps = 0;
  state.keysGot = 0;
  state.gemsGot = 0;
  state.hoverPath = null;
  state.flash = 0;
  state.invuln = 0;
  heldDirs = [];
  clickPath = [];
  playerTarget = null;
  if (!keepBanked) {
    banked = { time: 0, steps: 0, gems: 0, gemsTotal: 0, score: 0 };
    levelScoreBase = 0;
  }
  revealAround(layout.start);
  refreshHud();
  say(index === 0
    ? 'The lantern is lit. Find the sun-keys, then the golden door.'
    : spec.name + '. The dark is deeper here.');
}

function revealRadius(cell, radius) {
  const dist = bfsDistances(state.maze, cell);
  for (let i = 0; i < dist.length; i++) {
    if (dist[i] >= 0 && dist[i] <= radius) state.explored.add(i);
  }
  for (const key of state.keys) if (state.explored.has(key.i)) key.seen = true;
  if (state.explored.has(state.exit)) state.seenExit = true;
}

function revealAround(cell) {
  // Lantern light spills three corridors deep; the map remembers it.
  revealRadius(cell, 3);
}

function computeScore() {
  const earned = state.keysGot * 150 + state.gemsGot * 50;
  const spent = Math.floor(state.elapsed) * 2 + state.steps;
  return Math.max(0, levelScoreBase + earned - spent);
}

function compassText() {
  const from = state.player.cell;
  const dist = bfsDistances(state.maze, from);
  let target = null, label = '';
  for (const key of state.keys) {
    if (key.taken) continue;
    if (target === null || dist[key.i] < dist[target]) { target = key.i; label = 'sun-key'; }
  }
  if (target === null) { target = state.exit; label = 'exit'; }
  const path = bfsPath(state.maze, from, target);
  if (!path || path.length < 2) return 'Compass: ' + label + ' is right here.';
  const next = path[1];
  const dx = cellX(state.maze, next) - cellX(state.maze, from);
  const dy = cellY(state.maze, next) - cellY(state.maze, from);
  const arrow = dy < 0 ? '↑' : dy > 0 ? '↓' : dx > 0 ? '→' : '←';
  // One short line that always fits the 304px sidebar.
  return 'Compass: ' + label + ' ' + (path.length - 1) + ' corridors ' + arrow;
}

function refreshHud() {
  state.score = computeScore();
  const left = state.keys.length - state.keysGot;
  state.goalLine = left > 0
    ? 'Goal: gather ' + left + ' more sun-key' + (left === 1 ? '' : 's') + ', then reach the golden door.'
    : 'Goal: the door is open - reach the golden exit.';
  state.compassLine = compassText();
}

// ---------- movement ----------
function tryStep(dir) {
  const px = Math.round(state.player.x), py = Math.round(state.player.y);
  if (!canStep(state.maze, px, py, dir)) {
    if (bumpCooldown <= 0) { sound.bump(); bumpCooldown = 0.35; }
    return false;
  }
  playerTarget = cellIndex(state.maze, px + dir.dx, py + dir.dy);
  state.player.dirX = dir.dx;
  state.player.dirY = dir.dy;
  return true;
}

function onEnterCell(cell) {
  state.player.cell = cell;
  state.steps++;
  sound.step();
  revealAround(cell);
  for (const gem of state.gems) {
    if (!gem.taken && gem.i === cell) {
      gem.taken = true;
      state.gemsGot++;
      sound.gem();
      say('A gem for the satchel. +50.');
    }
  }
  for (const key of state.keys) {
    if (!key.taken && key.i === cell) {
      key.taken = true;
      key.seen = true;
      state.keysGot++;
      const left = state.keys.length - state.keysGot;
      if (left === 0) {
        sound.unlockDoor();
        say('The last sun-key turns. Somewhere, the golden door swings open.');
      } else {
        sound.key();
        say('Sun-key claimed. ' + left + ' still hidden in the dark.');
      }
    }
  }
  if (cell === state.exit) {
    if (state.keysGot >= state.keys.length) { clearLevel(); return; }
    sound.denied();
    say('Sealed. The door wants ' + (state.keys.length - state.keysGot) + ' more sun-key(s).');
  }
  refreshHud();
}

function updatePlayer(dt) {
  const p = state.player;
  if (playerTarget === null) {
    if (clickPath.length > 0) {
      const next = clickPath.shift();
      const dx = cellX(state.maze, next) - Math.round(p.x);
      const dy = cellY(state.maze, next) - Math.round(p.y);
      const dir = DIRS.find((d) => d.dx === dx && d.dy === dy);
      if (!dir || !tryStep(dir)) clickPath = [];
    } else if (heldDirs.length > 0) {
      tryStep(heldDirs[0]);
    }
  }
  p.moving = playerTarget !== null;
  if (playerTarget === null) return;
  const tx = cellX(state.maze, playerTarget), ty = cellY(state.maze, playerTarget);
  const dx = tx - p.x, dy = ty - p.y;
  const dist = Math.hypot(dx, dy);
  const stride = PLAYER_SPEED * dt;
  if (dist <= stride) {
    p.x = tx; p.y = ty;
    const arrived = playerTarget;
    playerTarget = null;
    onEnterCell(arrived);
  } else {
    p.x += (dx / dist) * stride;
    p.y += (dy / dist) * stride;
  }
}

// ---------- shades ----------
function shadeChooseNext(shade) {
  const spec = LEVELS[state.levelIndex];
  const distToPlayer = bfsDistances(state.maze, shade.cell)[state.player.cell];
  shade.hunting = spec.hunts && distToPlayer >= 0 && distToPlayer <= 7;
  if (shade.hunting) {
    const path = bfsPath(state.maze, shade.cell, state.player.cell);
    if (path && path.length > 1) { shade.target = path[1]; return; }
  }
  const options = openNeighbours(state.maze, shade.cell)
    .filter((n) => n.i !== shade.from);
  const pool = options.length > 0 ? options : openNeighbours(state.maze, shade.cell);
  if (pool.length === 0) { shade.target = null; return; }
  shade.target = pool[Math.floor(rng() * pool.length)].i;
}

function updateShades(dt) {
  const spec = LEVELS[state.levelIndex];
  for (const shade of state.shades) {
    if (shade.target === null) shadeChooseNext(shade);
    if (shade.target === null) continue;
    const tx = cellX(state.maze, shade.target), ty = cellY(state.maze, shade.target);
    const dx = tx - shade.x, dy = ty - shade.y;
    const dist = Math.hypot(dx, dy);
    const stride = spec.shadeSpeed * dt;
    if (dist <= stride) {
      shade.from = shade.cell;
      shade.cell = shade.target;
      shade.x = tx; shade.y = ty;
      shade.target = null;
    } else {
      shade.x += (dx / dist) * stride;
      shade.y += (dy / dist) * stride;
    }
    // A touch: time penalty, flash, shade banished to its spawn.
    const touch = Math.hypot(shade.x - state.player.x, shade.y - state.player.y);
    if (touch < 0.55 && state.invuln <= 0 && state.screen === 'playing') {
      state.elapsed += SHADE_TOUCH_PENALTY;
      state.flash = 1;
      state.invuln = 2;
      sound.shadeSting();
      shade.cell = shade.spawn;
      shade.from = shade.spawn;
      shade.target = null;
      shade.x = cellX(state.maze, shade.spawn);
      shade.y = cellY(state.maze, shade.spawn);
      say('A shade brushes past - the cold costs you ' + SHADE_TOUCH_PENALTY + ' seconds.');
      refreshHud();
    }
  }
}

// ---------- flow ----------
function clearLevel() {
  banked.time += state.elapsed;
  banked.steps += state.steps;
  banked.gems += state.gemsGot;
  banked.gemsTotal += state.gems.length;
  banked.score = computeScore();
  clickPath = [];
  heldDirs = [];
  if (state.levelIndex >= LEVELS.length - 1) {
    state.totals = { ...banked };
    state.screen = 'won';
    sound.win();
    if (state.totals.score > state.best) {
      state.best = state.totals.score;
      writeBestScore(state.best);
    }
    say('Escaped in ' + formatTime(state.totals.time) + ' with score ' + state.totals.score + '.');
  } else {
    state.screen = 'cleared';
    sound.levelClear();
    say('Vault cleared. Score ' + banked.score + '.');
  }
}

function beginRun() {
  rng = makeRng(seed * 31 + 7);
  startLevel(0, false);
  state.screen = 'playing';
  sound.click();
}

function nextLevel() {
  levelScoreBase = banked.score;
  startLevel(state.levelIndex + 1, true);
  state.screen = 'playing';
  sound.click();
}

function restartVault() {
  const index = state.levelIndex;
  startLevel(index, index > 0);
  if (index > 0) levelScoreBase = banked.score;
  state.screen = 'playing';
  sound.click();
  say('Back to the vault entrance. The lantern is relit.');
}

function toMenu() {
  startLevel(0, false);
  state.screen = 'menu';
  sound.click();
}

function togglePause() {
  if (state.screen === 'playing') { state.screen = 'paused'; sound.click(); }
  else if (state.screen === 'paused') { state.screen = 'playing'; sound.click(); }
}

function toggleSound() {
  state.soundOn = sound.toggle();
  if (state.soundOn) sound.click();
  announce('Sound ' + (state.soundOn ? 'on' : 'off') + '.');
}

function pressButton(id) {
  sound.unlock();
  if (id === 'start' || id === 'again') beginRun();
  else if (id === 'next') nextLevel();
  else if (id === 'pause' || id === 'resume') togglePause();
  else if (id === 'restart') { if (state.screen !== 'menu') restartVault(); }
  else if (id === 'sound') toggleSound();
  else if (id === 'menu') toMenu();
}

// ---------- input ----------
const KEY_DIRS = {
  KeyW: DIRS[0], ArrowUp: DIRS[0],
  KeyD: DIRS[1], ArrowRight: DIRS[1],
  KeyS: DIRS[2], ArrowDown: DIRS[2],
  KeyA: DIRS[3], ArrowLeft: DIRS[3],
};

window.addEventListener('keydown', (event) => {
  if (event.repeat && !KEY_DIRS[event.code]) return;
  sound.unlock();
  // Plain S walks south (WASD); Shift+S is the snapshot key.
  if (event.code === 'KeyS' && event.shiftKey) { saveSnapshot(); return; }
  const dir = KEY_DIRS[event.code];
  if (dir) {
    event.preventDefault();
    if (state.screen === 'playing') {
      clickPath = [];
      heldDirs = [dir, ...heldDirs.filter((d) => d !== dir)];
    }
    return;
  }
  switch (event.code) {
    case 'KeyP': case 'Escape': togglePause(); break;
    case 'KeyR': if (state.screen !== 'menu') restartVault(); break;
    case 'KeyM': toggleSound(); break;
    case 'Enter': case 'Space':
      event.preventDefault();
      if (state.screen === 'menu' || state.screen === 'won') beginRun();
      else if (state.screen === 'cleared') nextLevel();
      else if (state.screen === 'paused') togglePause();
      break;
    default: break;
  }
});
window.addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) heldDirs = heldDirs.filter((d) => d !== dir);
});

function canvasPoint(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: (event.clientX - rect.left) * (VIEW.width / rect.width),
    y: (event.clientY - rect.top) * (VIEW.height / rect.height),
  };
}

function cellAtPoint(point) {
  const geo = boardGeometry(state.maze);
  const cx = Math.floor((point.x - geo.x) / geo.cell);
  const cy = Math.floor((point.y - geo.y) / geo.cell);
  if (cx < 0 || cy < 0 || cx >= state.maze.width || cy >= state.maze.height) return null;
  return cellIndex(state.maze, cx, cy);
}

canvas.addEventListener('mousemove', (event) => {
  const point = canvasPoint(event);
  const hit = layoutButtons(state).find((b) =>
    point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h);
  hoverButtonKey = hit ? buttonKey(hit) : null;
  canvas.style.cursor = hit ? 'pointer' : 'default';
  if (state.screen !== 'playing' || point.x >= VIEW.sideX) { state.hoverPath = null; return; }
  const cell = cellAtPoint(point);
  state.hoverPath = cell === null ? null : bfsPath(state.maze, state.player.cell, cell);
});

canvas.addEventListener('click', (event) => {
  sound.unlock();
  const point = canvasPoint(event);
  const buttons = layoutButtons(state);
  // Overlay buttons win over sidebar buttons when both are on screen.
  const ordered = [...buttons.filter((b) => b.x < VIEW.sideX), ...buttons.filter((b) => b.x >= VIEW.sideX)];
  const hit = ordered.find((b) =>
    point.x >= b.x && point.x <= b.x + b.w && point.y >= b.y && point.y <= b.y + b.h);
  if (hit) { pressButton(hit.id); return; }
  if (state.screen !== 'playing') return;
  const cell = cellAtPoint(point);
  if (cell === null) return;
  const path = bfsPath(state.maze, state.player.cell, cell);
  if (path && path.length > 1) {
    clickPath = path.slice(1);
    heldDirs = [];
    sound.click();
  }
});

function saveSnapshot() {
  const link = document.createElement('a');
  link.download = 'lantern-vault.png';
  link.href = canvas.toDataURL('image/png');
  link.click();
  announce('Snapshot saved.');
}

// ---------- screenshot staging (?shot=cover|menu|deep|win&seed=N) ----------
// Frozen, deterministic tableaux of real gameplay states for the dossier.
function stageAlongRoute(levelIndex, keysWanted, extraFraction, gemsWanted = 0) {
  startLevel(levelIndex, levelIndex > 0);
  if (levelIndex > 0) levelScoreBase = [0, 420, 980][levelIndex];
  // Walk the true route: nearest key each time, then the exit.
  const route = [state.start];
  const remaining = state.keys.map((k) => k.i);
  let at = state.start;
  while (remaining.length > 0) {
    const dist = bfsDistances(state.maze, at);
    remaining.sort((a, b) => dist[a] - dist[b]);
    const nextKey = remaining.shift();
    route.push(...bfsPath(state.maze, at, nextKey).slice(1));
    at = nextKey;
  }
  route.push(...bfsPath(state.maze, at, state.exit).slice(1));
  // Stop partway: after `keysWanted` keys, plus a slice of the next leg.
  let keysSeen = 0, stopAt = route.length - 1;
  for (let n = 0; n < route.length; n++) {
    if (state.keys.some((k) => k.i === route[n])) keysSeen++;
    if (keysSeen === keysWanted) {
      const leg = Math.floor((route.length - n) * extraFraction);
      stopAt = Math.min(route.length - 2, n + Math.max(4, leg));
      break;
    }
  }
  for (let n = 1; n <= stopAt; n++) {
    const cell = route[n];
    state.player.cell = cell;
    state.player.x = cellX(state.maze, cell);
    state.player.y = cellY(state.maze, cell);
    state.steps++;
    revealAround(cell);
    for (const gem of state.gems) {
      if (!gem.taken && gem.i === cell) { gem.taken = true; state.gemsGot++; }
    }
    for (const key of state.keys) {
      if (!key.taken && key.i === cell) { key.taken = true; key.seen = true; state.keysGot++; }
    }
  }
  const ahead = route[Math.min(route.length - 1, stopAt + 1)];
  state.player.dirX = Math.sign(cellX(state.maze, ahead) - state.player.x) || 1;
  state.player.dirY = Math.sign(cellY(state.maze, ahead) - state.player.y);
  state.elapsed = state.steps * 0.46 + state.levelIndex * 37;
  // Screenshot staging only: reveal a wider radius along the walked
  // route and around every key, the exit and the shades, so the board
  // and minimap look substantially explored instead of mostly black.
  // Unexplored cells keep their faint silhouette. Deterministic: the
  // route, radii and gem picks all derive from the seed alone.
  for (let n = 0; n <= stopAt; n += 2) revealRadius(route[n], 8);
  revealRadius(route[stopAt], 8);
  for (const key of state.keys) revealRadius(key.i, 6);
  revealRadius(state.exit, 6);
  for (const shade of state.shades) revealRadius(shade.cell, 6);
  state.seenExit = true; // the golden door glows through the dark
  for (const key of state.keys) if (!key.taken) key.seen = true;
  // A few gems already in the satchel: nearest untaken ones first.
  if (gemsWanted > state.gemsGot) {
    const dist = bfsDistances(state.maze, state.player.cell);
    const nearest = state.gems
      .filter((gem) => !gem.taken)
      .sort((a, b) => dist[a.i] - dist[b.i]);
    for (const gem of nearest) {
      if (state.gemsGot >= gemsWanted) break;
      gem.taken = true;
      state.gemsGot++;
      revealRadius(gem.i, 3);
    }
  }
  refreshHud();
}

function stageShot(name) {
  state.frozen = true;
  state.animTime = 1.35; // a flattering, fixed lantern flicker
  if (name === 'menu') {
    startLevel(0, false);
    state.screen = 'menu';
  } else if (name === 'cover') {
    stageAlongRoute(1, 1, 0.34, 4);
    state.screen = 'playing';
    say('One sun-key claimed. Two still hide in the gallery dark.');
  } else if (name === 'deep') {
    stageAlongRoute(2, 2, 0.3, 5);
    state.screen = 'playing';
    say('Deep in the third vault - the shades are hunting now.');
  } else if (name === 'win') {
    stageAlongRoute(2, 3, 0.9);
    // Finish the run on paper so sidebar and overlay tell the same story.
    for (const key of state.keys) { key.taken = true; key.seen = true; }
    state.keysGot = state.keys.length;
    state.gemsGot = Math.min(state.gems.length, state.gemsGot + 4);
    state.gems.forEach((gem, n) => { gem.taken = n < state.gemsGot; });
    state.steps += 18;
    state.elapsed += 41;
    state.player.cell = state.exit;
    state.player.x = cellX(state.maze, state.exit);
    state.player.y = cellY(state.maze, state.exit);
    for (let i = 0; i < state.maze.width * state.maze.height; i++) {
      if ((i * 7) % 10 < 8) state.explored.add(i); // a well-mapped vault
    }
    refreshHud();
    state.totals = {
      time: state.elapsed, steps: state.steps,
      gems: state.gemsGot + 11, gemsTotal: 27, score: state.score,
    };
    state.screen = 'won';
    say('Escaped in ' + formatTime(state.totals.time) + ' with score ' + state.totals.score + '.');
  }
}

// ---------- main loop ----------
let lastStamp = performance.now();
function frame(stamp) {
  const dt = Math.min(0.05, (stamp - lastStamp) / 1000);
  lastStamp = stamp;
  if (!state.frozen) {
    state.animTime += dt;
    bumpCooldown = Math.max(0, bumpCooldown - dt);
    state.flash = Math.max(0, state.flash - dt * 1.6);
    state.invuln = Math.max(0, state.invuln - dt);
    if (state.screen === 'playing') {
      state.elapsed += dt;
      updatePlayer(dt);
      updateShades(dt);
      state.score = computeScore();
    }
  }
  drawScene(ctx, state, hoverButtonKey);
  window.requestAnimationFrame(frame);
}

if (shot) stageShot(shot);
else { startLevel(0, false); state.screen = 'menu'; }
announce('Lantern Vault. Press Enter or Start the descent to play.');
window.requestAnimationFrame(frame);
