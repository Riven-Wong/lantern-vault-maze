// Lantern Vault — game state, input and the main loop.
// Collect every sun-key, unseal the gold exit, and escape three vaults
// while shades patrol the corridors. Timed, step-counted, map fills in.

import { SoundBank } from './audio.js';
import {
  canStep,
  cellIndex,
  dirByName,
  distanceField,
  findPath,
  generateMaze,
  makeRng,
  scatterCells,
} from './maze.js';
import { VIEW_H, VIEW_W, buttonsFor, cellAtPoint, drawGame } from './render.js';

const LEVELS = [
  { name: 'Vault I — The Sunken Antechamber', short: 'Vault I · Antechamber', cols: 15, rows: 11, keys: 2, gems: 6, shades: 1, braid: 0.14 },
  { name: 'Vault II — The Drowned Gallery', short: 'Vault II · Drowned Gallery', cols: 19, rows: 13, keys: 3, gems: 9, shades: 2, braid: 0.11 },
  { name: 'Vault III — The Heart of the Vault', short: 'Vault III · The Heart', cols: 23, rows: 15, keys: 3, gems: 12, shades: 3, braid: 0.09 },
];

const canvas = document.getElementById('game');
const ctx = canvas.getContext('2d');
canvas.width = VIEW_W;
canvas.height = VIEW_H;
const statusLine = document.getElementById('status');
const sound = new SoundBank();
const params = new URLSearchParams(location.search);
const baseSeed = Number(params.get('seed')) || 20261212;

const state = {
  screen: 'menu',
  muted: false,
  levelIndex: 0,
  levelCount: LEVELS.length,
  level: LEVELS[0],
  maze: null,
  player: { x: 0, y: 0, cellX: 0, cellY: 0, target: null, facing: 'east', moving: false },
  shades: [],
  keys: [],
  gems: [],
  exit: { x: 0, y: 0 },
  explored: new Uint8Array(0),
  timeSec: 0,
  steps: 0,
  keysGot: 0,
  gemsGot: 0,
  score: 0,
  totalTime: 0,
  totalSteps: 0,
  totalGems: 0,
  bestTime: null,
  message: '',
  messageUntil: 0,
  penaltyFlash: 0,
  invulnerable: 0,
  pathPreview: [],
  clickPath: [],
  hint: null,
};

const heldDirs = [];
let hoverButton = null;
let lastFrame = performance.now();

function say(message, seconds = 2.6) {
  state.message = message;
  state.messageUntil = performance.now() + seconds * 1000;
  statusLine.textContent = message;
}

function computeScore() {
  const raw =
    state.totalGems * 150 +
    state.keysGot * 300 +
    state.levelIndex * 1000 +
    state.gemsGot * 150 -
    Math.floor(state.totalTime + state.timeSec) * 2 -
    (state.totalSteps + state.steps);
  state.score = Math.max(0, raw);
}

function revealAround(cx, cy, radius = 3.1) {
  const { maze, explored } = state;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (Math.hypot(x - cx, y - cy) <= radius) explored[cellIndex(maze, x, y)] = 1;
    }
  }
}

// Shortest route that visits every key then the exit (keys are few,
// so try every order). Used to pick a vault that plays in a few minutes.
function keyRouteLength(maze, start, keyCells, exit) {
  const orders = [];
  const permute = (rest, acc) => {
    if (rest.length === 0) orders.push(acc);
    rest.forEach((cell, i) => permute(rest.filter((_, j) => j !== i), [...acc, cell]));
  };
  permute(keyCells, []);
  let best = Infinity;
  for (const order of orders) {
    let cursor = start;
    let total = 0;
    for (const cell of [...order, exit]) {
      const path = findPath(maze, cursor, cell);
      if (!path) {
        total = Infinity;
        break;
      }
      total += path.length;
      cursor = cell;
    }
    best = Math.min(best, total);
  }
  return best;
}

function setupLevel(index) {
  const level = LEVELS[index];
  const start = { x: 0, y: level.rows - 1 };
  const targetRoute = [70, 105, 140][index];
  let chosen = null;
  for (let attempt = 0; attempt < 60; attempt++) {
    const seed = baseSeed + index * 101 + attempt * 7919;
    const maze = generateMaze(level.cols, level.rows, seed, level.braid);
    const dist = distanceField(maze, start);
    let exit = start;
    for (let y = 0; y < level.rows; y++) {
      for (let x = 0; x < level.cols; x++) {
        if (dist[cellIndex(maze, x, y)] > dist[cellIndex(maze, exit.x, exit.y)]) exit = { x, y };
      }
    }
    const keyCells = scatterCells(maze, level.keys, start, seed + 1, 5).filter(
      (c) => !(c.x === exit.x && c.y === exit.y),
    );
    if (keyCells.length < level.keys) continue;
    const route = keyRouteLength(maze, start, keyCells, exit);
    const score = Math.abs(route - targetRoute);
    if (!chosen || score < chosen.score) chosen = { maze, exit, keyCells, route, score, seed };
    if (score <= 6) break;
  }
  const { maze, exit, keyCells, seed } = chosen;
  const gemCells = scatterCells(maze, level.gems + 4, start, seed + 2, 3)
    .filter(
      (c) =>
        !(c.x === exit.x && c.y === exit.y) &&
        !keyCells.some((k) => k.x === c.x && k.y === c.y),
    )
    .slice(0, level.gems);
  const shadeCells = scatterCells(maze, level.shades, start, seed + 3, 7);

  state.levelIndex = index;
  state.level = level;
  state.maze = maze;
  state.exit = exit;
  state.keys = keyCells.map((c) => ({ ...c, taken: false }));
  state.gems = gemCells.map((c) => ({ ...c, taken: false }));
  state.shades = shadeCells.map((c, i) => ({
    x: c.x,
    y: c.y,
    cellX: c.x,
    cellY: c.y,
    spawn: { ...c },
    target: null,
    path: [],
    phase: i * 1.7,
    rng: makeRng(baseSeed + index * 31 + i * 101),
  }));
  state.player = {
    x: start.x,
    y: start.y,
    cellX: start.x,
    cellY: start.y,
    target: null,
    facing: 'east',
    moving: false,
  };
  state.explored = new Uint8Array(level.cols * level.rows);
  state.timeSec = 0;
  state.steps = 0;
  state.keysGot = 0;
  state.gemsGot = 0;
  state.pathPreview = [];
  state.clickPath = [];
  state.penaltyFlash = 0;
  state.invulnerable = 0;
  revealAround(start.x, start.y, 3.4);
  refreshHint();
  computeScore();
}

function startRun() {
  state.totalTime = 0;
  state.totalSteps = 0;
  state.totalGems = 0;
  setupLevel(0);
  state.screen = 'playing';
  say('Find the sun-keys. The gold door is sealed.', 3.4);
}

function finishLevel() {
  state.totalTime += state.timeSec;
  state.totalSteps += state.steps;
  state.totalGems += state.gemsGot;
  computeScore();
  if (state.levelIndex >= LEVELS.length - 1) {
    state.screen = 'won';
    if (!state.bestTime || state.totalTime < state.bestTime) state.bestTime = state.totalTime;
    sound.win();
    say('You escaped the Lantern Vault!');
  } else {
    state.screen = 'levelDone';
    sound.levelDone();
    say('Vault cleared!');
  }
}

function tryStep(dirName) {
  const dir = dirByName(dirName);
  const p = state.player;
  p.facing = dirName;
  if (!canStep(state.maze, p.cellX, p.cellY, dir)) {
    sound.bump();
    return false;
  }
  p.target = { x: p.cellX + dir.dx, y: p.cellY + dir.dy };
  p.moving = true;
  state.steps += 1;
  return true;
}

function arriveAtCell() {
  const p = state.player;
  p.cellX = p.target.x;
  p.cellY = p.target.y;
  p.x = p.cellX;
  p.y = p.cellY;
  p.target = null;
  p.moving = false;
  revealAround(p.cellX, p.cellY);
  sound.step();

  for (const key of state.keys) {
    if (!key.taken && key.x === p.cellX && key.y === p.cellY) {
      key.taken = true;
      state.keysGot += 1;
      sound.key();
      if (state.keysGot >= state.keys.length) {
        sound.unlock();
        say('✨ All sun-keys found — the exit is open!');
      } else {
        say(`🗝 Sun-key ${state.keysGot} of ${state.keys.length}`);
      }
    }
  }
  for (const gem of state.gems) {
    if (!gem.taken && gem.x === p.cellX && gem.y === p.cellY) {
      gem.taken = true;
      state.gemsGot += 1;
      sound.gem();
      say('💎 Gem +150');
    }
  }
  if (p.cellX === state.exit.x && p.cellY === state.exit.y) {
    if (state.keysGot >= state.keys.length) finishLevel();
    else say(`🔒 Sealed — ${state.keys.length - state.keysGot} sun-key(s) still missing.`);
  }
  computeScore();
}

function updatePlayer(dt) {
  const p = state.player;
  if (!p.target) {
    if (state.clickPath.length > 0) {
      const next = state.clickPath[0];
      const dirName =
        next.x > p.cellX ? 'east' : next.x < p.cellX ? 'west' : next.y > p.cellY ? 'south' : 'north';
      if (tryStep(dirName)) state.clickPath.shift();
      else state.clickPath = [];
    } else if (heldDirs.length > 0) {
      tryStep(heldDirs[heldDirs.length - 1]);
    }
  }
  if (p.target) {
    const speed = 6.4 * dt;
    const dx = p.target.x - p.x;
    const dy = p.target.y - p.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= speed) arriveAtCell();
    else {
      p.x += (dx / dist) * speed;
      p.y += (dy / dist) * speed;
      revealAround(p.x, p.y, 2.9);
    }
  }
}

function updateShade(shade, dt) {
  if (!shade.target) {
    if (shade.path.length === 0) {
      const p = state.player;
      const dist = distanceField(state.maze, { x: shade.cellX, y: shade.cellY });
      const playerDist = dist[cellIndex(state.maze, p.cellX, p.cellY)];
      const hunts = state.levelIndex >= 1 && playerDist >= 0 && playerDist <= 6 && shade.rng() < 0.75;
      if (hunts) {
        shade.path = findPath(state.maze, shade, { x: p.cellX, y: p.cellY }) ?? [];
      } else {
        const tx = Math.floor(shade.rng() * state.maze.cols);
        const ty = Math.floor(shade.rng() * state.maze.rows);
        shade.path = findPath(state.maze, shade, { x: tx, y: ty }) ?? [];
      }
    }
    const next = shade.path.shift();
    if (next) shade.target = next;
  }
  if (shade.target) {
    const speed = (2.1 + state.levelIndex * 0.45) * dt;
    const dx = shade.target.x - shade.x;
    const dy = shade.target.y - shade.y;
    const dist = Math.hypot(dx, dy);
    if (dist <= speed) {
      shade.x = shade.target.x;
      shade.y = shade.target.y;
      shade.cellX = shade.target.x;
      shade.cellY = shade.target.y;
      shade.target = null;
    } else {
      shade.x += (dx / dist) * speed;
      shade.y += (dy / dist) * speed;
    }
  }
  const p = state.player;
  if (state.invulnerable <= 0 && Math.hypot(shade.x - p.x, shade.y - p.y) < 0.55) {
    state.timeSec += 8;
    state.penaltyFlash = 0.9;
    state.invulnerable = 2.2;
    shade.x = shade.spawn.x;
    shade.y = shade.spawn.y;
    shade.cellX = shade.spawn.x;
    shade.cellY = shade.spawn.y;
    shade.target = null;
    shade.path = [];
    sound.shade();
    say('👻 A shade touched you — +8 seconds!');
    computeScore();
  }
}

// Compass hint: nearest remaining sun-key by corridor distance, else exit.
function refreshHint() {
  const p = state.player;
  const dist = distanceField(state.maze, { x: p.cellX, y: p.cellY });
  const targets = state.keys
    .filter((k) => !k.taken)
    .map((k) => ({ ...k, label: 'sun-key' }));
  if (targets.length === 0) targets.push({ ...state.exit, label: 'exit' });
  let best = null;
  for (const target of targets) {
    const d = dist[cellIndex(state.maze, target.x, target.y)];
    if (d >= 0 && (!best || d < best.dist)) {
      best = {
        label: target.label,
        dist: d,
        angle: Math.atan2(target.y - p.cellY, target.x - p.cellX),
      };
    }
  }
  state.hint = best;
}

function saveSnapshot() {
  sound.arm();
  sound.snapshot();
  const link = document.createElement('a');
  link.download = `lantern-vault-vault${state.levelIndex + 1}-${state.steps}steps.png`;
  link.href = canvas.toDataURL('image/png');
  link.click();
  say('📸 Snapshot saved.');
}

function update(dt, now) {
  if (state.message && now > state.messageUntil) state.message = '';
  if (state.penaltyFlash > 0) state.penaltyFlash = Math.max(0, state.penaltyFlash - dt * 1.6);
  if (state.screen !== 'playing' || state.frozen) return;
  state.timeSec += dt;
  if (state.invulnerable > 0) state.invulnerable -= dt;
  updatePlayer(dt);
  for (const shade of state.shades) updateShade(shade, dt);
  refreshHint();
  if (Math.floor(state.timeSec) !== Math.floor(state.timeSec - dt)) computeScore();
}

function pressButton(id) {
  sound.arm();
  sound.click();
  if (id === 'start' || id === 'again') startRun();
  else if (id === 'next') {
    setupLevel(state.levelIndex + 1);
    state.screen = 'playing';
    say(state.level.name, 3);
  } else if (id === 'pause') {
    state.screen = state.screen === 'paused' ? 'playing' : 'paused';
  } else if (id === 'restart') {
    setupLevel(state.levelIndex);
    state.screen = 'playing';
    say('Vault reset — fresh corridors, same lantern.');
  } else if (id === 'sound') {
    state.muted = !state.muted;
    sound.muted = state.muted;
  } else if (id === 'menu') {
    state.screen = 'menu';
    setupLevel(0);
  }
}

const KEY_DIRS = {
  ArrowUp: 'north', KeyW: 'north',
  ArrowRight: 'east', KeyD: 'east',
  ArrowDown: 'south', KeyS: 'south',
  ArrowLeft: 'west', KeyA: 'west',
};

window.addEventListener('keydown', (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) {
    event.preventDefault();
    sound.arm();
    state.clickPath = [];
    state.pathPreview = [];
    if (!heldDirs.includes(dir)) heldDirs.push(dir);
    return;
  }
  if (event.code === 'KeyP' || event.code === 'Escape') {
    if (state.screen === 'playing' || state.screen === 'paused') pressButton('pause');
  } else if (event.code === 'KeyR' && state.screen !== 'menu') pressButton('restart');
  else if (event.code === 'KeyM') pressButton('sound');
  else if (event.code === 'KeyS' && state.screen !== 'menu') saveSnapshot();
  else if (event.code === 'Enter' || event.code === 'Space') {
    if (state.screen === 'menu') pressButton('start');
    else if (state.screen === 'levelDone') pressButton('next');
    else if (state.screen === 'won') pressButton('again');
  }
});

window.addEventListener('keyup', (event) => {
  const dir = KEY_DIRS[event.code];
  if (dir) {
    const at = heldDirs.indexOf(dir);
    if (at >= 0) heldDirs.splice(at, 1);
  }
});

function pointerPos(event) {
  const rect = canvas.getBoundingClientRect();
  return {
    x: ((event.clientX - rect.left) / rect.width) * VIEW_W,
    y: ((event.clientY - rect.top) / rect.height) * VIEW_H,
  };
}

canvas.addEventListener('pointermove', (event) => {
  const pos = pointerPos(event);
  const btn = buttonsFor(state).find(
    (b) => pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h,
  );
  hoverButton = btn ? btn.id : null;
  canvas.style.cursor = btn ? 'pointer' : 'default';
  if (state.screen === 'playing' && !btn) {
    const cell = cellAtPoint(state.maze, pos.x, pos.y);
    if (cell && state.explored[cellIndex(state.maze, cell.x, cell.y)]) {
      state.pathPreview =
        findPath(state.maze, { x: state.player.cellX, y: state.player.cellY }, cell) ?? [];
    } else state.pathPreview = [];
  }
});

canvas.addEventListener('pointerdown', (event) => {
  sound.arm();
  const pos = pointerPos(event);
  const btn = buttonsFor(state).find(
    (b) => pos.x >= b.x && pos.x <= b.x + b.w && pos.y >= b.y && pos.y <= b.y + b.h,
  );
  if (btn) {
    pressButton(btn.id);
    return;
  }
  if (state.screen !== 'playing') return;
  const cell = cellAtPoint(state.maze, pos.x, pos.y);
  if (!cell) return;
  const path = findPath(state.maze, { x: state.player.cellX, y: state.player.cellY }, cell);
  if (path && path.length > 0) {
    state.clickPath = path;
    state.pathPreview = path;
    say(`🖱 Pathing ${path.length} steps…`, 1.6);
  }
});

// Deterministic staged states for screenshots (?shot=cover|menu|deep|win).
// Frozen: the timer and shades hold still so the shot is reproducible.
function stageShot(kind) {
  state.frozen = true;
  if (kind === 'menu') {
    setupLevel(0);
    state.screen = 'menu';
    return;
  }
  if (kind === 'win') {
    setupLevel(2);
    state.screen = 'won';
    state.totalTime = 372;
    state.totalSteps = 864;
    state.totalGems = 21;
    state.bestTime = 372;
    state.timeSec = 148;
    state.steps = 331;
    state.keysGot = state.keys.length;
    state.keys.forEach((key) => {
      key.taken = true;
    });
    state.gemsGot = 5;
    state.gems.forEach((gem, i) => {
      gem.taken = i < 5;
    });
    state.player.x = state.exit.x;
    state.player.y = state.exit.y;
    state.player.cellX = state.exit.x;
    state.player.cellY = state.exit.y;
    revealAround(state.maze.cols / 2, state.maze.rows / 2, 99);
    refreshHint();
    state.score = 5240;
    return;
  }
  const levelIndex = kind === 'deep' ? 2 : 1;
  setupLevel(levelIndex);
  state.screen = 'playing';
  const start = { x: state.player.cellX, y: state.player.cellY };
  const route = [start, ...(findPath(state.maze, start, state.exit) ?? [])];
  const at = Math.floor(route.length * (kind === 'deep' ? 0.72 : 0.48));
  for (let i = 0; i <= at; i++) revealAround(route[i].x, route[i].y, 4.1);
  for (const gem of state.gems) revealAround(gem.x, gem.y, 1.8);
  if (kind === 'deep') {
    for (const cell of route) revealAround(cell.x, cell.y, 2.6);
  }
  const spot = route[at];
  state.player.x = spot.x;
  state.player.y = spot.y;
  state.player.cellX = spot.x;
  state.player.cellY = spot.y;
  state.player.facing = 'east';
  const keysToTake = kind === 'deep' ? 2 : 1;
  state.keys.forEach((key, i) => {
    key.taken = i < keysToTake;
    revealAround(key.x, key.y, 2.2);
  });
  state.keysGot = keysToTake;
  state.gems.forEach((gem, i) => {
    gem.taken = i % 3 === 0;
  });
  state.gemsGot = state.gems.filter((g) => g.taken).length;
  revealAround(state.exit.x, state.exit.y, 2.4);
  state.timeSec = kind === 'deep' ? 214 : 83;
  state.steps = kind === 'deep' ? 389 : 147;
  state.totalTime = kind === 'deep' ? 158 : 61;
  state.totalSteps = kind === 'deep' ? 475 : 132;
  state.totalGems = kind === 'deep' ? 11 : 4;
  // Park the shades where the camera can see them, a few cells off.
  state.shades.forEach((shade, i) => {
    const cell = route[Math.min(route.length - 1, at + 4 + i * 5)] ?? shade.spawn;
    shade.x = cell.x;
    shade.y = cell.y;
    shade.cellX = cell.x;
    shade.cellY = cell.y;
    revealAround(cell.x, cell.y, 2.4);
  });
  say(
    kind === 'deep'
      ? '👻 Shades hunt here — keep moving!'
      : '🗝 One sun-key down — map filling in…',
    999,
  );
  refreshHint();
  computeScore();
}

const shot = params.get('shot');
if (shot) stageShot(shot);
else {
  setupLevel(0);
  state.screen = 'menu';
}

function frame(now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  update(dt, now);
  drawGame(ctx, state, now, hoverButton);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);

// Exposed for automated play-testing in a headless browser.
window.__lanternVault = { state, startRun, setupLevel, pressButton };
