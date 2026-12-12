// Lantern Vault maze core: seeded generation, BFS routing, fair scatter.
// Pure logic only - no DOM, no canvas - so it can be unit-tested in Node.

export const WALL = { N: 1, E: 2, S: 4, W: 8 };
export const DIRS = [
  { name: 'north', dx: 0, dy: -1, wall: WALL.N, opposite: WALL.S },
  { name: 'east', dx: 1, dy: 0, wall: WALL.E, opposite: WALL.W },
  { name: 'south', dx: 0, dy: 1, wall: WALL.S, opposite: WALL.N },
  { name: 'west', dx: -1, dy: 0, wall: WALL.W, opposite: WALL.E },
];

// mulberry32: tiny deterministic PRNG, same seed -> same vault every time.
export function makeRng(seed) {
  let a = seed >>> 0;
  return function nextRandom() {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function cellIndex(maze, x, y) { return y * maze.width + x; }
export function cellX(maze, i) { return i % maze.width; }
export function cellY(maze, i) { return Math.floor(i / maze.width); }
export function inBounds(maze, x, y) {
  return x >= 0 && y >= 0 && x < maze.width && y < maze.height;
}

// Open neighbours of a cell: [{ i, x, y, dir }] following carved passages.
export function openNeighbours(maze, i) {
  const x = cellX(maze, i), y = cellY(maze, i);
  const walls = maze.walls[i];
  const out = [];
  for (const d of DIRS) {
    if (walls & d.wall) continue;
    const nx = x + d.dx, ny = y + d.dy;
    if (inBounds(maze, nx, ny)) out.push({ i: cellIndex(maze, nx, ny), x: nx, y: ny, dir: d });
  }
  return out;
}

export function canStep(maze, x, y, dir) {
  if (maze.walls[cellIndex(maze, x, y)] & dir.wall) return false;
  return inBounds(maze, x + dir.dx, y + dir.dy);
}

// Recursive-backtracker maze, then knock through a few extra walls so the
// vault has loops: a wrong turn costs time, but no corridor is a pure trap.
export function generateMaze(width, height, rng, loopChance) {
  const maze = { width, height, walls: new Uint8Array(width * height).fill(15) };
  const visited = new Uint8Array(width * height);
  const stack = [0];
  visited[0] = 1;
  while (stack.length > 0) {
    const cur = stack[stack.length - 1];
    const cx = cellX(maze, cur), cy = cellY(maze, cur);
    const options = DIRS.filter((d) => {
      const nx = cx + d.dx, ny = cy + d.dy;
      return inBounds(maze, nx, ny) && !visited[cellIndex(maze, nx, ny)];
    });
    if (options.length === 0) { stack.pop(); continue; }
    const d = options[Math.floor(rng() * options.length)];
    const ni = cellIndex(maze, cx + d.dx, cy + d.dy);
    maze.walls[cur] &= ~d.wall;
    maze.walls[ni] &= ~d.opposite;
    visited[ni] = 1;
    stack.push(ni);
  }
  // Braid in some loops.
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = cellIndex(maze, x, y);
      for (const d of [DIRS[1], DIRS[2]]) { // east and south only: each wall once
        const nx = x + d.dx, ny = y + d.dy;
        if (!inBounds(maze, nx, ny)) continue;
        if ((maze.walls[i] & d.wall) && rng() < loopChance) {
          maze.walls[i] &= ~d.wall;
          maze.walls[cellIndex(maze, nx, ny)] &= ~d.opposite;
        }
      }
    }
  }
  return maze;
}

// Breadth-first distances from one cell to everywhere (-1 = unreachable).
export function bfsDistances(maze, from) {
  const dist = new Int32Array(maze.width * maze.height).fill(-1);
  const queue = [from];
  dist[from] = 0;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    for (const n of openNeighbours(maze, cur)) {
      if (dist[n.i] === -1) { dist[n.i] = dist[cur] + 1; queue.push(n.i); }
    }
  }
  return dist;
}

// Shortest corridor path from -> to as a list of cell indices, inclusive.
export function bfsPath(maze, from, to) {
  if (from === to) return [from];
  const prev = new Int32Array(maze.width * maze.height).fill(-2);
  const queue = [from];
  prev[from] = -1;
  for (let head = 0; head < queue.length; head++) {
    const cur = queue[head];
    if (cur === to) break;
    for (const n of openNeighbours(maze, cur)) {
      if (prev[n.i] === -2) { prev[n.i] = cur; queue.push(n.i); }
    }
  }
  if (prev[to] === -2) return null;
  const path = [];
  for (let cur = to; cur !== -1; cur = prev[cur]) path.push(cur);
  return path.reverse();
}

export function farthestCell(maze, from) {
  const dist = bfsDistances(maze, from);
  let best = from;
  for (let i = 0; i < dist.length; i++) if (dist[i] > dist[best]) best = i;
  return best;
}

// Pick `count` cells spread far apart (greedy max-min corridor distance),
// never on a forbidden cell and never too close to the start.
export function scatterPoints(maze, rng, count, forbidden, minFromStart, start) {
  const distStart = bfsDistances(maze, start);
  const taken = new Set(forbidden);
  const picked = [];
  const candidates = [];
  for (let i = 0; i < maze.width * maze.height; i++) {
    if (!taken.has(i) && distStart[i] >= minFromStart) candidates.push(i);
  }
  // Shuffle so equal-distance choices vary with the seed.
  for (let i = candidates.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [candidates[i], candidates[j]] = [candidates[j], candidates[i]];
  }
  const pickedFields = []; // one BFS distance field per picked point, cached
  while (picked.length < count && candidates.length > 0) {
    let bestI = 0, bestScore = -1;
    for (let c = 0; c < candidates.length; c++) {
      const cell = candidates[c];
      let nearest = distStart[cell];
      for (const field of pickedFields) {
        const d = field[cell];
        if (d >= 0 && d < nearest) nearest = d;
      }
      // Prefer dead ends a little: they make satisfying detours.
      const deadEndBonus = openNeighbours(maze, cell).length === 1 ? 4 : 0;
      const score = nearest + deadEndBonus;
      if (score > bestScore) { bestScore = score; bestI = c; }
    }
    picked.push(candidates[bestI]);
    pickedFields.push(bfsDistances(maze, candidates[bestI]));
    candidates.splice(bestI, 1);
  }
  return picked;
}

// Shortest tour: start -> every key (best order) -> exit, in steps.
export function keyTourLength(maze, start, keys, exit) {
  const points = [start, ...keys, exit];
  const dists = points.map((p) => bfsDistances(maze, p));
  const between = (a, b) => dists[a][points[b]];
  const orders = permutations(keys.map((_, k) => k + 1));
  let best = Infinity;
  for (const order of orders) {
    let total = 0, prev = 0;
    for (const k of order) { total += between(prev, k); prev = k; }
    total += between(prev, points.length - 1);
    if (total < best) best = total;
  }
  return best;
}

export function permutations(items) {
  if (items.length <= 1) return [items.slice()];
  const out = [];
  for (let i = 0; i < items.length; i++) {
    const rest = items.slice(0, i).concat(items.slice(i + 1));
    for (const tail of permutations(rest)) out.push([items[i], ...tail]);
  }
  return out;
}

// Build one vault layout. Tries seeded attempts and keeps the one whose
// key-collecting route is closest to the target length, so every seed
// gives a fair, finishable run of about the intended size.
export function buildVaultLayout(spec, seed) {
  let best = null;
  for (let attempt = 0; attempt < 48; attempt++) {
    const rng = makeRng(seed + attempt * 7919);
    const maze = generateMaze(spec.width, spec.height, rng, spec.loopChance);
    const start = cellIndex(maze, 0, spec.height - 1); // bottom-left
    const exit = farthestCell(maze, start);
    const keys = scatterPoints(maze, rng, spec.keyCount, [start, exit],
      Math.floor(spec.width * 0.8), start);
    const gems = scatterPoints(maze, rng, spec.gemCount, [start, exit, ...keys], 3, start);
    const shadeSpawns = scatterPoints(maze, rng, spec.shadeCount,
      [start, exit, ...keys], Math.floor(spec.width * 0.9), start);
    const tour = keyTourLength(maze, start, keys, exit);
    const layout = { maze, start, exit, keys, gems, shadeSpawns, tour, seed: seed + attempt * 7919 };
    if (!best || Math.abs(tour - spec.targetSteps) < Math.abs(best.tour - spec.targetSteps)) {
      best = layout;
    }
    if (Math.abs(tour - spec.targetSteps) <= 6) break;
  }
  return best;
}
