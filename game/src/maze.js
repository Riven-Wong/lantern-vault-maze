// Maze generation and pathfinding for Lantern Vault.
// A maze is a grid of cells; each cell stores which of its four walls stand.

export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: 1, opposite: 4 },
  { name: 'east', dx: 1, dy: 0, wall: 2, opposite: 8 },
  { name: 'south', dx: 0, dy: 1, wall: 4, opposite: 1 },
  { name: 'west', dx: -1, dy: 0, wall: 8, opposite: 2 },
];

export function dirByName(name) {
  return DIRS.find((d) => d.name === name) ?? null;
}

// Small deterministic PRNG so a seed always builds the same vault.
export function makeRng(seed) {
  let state = (seed >>> 0) || 1;
  return function next() {
    state = (state + 0x6d2b79f5) >>> 0;
    let t = state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIndex(maze, x, y) {
  return y * maze.cols + x;
}

export function inside(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.cols && y < maze.rows;
}

export function openNeighbours(maze, x, y) {
  const walls = maze.walls[cellIndex(maze, x, y)];
  const out = [];
  for (const dir of DIRS) {
    if (walls & dir.wall) continue;
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (inside(maze, nx, ny)) out.push({ x: nx, y: ny, dir });
  }
  return out;
}

export function canStep(maze, x, y, dir) {
  if (!inside(maze, x + dir.dx, y + dir.dy)) return false;
  return (maze.walls[cellIndex(maze, x, y)] & dir.wall) === 0;
}

// Recursive-backtracker maze, then a few walls knocked through so the
// vault has loops: a wrong turn costs time, never a dead restart.
export function generateMaze(cols, rows, seed, braid = 0.12) {
  const rng = makeRng(seed);
  const walls = new Uint8Array(cols * rows).fill(15);
  const seen = new Uint8Array(cols * rows);
  const maze = { cols, rows, walls, seed };
  const stack = [{ x: 0, y: rows - 1 }];
  seen[cellIndex(maze, 0, rows - 1)] = 1;

  while (stack.length > 0) {
    const cell = stack[stack.length - 1];
    const options = [];
    for (const dir of DIRS) {
      const nx = cell.x + dir.dx;
      const ny = cell.y + dir.dy;
      if (inside(maze, nx, ny) && !seen[cellIndex(maze, nx, ny)]) {
        options.push({ dir, nx, ny });
      }
    }
    if (options.length === 0) {
      stack.pop();
      continue;
    }
    const pick = options[Math.floor(rng() * options.length)];
    walls[cellIndex(maze, cell.x, cell.y)] &= ~pick.dir.wall;
    walls[cellIndex(maze, pick.nx, pick.ny)] &= ~pick.dir.opposite;
    seen[cellIndex(maze, pick.nx, pick.ny)] = 1;
    stack.push({ x: pick.nx, y: pick.ny });
  }

  const knockThroughs = Math.floor(cols * rows * braid);
  for (let i = 0; i < knockThroughs; i++) {
    const x = Math.floor(rng() * cols);
    const y = Math.floor(rng() * rows);
    const dir = DIRS[Math.floor(rng() * DIRS.length)];
    const nx = x + dir.dx;
    const ny = y + dir.dy;
    if (!inside(maze, nx, ny)) continue;
    walls[cellIndex(maze, x, y)] &= ~dir.wall;
    walls[cellIndex(maze, nx, ny)] &= ~dir.opposite;
  }
  return maze;
}

// Breadth-first shortest path; returns the cells after `from`, or null.
export function findPath(maze, from, to) {
  if (from.x === to.x && from.y === to.y) return [];
  const prev = new Map();
  const queue = [{ x: from.x, y: from.y }];
  prev.set(cellIndex(maze, from.x, from.y), null);
  while (queue.length > 0) {
    const cell = queue.shift();
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const key = cellIndex(maze, next.x, next.y);
      if (prev.has(key)) continue;
      prev.set(key, cell);
      if (next.x === to.x && next.y === to.y) {
        const path = [];
        let cursor = { x: next.x, y: next.y };
        while (cursor && !(cursor.x === from.x && cursor.y === from.y)) {
          path.unshift(cursor);
          cursor = prev.get(cellIndex(maze, cursor.x, cursor.y));
        }
        return path;
      }
      queue.push({ x: next.x, y: next.y });
    }
  }
  return null;
}

// Distance (in steps) from one cell to every reachable cell.
export function distanceField(maze, from) {
  const dist = new Int32Array(maze.cols * maze.rows).fill(-1);
  const queue = [{ x: from.x, y: from.y }];
  dist[cellIndex(maze, from.x, from.y)] = 0;
  while (queue.length > 0) {
    const cell = queue.shift();
    const d = dist[cellIndex(maze, cell.x, cell.y)];
    for (const next of openNeighbours(maze, cell.x, cell.y)) {
      const key = cellIndex(maze, next.x, next.y);
      if (dist[key] !== -1) continue;
      dist[key] = d + 1;
      queue.push({ x: next.x, y: next.y });
    }
  }
  return dist;
}

// How many dead ends the maze holds — shown as a difficulty hint.
export function countDeadEnds(maze) {
  let count = 0;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (openNeighbours(maze, x, y).length === 1) count += 1;
    }
  }
  return count;
}

// Pick spread-out cells far from `avoid`, used for keys, gems and shades.
export function scatterCells(maze, count, avoid, seed, minGap = 4) {
  const rng = makeRng(seed);
  const dist = distanceField(maze, avoid);
  const candidates = [];
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const d = dist[cellIndex(maze, x, y)];
      if (d >= minGap) candidates.push({ x, y, d, jitter: rng() });
    }
  }
  candidates.sort((a, b) => b.d + b.jitter * 6 - (a.d + a.jitter * 6));
  const picked = [];
  for (const cand of candidates) {
    if (picked.length >= count) break;
    const tooClose = picked.some(
      (p) => Math.abs(p.x - cand.x) + Math.abs(p.y - cand.y) < minGap,
    );
    if (!tooClose) picked.push({ x: cand.x, y: cand.y });
  }
  // Second pass without the spacing rule so the count always fills.
  for (const cand of candidates) {
    if (picked.length >= count) break;
    if (!picked.some((p) => p.x === cand.x && p.y === cand.y)) {
      picked.push({ x: cand.x, y: cand.y });
    }
  }
  return picked;
}
