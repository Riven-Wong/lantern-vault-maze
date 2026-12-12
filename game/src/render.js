// Canvas rendering for Lantern Vault: board, sidebar, minimap, overlays.

import { cellIndex } from './maze.js';

export const VIEW_W = 1280;
export const VIEW_H = 720;
const BOARD = { x: 24, y: 24, w: 856, h: 672 };
const SIDE = { x: 904, y: 24, w: 352, h: 672 };

const INK = '#e8ecf7';
const DIM = '#93a0bd';
const GOLD = '#ffc94d';
const TEAL = '#2dd4bf';

export function layoutFor(maze) {
  const cell = Math.floor(Math.min(BOARD.w / maze.cols, BOARD.h / maze.rows));
  const w = cell * maze.cols;
  const h = cell * maze.rows;
  return {
    cell,
    x: BOARD.x + Math.floor((BOARD.w - w) / 2),
    y: BOARD.y + Math.floor((BOARD.h - h) / 2),
    w,
    h,
  };
}

export function cellAtPoint(maze, px, py) {
  const lay = layoutFor(maze);
  const x = Math.floor((px - lay.x) / lay.cell);
  const y = Math.floor((py - lay.y) / lay.cell);
  if (x < 0 || y < 0 || x >= maze.cols || y >= maze.rows) return null;
  return { x, y };
}

// Buttons are plain rectangles shared by the renderer and the click handler.
export function buttonsFor(state) {
  const side = (id, label, row) => ({
    id,
    label,
    x: SIDE.x + 20 + (row % 2) * 162,
    y: SIDE.y + SIDE.h - 118 + Math.floor(row / 2) * 52,
    w: 150,
    h: 42,
  });
  if (state.screen === 'menu') {
    return [
      { id: 'start', label: 'Start the descent', x: 340, y: 470, w: 300, h: 56 },
      { id: 'sound', label: state.muted ? '🔇 Sound off' : '🔊 Sound on', x: 660, y: 470, w: 180, h: 56 },
    ];
  }
  if (state.screen === 'won') {
    return [{ id: 'again', label: 'Run it again', x: 490, y: 540, w: 300, h: 56 }];
  }
  if (state.screen === 'levelDone') {
    return [{ id: 'next', label: 'Deeper…', x: 490, y: 500, w: 300, h: 56 }];
  }
  return [
    side('pause', state.screen === 'paused' ? 'Resume' : 'Pause', 0),
    side('restart', 'Restart vault', 1),
    side('sound', state.muted ? '🔇 Sound off' : '🔊 Sound on', 2),
    side('menu', 'Menu', 3),
  ];
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function panel(ctx, x, y, w, h, fill = '#131a2e') {
  roundRect(ctx, x, y, w, h, 16);
  ctx.fillStyle = fill;
  ctx.fill();
  ctx.strokeStyle = 'rgba(147,160,189,0.35)';
  ctx.lineWidth = 1.5;
  ctx.stroke();
}

function text(ctx, value, x, y, { size = 18, color = INK, bold = false, align = 'left' } = {}) {
  ctx.font = `${bold ? '700 ' : ''}${size}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillStyle = color;
  ctx.textAlign = align;
  ctx.textBaseline = 'middle';
  ctx.fillText(value, x, y);
}

export function formatTime(sec) {
  const total = Math.max(0, Math.floor(sec));
  const m = String(Math.floor(total / 60)).padStart(2, '0');
  const s = String(total % 60).padStart(2, '0');
  return `${m}:${s}`;
}

// Deterministic per-cell decoration hash (cracks, pebbles, moss).
function hash2(x, y, seed) {
  let h = (x * 374761393 + y * 668265263 + seed * 974634211) >>> 0;
  h = Math.imul(h ^ (h >> 13), 1274126177);
  return ((h ^ (h >> 16)) >>> 0) / 4294967296;
}

function drawBoard(ctx, state, now) {
  const { maze, explored, player } = state;
  const lay = layoutFor(maze);
  panel(ctx, BOARD.x - 6, BOARD.y - 6, BOARD.w + 12, BOARD.h + 12, '#0d1322');

  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const px = lay.x + x * lay.cell;
      const py = lay.y + y * lay.cell;
      const seen = explored[cellIndex(maze, x, y)] === 1;
      const dist = Math.hypot(x - player.x, y - player.y);
      const lit = Math.max(0, 1 - dist / 4.2);
      if (!seen) {
        // Unexplored: the maze's silhouette shows faintly, detail waits
        // for the lantern — the map still fills in as you explore.
        ctx.fillStyle = '#10162a';
        ctx.fillRect(px, py, lay.cell, lay.cell);
        continue;
      }
      const base = (x + y) % 2 === 0 ? [34, 45, 74] : [29, 39, 66];
      const boost = Math.round(lit * 42);
      ctx.fillStyle = `rgb(${base[0] + boost},${base[1] + boost},${base[2] + boost})`;
      ctx.fillRect(px, py, lay.cell, lay.cell);
      const deco = hash2(x, y, maze.seed);
      if (deco > 0.82) {
        ctx.fillStyle = 'rgba(45,212,191,0.20)';
        ctx.beginPath();
        ctx.arc(px + lay.cell * deco, py + lay.cell * (1 - deco), lay.cell * 0.09, 0, Math.PI * 2);
        ctx.fill();
      } else if (deco < 0.1) {
        ctx.strokeStyle = 'rgba(10,14,26,0.55)';
        ctx.lineWidth = 1.4;
        ctx.beginPath();
        ctx.moveTo(px + lay.cell * 0.25, py + lay.cell * 0.7);
        ctx.lineTo(px + lay.cell * 0.5, py + lay.cell * 0.45);
        ctx.lineTo(px + lay.cell * 0.75, py + lay.cell * 0.6);
        ctx.stroke();
      }
    }
  }

  // Click-to-walk path preview.
  if (state.pathPreview.length > 0) {
    ctx.fillStyle = 'rgba(255,201,77,0.75)';
    for (const step of state.pathPreview) {
      ctx.beginPath();
      ctx.arc(
        lay.x + (step.x + 0.5) * lay.cell,
        lay.y + (step.y + 0.5) * lay.cell,
        Math.max(2.5, lay.cell * 0.09),
        0,
        Math.PI * 2,
      );
      ctx.fill();
    }
  }

  drawExit(ctx, state, lay, now);
  for (const gem of state.gems) if (!gem.taken) drawGem(ctx, lay, gem, now);
  for (const key of state.keys) if (!key.taken) drawKey(ctx, lay, key, now);
  drawWalls(ctx, state, lay);
  for (const shade of state.shades) drawShade(ctx, lay, shade, now);
  drawPlayer(ctx, state, lay, now);

  // Lantern glow over everything nearby.
  const gx = lay.x + (player.x + 0.5) * lay.cell;
  const gy = lay.y + (player.y + 0.5) * lay.cell;
  const glow = ctx.createRadialGradient(gx, gy, lay.cell * 0.4, gx, gy, lay.cell * 4.4);
  glow.addColorStop(0, 'rgba(255,190,90,0.20)');
  glow.addColorStop(1, 'rgba(255,190,90,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);

  if (state.penaltyFlash > 0) {
    ctx.fillStyle = `rgba(168,85,247,${Math.min(0.35, state.penaltyFlash)})`;
    ctx.fillRect(BOARD.x, BOARD.y, BOARD.w, BOARD.h);
  }
}

function drawWalls(ctx, state, lay) {
  const { maze, explored } = state;
  const thick = Math.max(5, lay.cell * 0.2);
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      const seen = explored[cellIndex(maze, x, y)] === 1;
      const walls = maze.walls[cellIndex(maze, x, y)];
      const px = lay.x + x * lay.cell;
      const py = lay.y + y * lay.cell;
      const segments = [];
      if (walls & 1) segments.push([px, py, lay.cell, thick]);
      if (walls & 4) segments.push([px, py + lay.cell - thick, lay.cell, thick]);
      if (walls & 8) segments.push([px, py, thick, lay.cell]);
      if (walls & 2) segments.push([px + lay.cell - thick, py, thick, lay.cell]);
      for (const [sx, sy, sw, sh] of segments) {
        ctx.fillStyle = seen ? '#41618f' : 'rgba(80,105,150,0.28)';
        ctx.fillRect(sx, sy, sw, sh);
        if (!seen) continue;
        ctx.fillStyle = '#6f97c4';
        if (sw > sh) ctx.fillRect(sx, sy, sw, Math.max(2, thick * 0.32));
        else ctx.fillRect(sx, sy, Math.max(2, thick * 0.32), sh);
      }
    }
  }
  ctx.strokeStyle = '#6f97c4';
  ctx.lineWidth = 3;
  ctx.strokeRect(lay.x, lay.y, lay.w, lay.h);
}

function drawExit(ctx, state, lay, now) {
  const { exit, explored, maze } = state;
  if (!explored[cellIndex(maze, exit.x, exit.y)]) return;
  const cx = lay.x + (exit.x + 0.5) * lay.cell;
  const cy = lay.y + (exit.y + 0.5) * lay.cell;
  const w = lay.cell * 0.72;
  const h = lay.cell * 0.92;
  const unlocked = state.keysGot >= state.keys.length;
  if (unlocked) {
    const pulse = 0.55 + Math.sin(now / 280) * 0.2;
    const glow = ctx.createRadialGradient(cx, cy, 2, cx, cy, lay.cell * 1.5);
    glow.addColorStop(0, `rgba(255,201,77,${pulse})`);
    glow.addColorStop(1, 'rgba(255,201,77,0)');
    ctx.fillStyle = glow;
    ctx.fillRect(cx - lay.cell * 1.5, cy - lay.cell * 1.5, lay.cell * 3, lay.cell * 3);
  }
  ctx.beginPath();
  ctx.moveTo(cx - w / 2, cy + h / 2);
  ctx.lineTo(cx - w / 2, cy - h / 6);
  ctx.arc(cx, cy - h / 6, w / 2, Math.PI, 0);
  ctx.lineTo(cx + w / 2, cy + h / 2);
  ctx.closePath();
  ctx.fillStyle = unlocked ? '#ffd97a' : '#7a6547';
  ctx.fill();
  ctx.strokeStyle = unlocked ? '#fff3c4' : '#d6b25e';
  ctx.lineWidth = 2.5;
  ctx.stroke();
  text(ctx, unlocked ? 'EXIT' : `🔒 ${state.keys.length - state.keysGot}`, cx, cy + h * 0.18, {
    size: Math.max(11, lay.cell * 0.3),
    color: unlocked ? '#5c3d00' : '#e8dcc0',
    bold: true,
    align: 'center',
  });
}

function drawKey(ctx, lay, key, now) {
  const cx = lay.x + (key.x + 0.5) * lay.cell;
  const cy = lay.y + (key.y + 0.5) * lay.cell + Math.sin(now / 320 + key.x) * 2;
  const r = lay.cell * 0.2;
  ctx.strokeStyle = GOLD;
  ctx.lineWidth = Math.max(3, lay.cell * 0.09);
  ctx.beginPath();
  ctx.arc(cx - r * 0.7, cy - r * 0.4, r * 0.75, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(cx - r * 0.1, cy + r * 0.2);
  ctx.lineTo(cx + r * 1.5, cy + r * 1.1);
  ctx.moveTo(cx + r * 0.9, cy + r * 0.75);
  ctx.lineTo(cx + r * 1.25, cy + r * 0.35);
  ctx.moveTo(cx + r * 1.35, cy + r * 1.0);
  ctx.lineTo(cx + r * 1.7, cy + r * 0.6);
  ctx.stroke();
}

function drawGem(ctx, lay, gem, now) {
  const cx = lay.x + (gem.x + 0.5) * lay.cell;
  const cy = lay.y + (gem.y + 0.5) * lay.cell + Math.sin(now / 400 + gem.y * 2) * 1.6;
  const r = lay.cell * 0.24;
  ctx.beginPath();
  ctx.moveTo(cx, cy - r);
  ctx.lineTo(cx + r * 0.8, cy);
  ctx.lineTo(cx, cy + r);
  ctx.lineTo(cx - r * 0.8, cy);
  ctx.closePath();
  ctx.fillStyle = TEAL;
  ctx.fill();
  ctx.strokeStyle = '#ccfbf1';
  ctx.lineWidth = 1.6;
  ctx.stroke();
}

function drawShade(ctx, lay, shade, now) {
  const cx = lay.x + (shade.x + 0.5) * lay.cell;
  const cy = lay.y + (shade.y + 0.5) * lay.cell + Math.sin(now / 260 + shade.phase) * 2.5;
  const r = lay.cell * 0.36;
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.25, r, Math.PI, 0);
  for (let i = 0; i <= 4; i++) {
    const wx = cx + r - (i * r * 2) / 4;
    ctx.lineTo(wx, cy + r * (i % 2 === 0 ? 1.05 : 0.7));
  }
  ctx.closePath();
  ctx.fillStyle = 'rgba(124,58,237,0.88)';
  ctx.fill();
  ctx.strokeStyle = '#c4b5fd';
  ctx.lineWidth = 1.8;
  ctx.stroke();
  ctx.fillStyle = '#f5f3ff';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.36, cy - r * 0.3, r * 0.17, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#2e1065';
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(cx + side * r * 0.36, cy - r * 0.28, r * 0.08, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawPlayer(ctx, state, lay, now) {
  const { player } = state;
  const cx = lay.x + (player.x + 0.5) * lay.cell;
  const cy = lay.y + (player.y + 0.5) * lay.cell;
  const r = lay.cell * 0.34;
  const bob = player.moving ? Math.abs(Math.sin(now / 90)) * 2 : 0;
  ctx.beginPath();
  ctx.ellipse(cx, cy + r * 0.95, r * 0.85, r * 0.3, 0, 0, Math.PI * 2);
  ctx.fillStyle = 'rgba(0,0,0,0.4)';
  ctx.fill();
  ctx.beginPath();
  ctx.moveTo(cx, cy - r * 1.25 - bob);
  ctx.quadraticCurveTo(cx + r * 1.05, cy - r * 0.2 - bob, cx + r * 0.8, cy + r * 0.95);
  ctx.lineTo(cx - r * 0.8, cy + r * 0.95);
  ctx.quadraticCurveTo(cx - r * 1.05, cy - r * 0.2 - bob, cx, cy - r * 1.25 - bob);
  ctx.closePath();
  ctx.fillStyle = '#fb7185';
  ctx.fill();
  ctx.strokeStyle = '#ffe4e6';
  ctx.lineWidth = 2;
  ctx.stroke();
  ctx.beginPath();
  ctx.arc(cx, cy - r * 0.45 - bob, r * 0.52, 0, Math.PI * 2);
  ctx.fillStyle = '#fde68a';
  ctx.fill();
  ctx.fillStyle = '#451a03';
  const look = { north: [0, -1], south: [0, 1], west: [-1, 0], east: [1, 0] }[player.facing];
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(
      cx + side * r * 0.2 + look[0] * r * 0.14,
      cy - r * 0.48 - bob + look[1] * r * 0.14,
      r * 0.09,
      0,
      Math.PI * 2,
    );
    ctx.fill();
  }
  // The lantern itself, swung toward the facing side.
  const lx = cx + (look[0] === 0 ? 1 : look[0]) * r * 1.15;
  const ly = cy + r * 0.25 - bob;
  ctx.fillStyle = '#78350f';
  ctx.fillRect(lx - r * 0.22, ly - r * 0.3, r * 0.44, r * 0.62);
  ctx.fillStyle = '#fde047';
  ctx.fillRect(lx - r * 0.14, ly - r * 0.18, r * 0.28, r * 0.38);
}

function drawMinimap(ctx, state) {
  const { maze, explored, player, exit } = state;
  const box = { x: SIDE.x + 20, y: 354, w: SIDE.w - 40, h: 164 };
  panel(ctx, box.x - 6, box.y - 30, box.w + 12, box.h + 42, '#0d1322');
  text(ctx, '🗺  VAULT MAP — fills as you explore', box.x, box.y - 14, { size: 14, color: DIM, bold: true });
  const cell = Math.min(box.w / maze.cols, box.h / maze.rows);
  const ox = box.x + (box.w - cell * maze.cols) / 2;
  const oy = box.y + (box.h - cell * maze.rows) / 2;
  for (let y = 0; y < maze.rows; y++) {
    for (let x = 0; x < maze.cols; x++) {
      if (!explored[cellIndex(maze, x, y)]) continue;
      ctx.fillStyle = '#2b3a5f';
      ctx.fillRect(ox + x * cell, oy + y * cell, cell, cell);
      const walls = maze.walls[cellIndex(maze, x, y)];
      ctx.fillStyle = '#7ea6d8';
      const t = Math.max(1.4, cell * 0.22);
      if (walls & 1) ctx.fillRect(ox + x * cell, oy + y * cell, cell, t);
      if (walls & 4) ctx.fillRect(ox + x * cell, oy + (y + 1) * cell - t, cell, t);
      if (walls & 8) ctx.fillRect(ox + x * cell, oy + y * cell, t, cell);
      if (walls & 2) ctx.fillRect(ox + (x + 1) * cell - t, oy + y * cell, t, cell);
    }
  }
  for (const key of state.keys) {
    if (key.taken || !explored[cellIndex(maze, key.x, key.y)]) continue;
    ctx.fillStyle = GOLD;
    ctx.beginPath();
    ctx.arc(ox + (key.x + 0.5) * cell, oy + (key.y + 0.5) * cell, Math.max(2.5, cell * 0.3), 0, Math.PI * 2);
    ctx.fill();
  }
  if (explored[cellIndex(maze, exit.x, exit.y)]) {
    ctx.fillStyle = state.keysGot >= state.keys.length ? '#fde047' : '#a8a29e';
    ctx.fillRect(ox + exit.x * cell + 1, oy + exit.y * cell + 1, cell - 2, cell - 2);
  }
  ctx.fillStyle = '#fb7185';
  ctx.strokeStyle = '#fff1f2';
  ctx.lineWidth = 1.6;
  ctx.beginPath();
  ctx.arc(ox + (player.x + 0.5) * cell, oy + (player.y + 0.5) * cell, Math.max(3.5, cell * 0.42), 0, Math.PI * 2);
  ctx.fill();
  ctx.stroke();
}

function drawSidebar(ctx, state) {
  panel(ctx, SIDE.x, SIDE.y, SIDE.w, SIDE.h);
  const x = SIDE.x + 20;
  text(ctx, '🏮 LANTERN VAULT', x, SIDE.y + 34, { size: 27, bold: true, color: GOLD });
  text(ctx, state.level.short ?? state.level.name, x, SIDE.y + 66, { size: 17, color: DIM });
  text(ctx, `${state.levelIndex + 1} / ${state.levelCount}`, SIDE.x + SIDE.w - 20, SIDE.y + 66, {
    size: 15,
    color: DIM,
    align: 'right',
  });

  const stats = [
    ['⏱ TIME', formatTime(state.timeSec)],
    ['👣 STEPS', String(state.steps)],
    ['🗝 SUN-KEYS', `${state.keysGot} / ${state.keys.length}`],
    ['💎 GEMS', `${state.gemsGot} / ${state.gems.length}`],
    ['⭐ SCORE', String(state.score)],
  ];
  stats.forEach(([label, value], i) => {
    const y = SIDE.y + 100 + i * 36;
    text(ctx, label, x, y, { size: 16, color: DIM, bold: true });
    text(ctx, value, SIDE.x + SIDE.w - 20, y, { size: 24, bold: true, align: 'right' });
  });

  const missing = state.keys.length - state.keysGot;
  const goal =
    missing <= 0
      ? '✨ Exit open — run for the gold door!'
      : `🗝 ${missing} sun-key${missing === 1 ? '' : 's'} still seal${missing === 1 ? 's' : ''} the exit.`;
  text(ctx, goal, x, SIDE.y + 262, { size: 16, color: TEAL, bold: true });
  if (state.hint) {
    const arrows = ['→', '↘', '↓', '↙', '←', '↖', '↑', '↗'];
    const arrow = arrows[Math.round(((state.hint.angle % (Math.PI * 2)) / (Math.PI / 4)) + 8) % 8];
    text(
      ctx,
      `🧭 Nearest ${state.hint.label}: ${arrow}  ${state.hint.dist} steps by corridor`,
      x,
      SIDE.y + 284,
      { size: 15, color: DIM },
    );
  }

  drawMinimap(ctx, state);

  if (state.message) {
    text(ctx, state.message, SIDE.x + SIDE.w / 2, SIDE.y + SIDE.h - 128, {
      size: 14.5,
      color: GOLD,
      bold: true,
      align: 'center',
    });
  }
}

function drawButtons(ctx, state, hoverId) {
  for (const btn of buttonsFor(state)) {
    const hover = btn.id === hoverId;
    roundRect(ctx, btn.x, btn.y, btn.w, btn.h, 12);
    ctx.fillStyle = hover ? '#b45309' : '#92400e';
    if (btn.id === 'sound' || btn.id === 'menu') ctx.fillStyle = hover ? '#334155' : '#1e293b';
    ctx.fill();
    ctx.strokeStyle = hover ? GOLD : 'rgba(255,201,77,0.55)';
    ctx.lineWidth = 2;
    ctx.stroke();
    text(ctx, btn.label, btn.x + btn.w / 2, btn.y + btn.h / 2 + 1, {
      size: btn.h > 50 ? 21 : 16,
      bold: true,
      align: 'center',
    });
  }
}

function overlayPanel(ctx, title, lines) {
  ctx.fillStyle = 'rgba(5,8,16,0.62)';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  panel(ctx, 290, 120, 700, 470, 'rgba(19,26,46,0.97)');
  text(ctx, title, VIEW_W / 2, 185, { size: 44, bold: true, color: GOLD, align: 'center' });
  lines.forEach((line, i) => {
    text(ctx, line, VIEW_W / 2, 245 + i * 36, { size: 20, color: i === 0 ? INK : DIM, align: 'center' });
  });
}

export function drawGame(ctx, state, now, hoverId = null) {
  ctx.fillStyle = '#0b1020';
  ctx.fillRect(0, 0, VIEW_W, VIEW_H);
  drawBoard(ctx, state, now);
  drawSidebar(ctx, state);

  if (state.screen === 'menu') {
    overlayPanel(ctx, '🏮 LANTERN VAULT', [
      'Three sealed vaults. One lantern. Shades in the dark.',
      '🗝  Collect every sun-key to unseal the gold exit.',
      '🗺  Your map fills in as you explore — trust it.',
      '👻  A shade’s touch costs +8 seconds. Wrong turns cost time.',
      '⌨  WASD / arrow keys to walk · 🖱 click a corridor to path there',
      '⏱  Timed and counted: fewest seconds and steps wins.',
    ]);
  } else if (state.screen === 'paused') {
    overlayPanel(ctx, '❚❚ PAUSED', [
      `Vault ${state.levelIndex + 1} · ${formatTime(state.timeSec)} · ${state.steps} steps`,
      'The shades wait with you. Press P or Resume to go on.',
    ]);
  } else if (state.screen === 'levelDone') {
    overlayPanel(ctx, '✨ VAULT CLEARED', [
      `${state.level.name} — escaped in ${formatTime(state.timeSec)} with ${state.steps} steps.`,
      `Gems ${state.gemsGot}/${state.gems.length} · Score ${state.score}`,
      'The next vault is larger, darker, and better guarded.',
    ]);
  } else if (state.screen === 'won') {
    overlayPanel(ctx, '🏆 YOU ESCAPED THE VAULT', [
      `All three vaults cleared in ${formatTime(state.totalTime)} · ${state.totalSteps} steps total.`,
      `Final score ${state.score} · Gems ${state.totalGems}`,
      state.bestTime ? `Best escape so far: ${formatTime(state.bestTime)}` : 'A first escape — the vault remembers you now.',
    ]);
  }
  drawButtons(ctx, state, hoverId);
}
