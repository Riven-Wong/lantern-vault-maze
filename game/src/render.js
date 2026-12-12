// Lantern Vault renderer: board, lantern light, sidebar, minimap, overlays.
// Everything is drawn with canvas paths - no images, no web fonts.

import { WALL, cellX, cellY } from './maze.js';

export const VIEW = { width: 1280, height: 720, sideX: 928 };
const SIDE_PAD = 24;
const SIDE_W = VIEW.width - VIEW.sideX - SIDE_PAD * 2; // 304

export const PALETTE = {
  ink: '#e8e4d8', muted: '#9aa3b8', faint: '#5d6780',
  gold: '#f2c14e', goldBright: '#ffd97a', teal: '#2fd4c4',
  gem: '#57d7ff', shade: '#a06bff', danger: '#ff5d6c', good: '#7ee787',
  panel: '#141a2e', panelEdge: '#2c3757', button: '#1e2745', buttonHover: '#28335c',
};

export function formatTime(seconds) {
  const s = Math.max(0, Math.floor(seconds));
  return Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}

// Board geometry for a maze: cell size and origin, centred in the play area.
export function boardGeometry(maze) {
  const cell = Math.floor(Math.min((VIEW.sideX - 56) / maze.width, (VIEW.height - 64) / maze.height));
  const w = cell * maze.width, h = cell * maze.height;
  return { cell, x: Math.round((VIEW.sideX - w) / 2), y: Math.round((VIEW.height - h) / 2), w, h };
}

export function cellCenter(geo, maze, i) {
  return { x: geo.x + (cellX(maze, i) + 0.5) * geo.cell, y: geo.y + (cellY(maze, i) + 0.5) * geo.cell };
}

// ---- buttons: one layout function feeds both drawing and hit-testing ----
export function layoutButtons(state) {
  const buttons = [];
  const bx = VIEW.sideX + SIDE_PAD, bw = (SIDE_W - 10) / 2, bh = 42;
  const side = [
    { id: 'pause', label: state.screen === 'paused' ? 'Resume' : 'Pause' },
    { id: 'restart', label: 'Restart vault' },
    { id: 'sound', label: state.soundOn ? 'Sound: on' : 'Sound: off' },
    { id: 'menu', label: 'Menu' },
  ];
  side.forEach((b, n) => {
    buttons.push({ ...b, x: bx + (n % 2) * (bw + 10), y: 528 + Math.floor(n / 2) * (bh + 8), w: bw, h: bh });
  });
  const cx = VIEW.width / 2;
  if (state.screen === 'menu') {
    buttons.push({ id: 'start', label: 'Start the descent', x: cx - 170, y: 500, w: 340, h: 54, primary: true });
    buttons.push({ id: 'sound', label: state.soundOn ? 'Sound: on' : 'Sound: off', x: cx - 170, y: 566, w: 340, h: 44 });
  } else if (state.screen === 'paused') {
    buttons.push({ id: 'resume', label: 'Resume', x: cx - 150, y: 400, w: 300, h: 50, primary: true });
    buttons.push({ id: 'menu', label: 'Back to menu', x: cx - 150, y: 462, w: 300, h: 44 });
  } else if (state.screen === 'cleared') {
    buttons.push({ id: 'next', label: 'Enter the next vault', x: cx - 170, y: 440, w: 340, h: 54, primary: true });
  } else if (state.screen === 'won') {
    buttons.push({ id: 'again', label: 'Play again', x: cx - 170, y: 500, w: 340, h: 54, primary: true });
    buttons.push({ id: 'menu', label: 'Back to menu', x: cx - 170, y: 566, w: 340, h: 44 });
  }
  return buttons;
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

// Buttons can share an id (sidebar + overlay); position makes hover exact.
export function buttonKey(b) { return b.id + '@' + b.x + ',' + b.y; }

function drawButton(ctx, b, hoverKey) {
  const hover = hoverKey === buttonKey(b);
  roundRect(ctx, b.x, b.y, b.w, b.h, 10);
  ctx.fillStyle = b.primary ? '#8a5a12' : (hover ? PALETTE.buttonHover : PALETTE.button);
  ctx.fill();
  ctx.strokeStyle = b.primary ? PALETTE.gold : PALETTE.panelEdge;
  ctx.lineWidth = b.primary ? 2 : 1;
  ctx.stroke();
  ctx.fillStyle = b.primary ? '#fff3d6' : PALETTE.ink;
  ctx.font = (b.primary ? '700 20px' : '600 16px') + ' system-ui, sans-serif';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(b.label, b.x + b.w / 2, b.y + b.h / 2 + 1);
  ctx.textBaseline = 'alphabetic';
}

// ---- the maze board ----
function drawFloorAndWalls(ctx, state, geo) {
  const { maze, explored } = state;
  const { cell } = geo;
  // Backdrop slab under the whole vault.
  roundRect(ctx, geo.x - 14, geo.y - 14, geo.w + 28, geo.h + 28, 16);
  ctx.fillStyle = '#0b0f1e';
  ctx.fill();
  ctx.strokeStyle = '#232d4d';
  ctx.lineWidth = 1;
  ctx.stroke();

  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const i = y * maze.width + x;
      const px = geo.x + x * cell, py = geo.y + y * cell;
      if (explored.has(i)) {
        // Warm flagstone, checkerboarded very subtly. Kept bright enough
        // that explored corridors read clearly at screenshot scale.
        ctx.fillStyle = (x + y) % 2 === 0 ? '#3d4468' : '#353c5e';
      } else {
        // Unexplored: only a faint silhouette of the vault's shape.
        ctx.fillStyle = '#151a2c';
      }
      ctx.fillRect(px, py, cell, cell);
    }
  }

  // Walls as thick strokes. Explored walls read bright; the rest whisper.
  ctx.lineCap = 'round';
  for (const pass of [false, true]) { // unexplored first, explored on top
    ctx.strokeStyle = pass ? '#a8b8dc' : '#2b3350';
    ctx.lineWidth = Math.max(3, cell * 0.16);
    ctx.beginPath();
    for (let y = 0; y < maze.height; y++) {
      for (let x = 0; x < maze.width; x++) {
        const i = y * maze.width + x;
        if (explored.has(i) !== pass) continue;
        const px = geo.x + x * cell, py = geo.y + y * cell;
        const w = maze.walls[i];
        if (w & WALL.N) { ctx.moveTo(px, py); ctx.lineTo(px + cell, py); }
        if (w & WALL.W) { ctx.moveTo(px, py); ctx.lineTo(px, py + cell); }
        if (y === maze.height - 1 && (w & WALL.S)) { ctx.moveTo(px, py + cell); ctx.lineTo(px + cell, py + cell); }
        if (x === maze.width - 1 && (w & WALL.E)) { ctx.moveTo(px + cell, py); ctx.lineTo(px + cell, py + cell); }
      }
    }
    ctx.stroke();
  }
  // Pale top edge on explored walls so corridors read at a glance.
  ctx.strokeStyle = 'rgba(200,214,245,0.35)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  for (let y = 0; y < maze.height; y++) {
    for (let x = 0; x < maze.width; x++) {
      const i = y * maze.width + x;
      if (!explored.has(i)) continue;
      const px = geo.x + x * cell, py = geo.y + y * cell;
      if (maze.walls[i] & WALL.N) { ctx.moveTo(px, py - 2); ctx.lineTo(px + cell, py - 2); }
    }
  }
  ctx.stroke();
}

function drawPathPreview(ctx, state, geo) {
  const path = state.hoverPath;
  if (!path || path.length < 2 || state.screen !== 'playing') return;
  ctx.fillStyle = 'rgba(242,193,78,0.85)';
  for (let n = 1; n < path.length; n++) {
    const c = cellCenter(geo, state.maze, path[n]);
    ctx.beginPath();
    ctx.arc(c.x, c.y, Math.max(2.5, geo.cell * 0.09), 0, Math.PI * 2);
    ctx.fill();
  }
  const end = cellCenter(geo, state.maze, path[path.length - 1]);
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.arc(end.x, end.y, geo.cell * 0.3, 0, Math.PI * 2);
  ctx.stroke();
}

function drawExitDoor(ctx, state, geo) {
  const c = cellCenter(geo, state.maze, state.exit);
  const cell = geo.cell;
  const open = state.keysGot >= state.keys.length;
  const pulse = 0.5 + 0.5 * Math.sin(state.animTime * 2.4);
  // Light spill so the way out is findable from anywhere, clipped to the
  // board slab so a corner exit never spills past the board edge.
  ctx.save();
  roundRect(ctx, geo.x - 14, geo.y - 14, geo.w + 28, geo.h + 28, 16);
  ctx.clip();
  const glow = ctx.createRadialGradient(c.x, c.y, 2, c.x, c.y, cell * (open ? 2.6 : 1.7));
  glow.addColorStop(0, open ? 'rgba(255,217,122,0.55)' : 'rgba(242,193,78,0.30)');
  glow.addColorStop(1, 'rgba(242,193,78,0)');
  ctx.fillStyle = glow;
  ctx.fillRect(c.x - cell * 2.6, c.y - cell * 2.6, cell * 5.2, cell * 5.2);
  ctx.restore();

  // Door fully inside its own cell (inset on every side), so a corner
  // exit is never clipped by the board edge; labels live on the door.
  const cellPx = geo.x + cellX(state.maze, state.exit) * cell;
  const cellPy = geo.y + cellY(state.maze, state.exit) * cell;
  const dw = cell * 0.68, dh = cell * 0.88;
  const dx = cellPx + (cell - dw) / 2, dy = cellPy + (cell - dh) / 2;
  ctx.beginPath(); // arched door
  ctx.moveTo(dx, dy + dh);
  ctx.lineTo(dx, dy + dw / 2);
  ctx.arc(c.x, dy + dw / 2, dw / 2, Math.PI, 0);
  ctx.lineTo(dx + dw, dy + dh);
  ctx.closePath();
  const grad = ctx.createLinearGradient(dx, dy, dx, dy + dh);
  grad.addColorStop(0, open ? '#ffe9a8' : '#c98f2b');
  grad.addColorStop(1, open ? '#f2c14e' : '#7c5514');
  ctx.fillStyle = grad;
  ctx.fill();
  ctx.strokeStyle = open ? PALETTE.goldBright : '#5e400d';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Planks and a sun disc.
  ctx.strokeStyle = 'rgba(90,60,10,0.55)';
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(c.x, dy + 4); ctx.lineTo(c.x, dy + dh - 2);
  ctx.stroke();
  ctx.fillStyle = open ? '#fff7dd' : '#8a5f16';
  ctx.beginPath();
  ctx.arc(c.x, dy + dh * 0.3, cell * 0.12 + (open ? pulse * 1.5 : 0), 0, Math.PI * 2);
  ctx.fill();
  ctx.textAlign = 'center';
  if (!open) {
    // Remaining sun-keys, counted on the door itself (never above it,
    // where a top-row exit would push the label off the board).
    const left = state.keys.length - state.keysGot;
    ctx.fillStyle = '#2a1c04';
    ctx.font = '800 ' + Math.round(cell * 0.4) + 'px system-ui, sans-serif';
    ctx.fillText(String(left), c.x, dy + dh * 0.78);
    ctx.font = '800 ' + Math.max(8, Math.round(cell * 0.19)) + 'px system-ui, sans-serif';
    ctx.fillStyle = '#2a1c04';
    ctx.fillText(left === 1 ? 'KEY' : 'KEYS', c.x, dy + dh * 0.96);
  } else {
    ctx.font = '800 ' + Math.max(9, Math.round(cell * 0.22)) + 'px system-ui, sans-serif';
    ctx.fillStyle = '#2a1c04';
    ctx.fillText('EXIT', c.x, dy + dh * 0.82);
  }
}

function drawSunKey(ctx, x, y, r, animTime) {
  const bob = Math.sin(animTime * 3 + x * 0.05) * r * 0.12;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.strokeStyle = PALETTE.gold;
  ctx.fillStyle = PALETTE.goldBright;
  ctx.lineWidth = Math.max(2, r * 0.28);
  ctx.beginPath(); // sun ring
  ctx.arc(-r * 0.35, 0, r * 0.55, 0, Math.PI * 2);
  ctx.stroke();
  ctx.beginPath(); // shaft and teeth
  ctx.moveTo(r * 0.15, 0); ctx.lineTo(r * 1.05, 0);
  ctx.moveTo(r * 0.72, 0); ctx.lineTo(r * 0.72, r * 0.5);
  ctx.moveTo(r * 1.02, 0); ctx.lineTo(r * 1.02, r * 0.62);
  ctx.stroke();
  ctx.beginPath(); // rays
  for (let k = 0; k < 8; k++) {
    const a = (k / 8) * Math.PI * 2 + animTime * 0.6;
    ctx.moveTo(-r * 0.35 + Math.cos(a) * r * 0.68, Math.sin(a) * r * 0.68);
    ctx.lineTo(-r * 0.35 + Math.cos(a) * r * 0.92, Math.sin(a) * r * 0.92);
  }
  ctx.lineWidth = Math.max(1.5, r * 0.18);
  ctx.stroke();
  ctx.restore();
}

function drawGem(ctx, x, y, r, animTime) {
  const bob = Math.sin(animTime * 2.6 + x * 0.07) * r * 0.15;
  ctx.save();
  ctx.translate(x, y + bob);
  ctx.beginPath();
  ctx.moveTo(0, -r);
  ctx.lineTo(r * 0.72, -r * 0.15);
  ctx.lineTo(0, r);
  ctx.lineTo(-r * 0.72, -r * 0.15);
  ctx.closePath();
  ctx.fillStyle = PALETTE.gem;
  ctx.fill();
  ctx.strokeStyle = '#c9f2ff';
  ctx.lineWidth = 1.5;
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(-r * 0.72, -r * 0.15);
  ctx.lineTo(r * 0.72, -r * 0.15);
  ctx.moveTo(0, -r);
  ctx.lineTo(0, r);
  ctx.strokeStyle = 'rgba(255,255,255,0.55)';
  ctx.lineWidth = 1;
  ctx.stroke();
  ctx.restore();
}

function drawShade(ctx, x, y, r, animTime, hunting) {
  const sway = Math.sin(animTime * 2.2 + x * 0.04) * r * 0.08;
  ctx.save();
  ctx.translate(x + sway, y);
  const grad = ctx.createRadialGradient(0, -r * 0.3, r * 0.2, 0, 0, r * 1.5);
  grad.addColorStop(0, hunting ? 'rgba(190,120,255,0.95)' : 'rgba(140,90,240,0.9)');
  grad.addColorStop(1, 'rgba(80,40,160,0.15)');
  ctx.fillStyle = grad;
  ctx.beginPath(); // hooded ghost with a wavy hem
  ctx.arc(0, -r * 0.25, r * 0.78, Math.PI, 0);
  ctx.lineTo(r * 0.78, r * 0.75);
  for (let k = 0; k < 4; k++) {
    const hx = r * 0.78 - (k + 0.5) * (r * 1.56 / 4);
    ctx.quadraticCurveTo(hx + r * 0.2, r * 0.45, hx - r * 0.19, r * 0.75);
  }
  ctx.closePath();
  ctx.fill();
  // Eyes: the part you spot in the dark.
  ctx.fillStyle = hunting ? '#ffd2d2' : '#efe6ff';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * r * 0.3, -r * 0.3, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = '#2a1450';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(s * r * 0.3, -r * 0.28, r * 0.06, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.restore();
}

function drawPlayer(ctx, state, geo) {
  const p = state.player;
  const x = geo.x + (p.x + 0.5) * geo.cell;
  const y = geo.y + (p.y + 0.5) * geo.cell;
  const r = geo.cell * 0.4;
  const bob = p.moving ? Math.abs(Math.sin(state.animTime * 11)) * r * 0.14 : 0;
  const blink = state.invuln > 0 && Math.floor(state.animTime * 10) % 2 === 0;
  ctx.save();
  if (blink) ctx.globalAlpha = 0.45;
  // Cloak
  ctx.fillStyle = '#147d72';
  ctx.beginPath();
  ctx.moveTo(x, y - r * 1.05 - bob);
  ctx.quadraticCurveTo(x + r * 0.95, y - r * 0.2, x + r * 0.8, y + r * 0.95);
  ctx.quadraticCurveTo(x, y + r * 0.65, x - r * 0.8, y + r * 0.95);
  ctx.quadraticCurveTo(x - r * 0.95, y - r * 0.2, x, y - r * 1.05 - bob);
  ctx.fill();
  ctx.strokeStyle = '#0b4f47';
  ctx.lineWidth = 2;
  ctx.stroke();
  // Hood and face
  ctx.fillStyle = '#1b9c8c';
  ctx.beginPath();
  ctx.arc(x, y - r * 0.55 - bob, r * 0.52, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#f4c99b';
  ctx.beginPath();
  ctx.arc(x + p.dirX * r * 0.14, y - r * 0.48 - bob, r * 0.34, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#26304a';
  for (const s of [-1, 1]) {
    ctx.beginPath();
    ctx.arc(x + p.dirX * r * 0.2 + s * r * 0.14, y - r * 0.52 - bob, r * 0.055, 0, Math.PI * 2);
    ctx.fill();
  }
  // The lantern itself, held out in the facing direction.
  const lx = x + p.dirX * r * 0.8 + r * 0.5;
  const ly = y + p.dirY * r * 0.6 + r * 0.25 - bob;
  ctx.strokeStyle = '#6b4d12';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(x + r * 0.4, y - bob);
  ctx.lineTo(lx, ly - r * 0.3);
  ctx.stroke();
  ctx.fillStyle = '#3a2c10';
  roundRect(ctx, lx - r * 0.26, ly - r * 0.34, r * 0.52, r * 0.68, 3);
  ctx.fill();
  ctx.fillStyle = PALETTE.goldBright;
  roundRect(ctx, lx - r * 0.17, ly - r * 0.24, r * 0.34, r * 0.48, 2);
  ctx.fill();
  ctx.restore();
  return { x, y };
}

function drawLanternLight(ctx, state, geo, at) {
  const radius = geo.cell * 4.6;
  const flicker = 1 + Math.sin(state.animTime * 7.3) * 0.02 + Math.sin(state.animTime * 13.7) * 0.012;
  const grad = ctx.createRadialGradient(at.x, at.y, geo.cell * 0.6, at.x, at.y, radius * flicker);
  grad.addColorStop(0, 'rgba(255,214,130,0.20)');
  grad.addColorStop(0.55, 'rgba(255,190,90,0.07)');
  // Frozen screenshot tableaux get a gentler falloff so the explored
  // vault reads bright instead of sinking into black at the edges.
  grad.addColorStop(1, state.frozen ? 'rgba(4,6,16,0.16)' : 'rgba(4,6,16,0.42)');
  ctx.fillStyle = grad;
  ctx.fillRect(geo.x - 14, geo.y - 14, geo.w + 28, geo.h + 28);
}

function drawBoard(ctx, state) {
  const geo = boardGeometry(state.maze);
  drawFloorAndWalls(ctx, state, geo);
  drawPathPreview(ctx, state, geo);
  for (const gem of state.gems) {
    if (gem.taken || !state.explored.has(gem.i)) continue;
    const c = cellCenter(geo, state.maze, gem.i);
    drawGem(ctx, c.x, c.y, geo.cell * 0.31, state.animTime);
  }
  for (const key of state.keys) {
    if (key.taken || !key.seen) continue;
    const c = cellCenter(geo, state.maze, key.i);
    const halo = ctx.createRadialGradient(c.x, c.y, 1, c.x, c.y, geo.cell * 0.9);
    halo.addColorStop(0, 'rgba(255,217,122,0.5)');
    halo.addColorStop(1, 'rgba(255,217,122,0)');
    ctx.fillStyle = halo;
    ctx.fillRect(c.x - geo.cell, c.y - geo.cell, geo.cell * 2, geo.cell * 2);
    drawSunKey(ctx, c.x, c.y, geo.cell * 0.38, state.animTime);
  }
  drawExitDoor(ctx, state, geo);
  // Shades glow in the dark: you always see them coming, fair and square.
  for (const shade of state.shades) {
    const x = geo.x + (shade.x + 0.5) * geo.cell;
    const y = geo.y + (shade.y + 0.5) * geo.cell;
    drawShade(ctx, x, y, geo.cell * 0.41, state.animTime, shade.hunting);
  }
  const at = drawPlayer(ctx, state, geo);
  drawLanternLight(ctx, state, geo, at);
  if (state.flash > 0) {
    ctx.fillStyle = 'rgba(255,60,80,' + (state.flash * 0.28).toFixed(3) + ')';
    ctx.fillRect(0, 0, VIEW.sideX, VIEW.height);
  }
  return geo;
}

// ---- sidebar ----
function statBlock(ctx, x, y, label, value, color) {
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.faint;
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText(label, x, y);
  ctx.fillStyle = color || PALETTE.ink;
  ctx.font = '800 27px system-ui, sans-serif';
  ctx.fillText(value, x, y + 28);
}

function drawMinimap(ctx, state, x, y, w, h) {
  const { maze, explored } = state;
  roundRect(ctx, x, y, w, h, 8);
  ctx.fillStyle = '#0d1224';
  ctx.fill();
  ctx.strokeStyle = PALETTE.panelEdge;
  ctx.lineWidth = 1;
  ctx.stroke();
  const cw = w / maze.width, ch = h / maze.height;
  ctx.fillStyle = '#5a6ea6';
  for (const i of explored) {
    ctx.fillRect(x + cellX(maze, i) * cw + 0.5, y + cellY(maze, i) * ch + 0.5, cw - 1, ch - 1);
  }
  const dot = (i, color, r) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + (cellX(maze, i) + 0.5) * cw, y + (cellY(maze, i) + 0.5) * ch, r, 0, Math.PI * 2);
    ctx.fill();
  };
  for (const gem of state.gems) if (!gem.taken && explored.has(gem.i)) dot(gem.i, PALETTE.gem, 2.2);
  for (const key of state.keys) if (!key.taken && key.seen) dot(key.i, PALETTE.goldBright, 3.4);
  if (state.seenExit) dot(state.exit, PALETTE.good, 4);
  for (const shade of state.shades) {
    if (explored.has(shade.cell)) dot(shade.cell, PALETTE.shade, 3);
  }
  dot(state.player.cell, '#ffffff', 3.6);
  dot(state.player.cell, PALETTE.gold, 2.4);
}

function wrapText(ctx, text, x, y, maxWidth, lineHeight, maxLines) {
  const words = text.split(' ');
  let line = '', lines = 0;
  for (const word of words) {
    const trial = line ? line + ' ' + word : word;
    if (ctx.measureText(trial).width > maxWidth && line) {
      ctx.fillText(line, x, y + lines * lineHeight);
      lines++;
      if (lines >= maxLines) return lines;
      line = word;
    } else line = trial;
  }
  if (line && lines < maxLines) { ctx.fillText(line, x, y + lines * lineHeight); lines++; }
  return lines;
}

function drawSidebar(ctx, state, hoverKey) {
  const x = VIEW.sideX;
  ctx.fillStyle = PALETTE.panel;
  ctx.fillRect(x, 0, VIEW.width - x, VIEW.height);
  ctx.fillStyle = '#232d4d';
  ctx.fillRect(x, 0, 2, VIEW.height);
  const cx = x + SIDE_PAD;
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.goldBright;
  ctx.font = '800 29px Georgia, serif';
  ctx.fillText('LANTERN VAULT', cx, 42);
  ctx.fillStyle = PALETTE.muted;
  ctx.font = '600 15px system-ui, sans-serif';
  ctx.fillText(state.levelName, cx, 66);
  ctx.textAlign = 'right';
  ctx.fillStyle = PALETTE.faint;
  ctx.fillText('Vault ' + (state.levelIndex + 1) + ' / ' + state.levelCount, cx + SIDE_W, 66);
  ctx.textAlign = 'left';

  const col2 = cx + SIDE_W / 2 + 8;
  statBlock(ctx, cx, 96, 'TIME', formatTime(state.elapsed));
  statBlock(ctx, col2, 96, 'STEPS', String(state.steps));
  statBlock(ctx, cx, 150, 'SUN-KEYS', state.keysGot + ' / ' + state.keys.length, PALETTE.goldBright);
  statBlock(ctx, col2, 150, 'GEMS', state.gemsGot + ' / ' + state.gems.length, PALETTE.gem);
  statBlock(ctx, cx, 204, 'SCORE', String(state.score), PALETTE.good);
  if (state.best > 0) {
    ctx.fillStyle = PALETTE.faint;
    ctx.font = '600 13px system-ui, sans-serif';
    ctx.fillText('best ' + state.best, col2, 232);
  }

  ctx.fillStyle = PALETTE.ink;
  ctx.font = '600 14.5px system-ui, sans-serif';
  wrapText(ctx, state.goalLine, cx, 258, SIDE_W, 18, 2);
  ctx.fillStyle = PALETTE.teal;
  ctx.textAlign = 'left';
  // Shrink to fit the sidebar rather than ever clipping at the edge.
  let compassSize = 14;
  ctx.font = '600 ' + compassSize + 'px system-ui, sans-serif';
  while (ctx.measureText(state.compassLine).width > SIDE_W && compassSize > 11) {
    compassSize -= 0.5;
    ctx.font = '600 ' + compassSize + 'px system-ui, sans-serif';
  }
  ctx.fillText(state.compassLine, cx, 300);

  ctx.fillStyle = PALETTE.faint;
  ctx.font = '700 11px system-ui, sans-serif';
  ctx.fillText('MAP - FILLS AS YOU EXPLORE', cx, 326);
  drawMinimap(ctx, state, cx, 334, SIDE_W, 148);

  ctx.fillStyle = PALETTE.muted;
  ctx.font = 'italic 600 14px Georgia, serif';
  wrapText(ctx, state.message, cx, 504, SIDE_W, 18, 1);

  for (const b of layoutButtons(state)) {
    if (b.x >= VIEW.sideX) drawButton(ctx, b, hoverKey);
  }

  // Hints sit inside the sidebar under the buttons. textAlign must be
  // reset here: drawButton leaves it centred, which used to push these
  // lines left over the board and right off the canvas.
  ctx.textAlign = 'left';
  ctx.fillStyle = PALETTE.faint;
  ctx.font = '500 12.5px system-ui, sans-serif';
  ctx.fillText('WASD / arrows or click to move', cx, 652);
  ctx.fillText('P pause  ·  R restart  ·  M sound', cx, 672);
  ctx.fillText('Shift+S snapshot  ·  Seed ' + state.seed, cx, 692);
}

// ---- overlays ----
function overlayPanel(ctx, w, h) {
  ctx.fillStyle = 'rgba(5,8,18,0.72)';
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  const x = (VIEW.width - w) / 2, y = (VIEW.height - h) / 2;
  roundRect(ctx, x, y, w, h, 18);
  ctx.fillStyle = 'rgba(20,26,46,0.97)';
  ctx.fill();
  ctx.strokeStyle = PALETTE.gold;
  ctx.lineWidth = 1.5;
  ctx.stroke();
  return { x, y, w, h };
}

function centred(ctx, text, y, font, color) {
  ctx.textAlign = 'center';
  ctx.font = font;
  ctx.fillStyle = color;
  ctx.fillText(text, VIEW.width / 2, y);
}

function drawMenuOverlay(ctx, state) {
  overlayPanel(ctx, 700, 640);
  centred(ctx, 'LANTERN VAULT', 118, '800 54px Georgia, serif', PALETTE.goldBright);
  centred(ctx, 'Three sunken vaults. One lantern. Every sun-key, then the golden door.', 152,
    'italic 600 17px Georgia, serif', PALETTE.muted);
  const lines = [
    ['Move', 'WASD / arrow keys, or click a corridor and follow the dotted path'],
    ['Sun-keys', 'collect every one in the vault - the exit door counts them down'],
    ['Gems', 'optional sparkle: +50 score each, if you dare the detour'],
    ['Shades', 'purple ghosts patrol the dark; a touch costs you 8 seconds'],
    ['Map', 'the sidebar map fills in as you explore - trust it, and the compass'],
    ['Score', 'keys and gems pay; every second and step costs'],
  ];
  let y = 206;
  for (const [head, body] of lines) {
    ctx.textAlign = 'right';
    ctx.font = '800 16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.teal;
    ctx.fillText(head, VIEW.width / 2 - 190, y);
    ctx.textAlign = 'left';
    ctx.font = '500 16px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(body, VIEW.width / 2 - 172, y);
    y += 34;
  }
  centred(ctx, 'Vault I is gentle. Vault III hunts back.', 452, 'italic 600 16px Georgia, serif', PALETTE.gold);
  centred(ctx, 'Enter starts - P pauses - R restarts - M mutes - Shift+S saves a snapshot', 478,
    '500 13.5px system-ui, sans-serif', PALETTE.faint);
}

function drawPausedOverlay(ctx) {
  overlayPanel(ctx, 520, 380);
  centred(ctx, 'PAUSED', 268, '800 44px Georgia, serif', PALETTE.goldBright);
  centred(ctx, 'The lantern waits. The shades, politely, also wait.', 306,
    'italic 600 16px Georgia, serif', PALETTE.muted);
  centred(ctx, 'P or Esc to resume', 340, '500 14px system-ui, sans-serif', PALETTE.faint);
}

function drawClearedOverlay(ctx, state) {
  overlayPanel(ctx, 620, 420);
  centred(ctx, 'VAULT CLEARED', 238, '800 44px Georgia, serif', PALETTE.goldBright);
  centred(ctx, state.levelName + ' is behind you.', 276, 'italic 600 17px Georgia, serif', PALETTE.muted);
  centred(ctx, 'Time ' + formatTime(state.elapsed) + '    Steps ' + state.steps +
    '    Gems ' + state.gemsGot + ' / ' + state.gems.length, 330,
    '700 20px system-ui, sans-serif', PALETTE.ink);
  centred(ctx, 'Score so far: ' + state.score, 366, '800 24px system-ui, sans-serif', PALETTE.good);
  centred(ctx, 'The next vault is larger, darker, and better guarded.', 404,
    'italic 600 15px Georgia, serif', PALETTE.faint);
}

function drawWonOverlay(ctx, state) {
  overlayPanel(ctx, 700, 640);
  centred(ctx, 'YOU ESCAPED', 150, '800 54px Georgia, serif', PALETTE.goldBright);
  centred(ctx, 'All three vaults, every sun-key, and the lantern still lit.', 188,
    'italic 600 17px Georgia, serif', PALETTE.muted);
  const rows = [
    ['Total time', formatTime(state.totals.time)],
    ['Total steps', String(state.totals.steps)],
    ['Gems gathered', state.totals.gems + ' / ' + state.totals.gemsTotal],
    ['Final score', String(state.totals.score)],
  ];
  let y = 258;
  for (const [label, value] of rows) {
    ctx.textAlign = 'right';
    ctx.font = '600 19px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.muted;
    ctx.fillText(label, VIEW.width / 2 - 24, y);
    ctx.textAlign = 'left';
    ctx.font = '800 23px system-ui, sans-serif';
    ctx.fillStyle = PALETTE.ink;
    ctx.fillText(value, VIEW.width / 2 + 8, y);
    y += 46;
  }
  if (state.best > 0) {
    centred(ctx, state.totals.score >= state.best ? 'A new best score for this browser.' :
      'Best score: ' + state.best, 462, 'italic 600 16px Georgia, serif', PALETTE.gold);
  }
}

// Full frame. hoverKey (see buttonKey) is the button under the mouse.
export function drawScene(ctx, state, hoverKey) {
  const bg = ctx.createLinearGradient(0, 0, 0, VIEW.height);
  bg.addColorStop(0, '#10162a');
  bg.addColorStop(1, '#0a0e1c');
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, VIEW.width, VIEW.height);
  drawBoard(ctx, state);
  drawSidebar(ctx, state, hoverKey);
  if (state.screen === 'menu') drawMenuOverlay(ctx, state);
  else if (state.screen === 'paused') drawPausedOverlay(ctx);
  else if (state.screen === 'cleared') drawClearedOverlay(ctx, state);
  else if (state.screen === 'won') drawWonOverlay(ctx, state);
  if (state.screen !== 'playing') {
    for (const b of layoutButtons(state)) {
      if (b.x < VIEW.sideX) drawButton(ctx, b, hoverKey);
    }
  }
}
