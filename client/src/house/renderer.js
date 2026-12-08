// Draws the house each frame. The static background is cached in an offscreen canvas.
import { WORLD, WALL_FACE, ROOMS, WALLS, FURNITURE, WALL_DECOR, HOTSPOTS } from '../../../shared/world.js';
import { panicStage, panicLevel } from '../../../shared/constants.js';
import { drawAvatar, drawStocking, emoji } from './sprites.js';
import { drawTree, drawGiftPile } from './tree.js';
import { drawWall } from './wallCanvas.js';
import { art, img, onArtReady, drawObject, drawAnim, tilePattern } from './art.js';

const TREE_BOX = { x: 140, y: 200, w: 200, h: 320 };
const furn = id => FURNITURE.find(f => f.id === id);

let bg = null;
function background() {
  if (bg) return bg;
  bg = document.createElement('canvas');
  bg.width = WORLD.width; bg.height = WORLD.height;
  const ctx = bg.getContext('2d');

  // floors
  for (const r of ROOMS) {
    const pat = tilePattern(ctx, FLOOR_TILES[r.id], 2);
    if (pat) { ctx.fillStyle = pat; ctx.fillRect(r.x, r.y, r.w, r.h); continue; }
    ctx.fillStyle = r.floor;
    ctx.fillRect(r.x, r.y, r.w, r.h);
    if (r.id === 'living' || r.id === 'hall') {
      // wooden planks
      ctx.strokeStyle = 'rgba(0,0,0,0.12)'; ctx.lineWidth = 1;
      for (let y = r.y; y < r.y + r.h; y += 24) {
        ctx.beginPath(); ctx.moveTo(r.x, y); ctx.lineTo(r.x + r.w, y); ctx.stroke();
        for (let x = r.x + ((y / 24) % 2 ? 60 : 0); x < r.x + r.w; x += 120) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 24); ctx.stroke(); }
      }
    } else {
      // kitchen tiles
      for (let y = r.y; y < r.y + r.h; y += 40) for (let x = r.x; x < r.x + r.w; x += 40) {
        ctx.fillStyle = ((x + y) / 40) % 2 ? '#e8e2d5' : '#cfc6b4';
        ctx.fillRect(x, y, 40, 40);
      }
    }
  }
  // doorway thresholds
  ctx.fillStyle = '#a1887f';
  ctx.fillRect(1100, 400, 20, 120); ctx.fillRect(1100, 820, 20, 120); ctx.fillRect(1300, 620, 120, 20); ctx.fillRect(1600, 900, 20, 80);

  const slate = tilePattern(ctx, 'floors-b-lower', 2);
  if (slate) { ctx.fillStyle = slate; ctx.fillRect(1620, 840, 160, 240); }
  // rugs
  if (art.ready) {
    fit(ctx, 'rug', 400, 540, 420, 320);
    fit(ctx, 'runner', 1175, 690, 90, 330);
  } else {
  // living room rug
  ctx.fillStyle = '#7b241c';
  ctx.beginPath(); ctx.roundRect(420, 560, 380, 280, 30); ctx.fill();
  ctx.strokeStyle = '#f1c40f'; ctx.lineWidth = 4; ctx.setLineDash([12, 8]);
  ctx.beginPath(); ctx.roundRect(436, 576, 348, 248, 22); ctx.stroke(); ctx.setLineDash([]);
  // hall runner + door mat
  ctx.fillStyle = '#1f618d'; ctx.fillRect(1180, 700, 80, 300);
  ctx.fillStyle = '#5d4037'; ctx.fillRect(1430, 1040, 120, 40);
  ctx.fillStyle = '#d7ccc8'; ctx.font = 'bold 13px system-ui'; ctx.textAlign = 'center'; ctx.fillText('HO HO HO', 1490, 1065);
  // closet floor
  ctx.fillStyle = '#4e342e'; ctx.fillRect(1620, 840, 160, 240);
  }
  if (art.ready) fit(ctx, 'doormat', 1425, 1035, 130, 45);

  // north wall face: wallpaper per room
  const papers = [[0, 1100, '#7d2a2a', '#8e3333', 'walls-lower'], [1100, 1800, '#d5e8d4', '#c3dcc2', 'walls-upper']];
  for (const [x0, x1, a, b, tile] of papers) {
    const pat = tilePattern(ctx, tile, 2);
    if (pat) { ctx.fillStyle = pat; ctx.fillRect(x0, 0, x1 - x0, WALL_FACE); continue; }
    for (let x = x0; x < x1; x += 24) { ctx.fillStyle = (x / 24) % 2 ? a : b; ctx.fillRect(x, 0, 24, WALL_FACE); }
  }
  // wainscot & skirting
  ctx.fillStyle = 'rgba(0,0,0,0.15)'; ctx.fillRect(0, WALL_FACE - 40, 1800, 40);
  ctx.fillStyle = '#4e342e'; ctx.fillRect(0, WALL_FACE - 6, 1800, 6);
  ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(0, WALL_FACE, 1800, 6); // shadow on floor

  // walls (top-down)
  for (const w of WALLS) {
    if (w.y === 0 && w.h === WALL_FACE) continue;
    ctx.fillStyle = '#3e2723'; ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = '#5d4037'; ctx.fillRect(w.x, w.y, w.w, Math.min(6, w.h));
  }

  // window frames (interiors are dynamic)
  for (const win of art.ready ? [] : WALL_DECOR.windows) {
    ctx.fillStyle = '#ecf0f1'; ctx.fillRect(win.x - 6, win.y - 6, win.w + 12, win.h + 12);
    ctx.fillStyle = '#bdc3c7'; ctx.fillRect(win.x - 10, win.y + win.h + 4, win.w + 20, 8);
  }
  // drawing frame
  const fr = WALL_DECOR.drawingFrame;
  {
  // chunky pixel-style gilded frame
  ctx.fillStyle = '#5c3d0a'; ctx.fillRect(fr.x - 12, fr.y - 12, fr.w + 24, fr.h + 24);
  ctx.fillStyle = '#d4a017'; ctx.fillRect(fr.x - 10, fr.y - 10, fr.w + 20, fr.h + 20);
  ctx.fillStyle = '#f7d774'; ctx.fillRect(fr.x - 10, fr.y - 10, fr.w + 20, 3); ctx.fillRect(fr.x - 10, fr.y - 10, 3, fr.h + 20);
  ctx.fillStyle = '#9a6b0a'; ctx.fillRect(fr.x - 10, fr.y + fr.h + 7, fr.w + 20, 3); ctx.fillRect(fr.x + fr.w + 7, fr.y - 10, 3, fr.h + 20);
  for (const [cx, cy] of [[fr.x - 6, fr.y - 6], [fr.x + fr.w + 6, fr.y - 6], [fr.x - 6, fr.y + fr.h + 6], [fr.x + fr.w + 6, fr.y + fr.h + 6]]) {
    ctx.fillStyle = '#fff3b0'; ctx.fillRect(cx - 3, cy - 3, 6, 6); ctx.fillStyle = '#c0392b'; ctx.fillRect(cx - 1, cy - 1, 2, 2);
  }
  ctx.fillStyle = "#7d6608"; ctx.fillRect(fr.x - 3, fr.y - 3, fr.w + 6, fr.h + 6);
  }

  // fireplace (brick chimney breast on the wall face + hearth on the floor)
  if (art.ready) { fit(ctx, 'fireplace', FIREPLACE.x, FIREPLACE.y, FIREPLACE.w, FIREPLACE.h); if (img('obj:wall-cabinets')) fit(ctx, 'wall-cabinets', 1150, 8, 300, 70); }
  else {
  ctx.fillStyle = '#922b21'; ctx.fillRect(600, 40, 200, 160);
  ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 1;
  for (let y = 40; y < 200; y += 10) { ctx.beginPath(); ctx.moveTo(600, y); ctx.lineTo(800, y); ctx.stroke();
    for (let x = 600 + ((y / 10) % 2 ? 10 : 0); x < 800; x += 20) { ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x, y + 10); ctx.stroke(); } }
  ctx.fillStyle = '#1c1c1c'; ctx.beginPath(); ctx.roundRect(640, 122, 120, 66, [30, 30, 0, 0]); ctx.fill();
  ctx.fillStyle = '#7f8c8d'; ctx.fillRect(590, 186, 220, 16);
  const m = WALL_DECOR.mantle;
  ctx.fillStyle = '#5d4037'; ctx.fillRect(m.x, m.y, m.w, m.h);
  ctx.fillStyle = '#3e2723'; ctx.fillRect(m.x, m.y + m.h, m.w, 4);
  }

  if (!art.ready) drawFurnitureFallback(ctx);

  // room labels
  ctx.font = 'bold 15px system-ui'; ctx.fillStyle = 'rgba(255,255,255,0.35)'; ctx.textAlign = 'left';
  ctx.fillText('LIVING ROOM', 40, 1070); ctx.fillText('KITCHEN', 1140, 600); ctx.fillText('HALLWAY', 1140, 670);
  ctx.save(); ctx.font = 'bold 11px system-ui'; ctx.fillText('UTILITY', 1630, 1075); ctx.restore();
  return bg;
}

const FLOOR_TILES = { living: 'floors-a-lower', kitchen: 'floors-a-upper', hall: 'floors-b-upper' };
// fireplace sprite box on the wall face; FIRE is where the flames sit inside its firebox
const FIREPLACE = { x: 585, y: 18, w: 230, h: 186 };
const FIRE = { x: 700, bottom: 192, w: 80, h: 56 };

/** Fit an object sprite in a box keeping its aspect, bottom-centre anchored. */
function fit(ctx, id, x, y, w, h) {
  const im = img(`obj:${id}`);
  if (!im) return false;
  const k = Math.min(w / im.width, h / im.height);
  return drawObject(ctx, id, x + w / 2, y + h, k);
}
/** Stretch a sprite to an exact rect (frames, wall pieces). */
function stretch(ctx, id, x, y, w, h) {
  const im = img(`obj:${id}`);
  if (!im) return false;
  ctx.save(); ctx.imageSmoothingEnabled = false; ctx.drawImage(im, x, y, w, h); ctx.restore();
  return true;
}

// Pixel-art furniture, y-sorted with avatars so people walk behind and in front of it.
// width = world width the sprite is scaled to; it stands on the bottom edge of its footprint (+ dy).
const PROPS = [
  { art: 'sofa', furn: 'sofa', width: 290, dy: 8 },
  { art: 'coffee-table', furn: 'coffee-table', width: 160, dy: 6 },
  { art: 'armchair', furn: 'armchair', width: 112, dy: 6 },
  { art: 'bookshelf', furn: 'bookshelf', width: 96, dy: 6 },
  { art: 'piano', furn: 'piano', width: 190, dy: 6 },
  { art: 'lamp', furn: 'lamp', width: 44, dy: 4 },
  { art: 'poinsettia', at: [575, 214], width: 40 },
  { art: 'poinsettia', at: [830, 214], width: 40 },
  { art: 'counter', furn: 'counter', width: 440, dy: 10 },
  { art: 'fridge', furn: 'fridge', width: 104, dy: 6 },
  { art: 'island', furn: 'island', width: 250, dy: 8 },
  { art: 'dining-table', furn: 'table', width: 190, dy: 10 },
  { art: 'coat-rack', furn: 'coat-rack', width: 66, dy: 4 },
  { art: 'boots', furn: 'shoe-rack', width: 130, dy: 2 },
  { art: 'console', furn: 'console', width: 140, dy: 6 },
  { art: 'boxes', furn: 'boxes', width: 96, dy: 6 },
  { art: 'broom', at: [1650, 1075], width: 44 },
  { art: 'present-red', at: [1000, 300], width: 30 },
  { art: 'present-green', at: [1030, 312], width: 26 },
  { art: 'present-blue', at: [1012, 330], width: 28 },
];
function propPlacement(p) {
  const im = img(`obj:${p.art}`);
  if (!im) return null;
  let cx, bottom;
  if (p.at) [cx, bottom] = p.at;
  else { const f = furn(p.furn); cx = f.x + f.w / 2; bottom = f.y + f.h + (p.dy ?? 0); }
  return { cx, bottom, k: p.width / im.width };
}

onArtReady(() => { bg = null; });

function drawFurnitureFallback(ctx) {
  // kitchen: counter with cabinets, fridge, island, table
  const counter = furn('counter');
  ctx.fillStyle = '#a04000'; ctx.fillRect(counter.x, 70, counter.w, WALL_FACE - 70); // upper cabinets on wall face
  for (let x = counter.x + 4; x < counter.x + counter.w; x += 70) { ctx.strokeStyle = '#6e2c00'; ctx.strokeRect(x, 76, 64, 50); }
  ctx.fillStyle = '#7f8c8d'; ctx.fillRect(counter.x, counter.y, counter.w, counter.h);
  ctx.fillStyle = '#95a5a6'; ctx.fillRect(counter.x, counter.y, counter.w, 10);
  ctx.fillStyle = '#34495e'; ctx.fillRect(counter.x + 280, counter.y + 14, 60, 26); // stove
  ctx.fillStyle = '#e74c3c'; for (const dx of [292, 322]) { ctx.beginPath(); ctx.arc(counter.x + dx, counter.y + 27, 7, 0, Math.PI * 2); ctx.stroke(); }
  const fridge = furn('fridge');
  ctx.fillStyle = '#ecf0f1'; ctx.fillRect(fridge.x, 30, fridge.w, fridge.y + fridge.h - 30);
  ctx.strokeStyle = '#95a5a6'; ctx.strokeRect(fridge.x, 30, fridge.w, fridge.y + fridge.h - 30);
  ctx.beginPath(); ctx.moveTo(fridge.x, 110); ctx.lineTo(fridge.x + fridge.w, 110); ctx.stroke();
  ctx.fillStyle = '#bdc3c7'; ctx.fillRect(fridge.x + 8, 70, 4, 30); ctx.fillRect(fridge.x + 8, 120, 4, 40);
  emoji(ctx, '📝', fridge.x + 55, 75, 22); emoji(ctx, '🧲', fridge.x + 30, 140, 16);

  const island = furn('island');
  ctx.fillStyle = '#5d4037'; ctx.fillRect(island.x, island.y - 30, island.w, island.h + 30);
  ctx.fillStyle = '#d7ccc8'; ctx.fillRect(island.x - 6, island.y - 36, island.w + 12, 34);
  emoji(ctx, '🦃', island.x + 50, island.y - 22, 26);
  emoji(ctx, '🥧', island.x + 110, island.y - 22, 22);
  emoji(ctx, '🥗', island.x + 170, island.y - 22, 22);
  const table = furn('table');
  ctx.fillStyle = '#8d6e63'; ctx.beginPath(); ctx.roundRect(table.x, table.y, table.w, table.h, 10); ctx.fill();
  ctx.fillStyle = '#ecf0f1'; ctx.fillRect(table.x + 10, table.y + 10, table.w - 20, table.h - 20);
  emoji(ctx, '🕯️', table.x + table.w / 2, table.y + table.h / 2, 20);

  // living room furniture
  const sofa = furn('sofa');
  ctx.fillStyle = '#1a5276'; ctx.beginPath(); ctx.roundRect(sofa.x, sofa.y, sofa.w, sofa.h, 14); ctx.fill();
  ctx.fillStyle = '#21618c'; ctx.beginPath(); ctx.roundRect(sofa.x + 14, sofa.y + 8, sofa.w - 28, sofa.h - 32, 8); ctx.fill();
  ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.roundRect(sofa.x + 30, sofa.y + 12, 34, 24, 6); ctx.fill();
  ctx.fillStyle = '#27ae60'; ctx.beginPath(); ctx.roundRect(sofa.x + sofa.w - 64, sofa.y + 12, 34, 24, 6); ctx.fill();
  const ct = furn('coffee-table');
  ctx.fillStyle = '#6d4c41'; ctx.beginPath(); ctx.roundRect(ct.x, ct.y, ct.w, ct.h, 8); ctx.fill();
  emoji(ctx, '🍪', ct.x + 40, ct.y + 30, 20); emoji(ctx, '🥛', ct.x + 90, ct.y + 28, 20);
  const arm = furn('armchair');
  ctx.fillStyle = '#7d3c98'; ctx.beginPath(); ctx.roundRect(arm.x, arm.y, arm.w, arm.h, 16); ctx.fill();
  ctx.fillStyle = '#9b59b6'; ctx.beginPath(); ctx.roundRect(arm.x + 12, arm.y + 12, arm.w - 24, arm.h - 30, 10); ctx.fill();
  const bs = furn('bookshelf');
  ctx.fillStyle = '#4e342e'; ctx.fillRect(bs.x, bs.y, bs.w, bs.h);
  const bookCols = ['#c0392b', '#2980b9', '#27ae60', '#f39c12', '#8e44ad'];
  for (let y = bs.y + 8; y < bs.y + bs.h - 10; y += 30) for (let k = 0; k < 4; k++) {
    ctx.fillStyle = bookCols[(y + k) % 5]; ctx.fillRect(bs.x + 8 + k * 12, y, 10, 22);
  }

  // hall: coat rack, shoe rack, front door, closet boxes
  const cr = furn('coat-rack');
  ctx.fillStyle = '#5d4037'; ctx.beginPath(); ctx.arc(cr.x + 25, cr.y + 25, 22, 0, Math.PI * 2); ctx.fill();
  emoji(ctx, '🧥', cr.x + 25, cr.y + 22, 26);
  const sr = furn('shoe-rack');
  ctx.fillStyle = '#6d4c41'; ctx.fillRect(sr.x, sr.y, sr.w, sr.h);
  emoji(ctx, '👢', sr.x + 25, sr.y + 20, 20); emoji(ctx, '🥾', sr.x + 60, sr.y + 20, 20); emoji(ctx, '👟', sr.x + 95, sr.y + 20, 20);
  ctx.fillStyle = '#a04000'; ctx.fillRect(1440, 1080, 100, 20); // front door
  ctx.fillStyle = '#f1c40f'; ctx.beginPath(); ctx.arc(1525, 1090, 4, 0, Math.PI * 2); ctx.fill();
  const bx = furn('boxes');
  ctx.fillStyle = '#c8a165'; ctx.fillRect(bx.x, bx.y, 44, 40); ctx.fillRect(bx.x + 36, bx.y + 18, 44, 42);
  ctx.strokeStyle = '#8d6e3f'; ctx.strokeRect(bx.x, bx.y, 44, 40); ctx.strokeRect(bx.x + 36, bx.y + 18, 44, 42);
  ctx.fillStyle = '#5d4037'; ctx.font = '10px system-ui'; ctx.fillText('DECOR', bx.x + 22, bx.y + 24);
  emoji(ctx, '🧹', 1640, 1050, 26);

}

// ------------------------------------------------------------------ dynamic parts

const flakes = Array.from({ length: 160 }, (_, i) => ({ x: (i * 97.3) % 1, y: (i * 53.7) % 1, s: 1 + (i % 3), v: 0.3 + (i % 5) * 0.12 }));

function drawSnow(ctx, w, t, stage, reduceMotion, density, wind) {
  ctx.save();
  ctx.beginPath(); ctx.rect(w.x, w.y, w.w, w.h); ctx.clip();
  if (stage === 'panic') { ctx.fillStyle = 'rgba(20,20,30,0.35)'; ctx.fillRect(w.x, w.y, w.w, w.h); }
  ctx.fillStyle = '#fff';
  const n = Math.floor(flakes.length * density * 0.6);
  const tt = reduceMotion ? 0 : t;
  for (let i = 0; i < n; i++) {
    const f = flakes[i];
    const fy = (f.y + tt * f.v * (stage === 'panic' ? 2.5 : 0.6)) % 1;
    const fx = (f.x + tt * wind * f.v * 0.3 + Math.sin(tt + i) * 0.01 + 1) % 1;
    ctx.globalAlpha = 0.8;
    ctx.fillRect(Math.round(w.x + fx * w.w), Math.round(w.y + fy * w.h), 2, 2);
  }
  ctx.restore();
}

function drawWindows(ctx, t, stage, reduceMotion) {
  const density = { cozy: 0.25, festive: 0.4, hectic: 0.6, panic: 1, arrived: 0.5 }[stage];
  const wind = stage === 'panic' ? 1.6 : stage === 'hectic' ? 0.5 : 0.15;
  for (const w of WALL_DECOR.windows) {
    if (art.ready && stretch(ctx, 'window', w.x - 10, w.y - 10, w.w + 20, w.h + 22)) {
      drawSnow(ctx, { x: w.x + 6, y: w.y + 4, w: w.w - 12, h: w.h - 8 }, t, stage, reduceMotion, density, wind, true);
      continue;
    }
    ctx.save();
    ctx.beginPath(); ctx.rect(w.x, w.y, w.w, w.h); ctx.clip();
    const g = ctx.createLinearGradient(0, w.y, 0, w.y + w.h);
    g.addColorStop(0, stage === 'panic' ? '#1b2631' : '#0b1d3a'); g.addColorStop(1, '#2e4a7d');
    ctx.fillStyle = g; ctx.fillRect(w.x, w.y, w.w, w.h);
    ctx.fillStyle = '#fdfefe'; ctx.fillRect(w.x, w.y + w.h - 12, w.w, 12); // snow bank
    ctx.fillStyle = '#fff';
    const n = Math.floor(flakes.length * density);
    for (let i = 0; i < n; i++) {
      const f = flakes[i];
      const tt = reduceMotion ? 0 : t;
      const fy = (f.y + tt * f.v * (stage === 'panic' ? 2.5 : 0.6)) % 1;
      const fx = (f.x + tt * wind * f.v * 0.3 + Math.sin(tt + i) * 0.01) % 1;
      ctx.globalAlpha = 0.85;
      ctx.fillRect(w.x + fx * w.w, w.y + fy * w.h, f.s, f.s);
    }
    ctx.globalAlpha = 1;
    ctx.restore();
    ctx.fillStyle = '#ecf0f1';
    ctx.fillRect(w.x + w.w / 2 - 2, w.y, 4, w.h); ctx.fillRect(w.x, w.y + w.h / 2 - 2, w.w, 4);
  }
}

function drawStringLights(ctx, t, stage, grinch) {
  const speed = { cozy: 1, festive: 2, hectic: 5, panic: 10, arrived: 3 }[stage];
  const cols = grinch ? ['#39ff14', '#1e8449'] : ['#ff4d4d', '#ffd60a', '#4dabff', '#5cff7a', '#ff9f1c'];
  ctx.strokeStyle = '#145a32'; ctx.lineWidth = 2;
  ctx.beginPath();
  for (let x = 20; x <= 1080; x += 40) { const y = 8 + (((x - 20) / 40) % 2 ? 8 : 0); x === 20 ? ctx.moveTo(x, y) : ctx.quadraticCurveTo(x - 20, y + 10, x, y); }
  ctx.stroke();
  for (let k = 0, x = 20; x <= 1080; x += 40, k++) {
    const on = (Math.floor(t * speed) + k) % 3 !== 0;
    const c = cols[k % cols.length];
    ctx.fillStyle = on ? c : '#333';
    if (on) { ctx.shadowColor = c; ctx.shadowBlur = 8; }
    ctx.beginPath(); ctx.ellipse(x, 16 + ((k % 2) ? 8 : 0), 3.5, 5, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }
}

function drawFire(ctx, t, stage, grinch) {
  if (art.ready && img('obj:fireplace')) {
    const k = { cozy: 0.85, festive: 1, hectic: 1.1, panic: 1.3, arrived: 1.1 }[stage];
    const id = grinch ? 'flames-green' : 'flames';
    const glow = ctx.createRadialGradient(FIRE.x, FIRE.bottom - 10, 4, FIRE.x, FIRE.bottom - 10, 60);
    glow.addColorStop(0, grinch ? 'rgba(57,255,20,0.45)' : 'rgba(255,170,50,0.5)'); glow.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = glow; ctx.fillRect(FIRE.x - 60, FIRE.bottom - 70, 120, 70);
    if (!drawAnim(ctx, id, t, FIRE.x, FIRE.bottom, 1.6 * k)) {
      const im = img(`obj:${id}`);
      if (im) {
        // no animation strip: fake a flicker by squashing the still sprite
        const sy = 1 + Math.sin(t * 9) * 0.06 + Math.sin(t * 23) * 0.04;
        ctx.save(); ctx.imageSmoothingEnabled = false;
        ctx.translate(FIRE.x, FIRE.bottom); ctx.scale(1.6 * k * (2 - sy), 1.6 * k * sy);
        ctx.drawImage(im, -im.width / 2, -im.height); ctx.restore();
      }
    }
    const fl = ctx.createRadialGradient(700, 230, 10, 700, 230, 220);
    fl.addColorStop(0, grinch ? 'rgba(57,255,20,0.14)' : 'rgba(255,170,60,0.16)'); fl.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fl; ctx.fillRect(480, 160, 440, 300);
    return;
  }
  const intensity = { cozy: 0.7, festive: 0.85, hectic: 1, panic: 1.25, arrived: 1 }[stage];
  const cols = grinch ? ['#0b5345', '#1e8449', '#39ff14'] : ['#922b21', '#e67e22', '#f9e79f'];
  ctx.save();
  ctx.beginPath(); ctx.roundRect(640, 122, 120, 66, [30, 30, 0, 0]); ctx.clip();
  // glow
  const g = ctx.createRadialGradient(700, 188, 5, 700, 188, 70);
  g.addColorStop(0, grinch ? 'rgba(57,255,20,0.5)' : 'rgba(255,160,40,0.55)'); g.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = g; ctx.fillRect(640, 122, 120, 66);
  // logs
  ctx.fillStyle = '#4e342e'; ctx.fillRect(660, 176, 80, 8); ctx.fillRect(672, 170, 56, 7);
  cols.forEach((c, layer) => {
    ctx.fillStyle = c;
    ctx.beginPath();
    ctx.moveTo(656, 180);
    for (let i = 0; i <= 10; i++) {
      const x = 656 + i * 8.8;
      const h = (28 - layer * 7) * intensity * (0.6 + 0.4 * Math.abs(Math.sin(t * (5 + layer) + i * 1.7)));
      ctx.lineTo(x, 180 - h * (1 - Math.abs(i - 5) / 7));
    }
    ctx.lineTo(744, 180); ctx.closePath(); ctx.fill();
  });
  ctx.restore();
  // warm light on the floor
  const fl = ctx.createRadialGradient(700, 230, 10, 700, 230, 220);
  fl.addColorStop(0, grinch ? 'rgba(57,255,20,0.14)' : 'rgba(255,170,60,0.16)'); fl.addColorStop(1, 'rgba(0,0,0,0)');
  ctx.fillStyle = fl; ctx.fillRect(480, 160, 440, 300);
}

/** Positions of stocking hooks along the mantle. */
export function stockingHooks(slots) {
  const m = WALL_DECOR.mantle;
  const scale = Math.min(0.72, (m.w - 10) / slots / 30);
  const step = (m.w - 16) / slots;
  return Array.from({ length: slots }, (_, i) => ({ x: m.x + 10 + step * (i + 0.5), y: m.y + m.h, scale }));
}

function drawStockings(ctx, data, t, grinch) {
  const hooks = stockingHooks(data.stockingSlots);
  for (const h of hooks) { ctx.fillStyle = '#f1c40f'; ctx.fillRect(h.x - 1.5, h.y - 2, 3, 5); }
  for (const s of data.stockings) {
    const h = hooks[s.slot];
    if (!h) continue;
    drawStocking(ctx, s, h.x, h.y + 2, { scale: h.scale, upsideDown: grinch, label: false });
    if (s.count > 0) {
      const by = grinch ? h.y + 2 : h.y + 40 * h.scale;
      ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(h.x + 9, by, 6, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#fff'; ctx.font = 'bold 8px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      ctx.fillText(String(Math.min(99, s.count)), h.x + 9, by + 0.5);
    }
    if (s.hasCoal) {
      for (let k = 0; k < 3; k++) {
        const ph = (t * 0.6 + k / 3) % 1;
        ctx.fillStyle = `rgba(140,140,140,${0.45 * (1 - ph)})`;
        ctx.beginPath(); ctx.arc(h.x + Math.sin(t * 2 + k) * 4, h.y - ph * 30, 3 + ph * 6, 0, Math.PI * 2); ctx.fill();
      }
    }
  }
}

function drawPanicMeter(ctx, msLeft, stage, t) {
  const p = WALL_DECOR.panicMeter;
  ctx.fillStyle = '#2c3e50'; ctx.beginPath(); ctx.roundRect(p.x, p.y, p.w, p.h, 8); ctx.fill();
  ctx.strokeStyle = '#f1c40f'; ctx.lineWidth = 2; ctx.stroke();
  const cx = p.x + p.w / 2, cy = p.y + 58, r = 32;
  if (art.ready && stretch(ctx, 'gauge', cx - 38, cy - 38, 76, 76)) { /* dial art */ } else {
  const segs = [['#27ae60', 0, 0.45], ['#f1c40f', 0.45, 0.7], ['#e67e22', 0.7, 0.88], ['#e74c3c', 0.88, 1]];
  for (const [c, a, b] of segs) {
    ctx.strokeStyle = c; ctx.lineWidth = 8;
    ctx.beginPath(); ctx.arc(cx, cy, r, Math.PI + a * Math.PI, Math.PI + b * Math.PI); ctx.stroke();
  }
  }
  let lvl = panicLevel(msLeft);
  if (stage === 'panic') lvl = Math.min(1, lvl + Math.sin(t * 30) * 0.02);
  const ang = Math.PI + lvl * Math.PI;
  ctx.strokeStyle = '#ecf0f1'; ctx.lineWidth = 2.5;
  ctx.beginPath(); ctx.moveTo(cx, cy); ctx.lineTo(cx + Math.cos(ang) * (r - 4), cy + Math.sin(ang) * (r - 4)); ctx.stroke();
  ctx.fillStyle = '#ecf0f1'; ctx.beginPath(); ctx.arc(cx, cy, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#ecf0f1'; ctx.font = 'bold 9px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'alphabetic';
  ctx.fillText('PANIC', cx, p.y + 13);
  ctx.font = 'bold 11px ui-monospace, monospace';
  ctx.fillText(formatCountdown(msLeft, true), cx, p.y + p.h - 12);
}

export function formatCountdown(ms, short = false) {
  if (ms <= 0) return short ? 'NOW!' : "It's Christmas! 🎉";
  const d = Math.floor(ms / 86_400_000), h = Math.floor(ms / 3_600_000) % 24, m = Math.floor(ms / 60_000) % 60, s = Math.floor(ms / 1000) % 60;
  if (short) return d > 0 ? `${d}d ${h}h` : `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  return d > 0 ? `${d}d ${h}h ${m}m` : `${h}h ${m}m ${s}s`;
}

function drawFuseBox(ctx, grinch, near, t) {
  const h = HOTSPOTS.find(x => x.id === 'fusebox').click;
  if (art.ready && stretch(ctx, grinch ? 'fusebox-down' : 'fusebox', h.x - 2, h.y, h.w - 4, h.h)) {
    if (near) {
      ctx.strokeStyle = `rgba(241,196,15,${0.5 + 0.5 * Math.sin(t * 6)})`; ctx.lineWidth = 3;
      ctx.strokeRect(h.x - 6, h.y - 4, h.w + 4, h.h + 8);
    }
    return;
  }
  ctx.fillStyle = '#7f8c8d'; ctx.fillRect(h.x, h.y, h.w - 10, h.h);
  ctx.strokeStyle = '#2c3e50'; ctx.lineWidth = 2; ctx.strokeRect(h.x, h.y, h.w - 10, h.h);
  ctx.fillStyle = '#f1c40f'; ctx.font = '14px system-ui'; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('⚡', h.x + 15, h.y + 14);
  ctx.fillStyle = grinch ? '#39ff14' : '#c0392b';
  ctx.fillRect(h.x + 9, grinch ? h.y + 40 : h.y + 28, 12, 12);
  if (near) {
    ctx.strokeStyle = `rgba(241,196,15,${0.5 + 0.5 * Math.sin(t * 6)})`; ctx.lineWidth = 3;
    ctx.strokeRect(h.x - 4, h.y - 4, h.w - 2, h.h + 8);
  }
}

function drawArcadeCabinet(ctx, t, grinch, near, reduceMotion) {
  const f = furn('arcade');
  if (!f) return;
  const x = f.x + 2, y = f.y - 62, w = f.w - 4, h = f.h + 62;
  ctx.save();
  // floor shadow
  ctx.fillStyle = 'rgba(0,0,0,0.28)';
  ctx.beginPath(); ctx.ellipse(f.x + f.w / 2, f.y + f.h + 2, 36, 9, 0, 0, Math.PI * 2); ctx.fill();
  // cabinet body
  ctx.fillStyle = grinch ? '#1b261b' : '#8b1e1b';
  ctx.beginPath(); ctx.roundRect(x, y, w, h, [10, 10, 4, 4]); ctx.fill();
  ctx.strokeStyle = grinch ? '#39ff14' : '#d4ac0d';
  ctx.lineWidth = 2;
  ctx.stroke();
  // marquee
  ctx.fillStyle = grinch ? '#0d190d' : '#145a32';
  ctx.fillRect(x + 6, y + 7, w - 12, 16);
  ctx.fillStyle = grinch ? '#39ff14' : '#f9e79f';
  ctx.font = 'bold 9px ui-monospace, monospace';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  ctx.fillText('LEMMINGS', x + w / 2, y + 15);
  // CRT screen
  const sx = x + 8, sy = y + 27, sw = w - 16, sh = 38;
  ctx.fillStyle = '#0b1726';
  ctx.fillRect(sx, sy, sw, sh);
  ctx.fillStyle = grinch ? '#2ecc40' : '#d6eaf8';
  ctx.fillRect(sx, sy + sh - 10, sw, 10);
  // tiny animated marching elves on the CRT
  const phase = reduceMotion ? 0 : t;
  for (let i = 0; i < 3; i++) {
    const ex = sx + 6 + ((phase * 14 + i * 16) % (sw - 12));
    ctx.fillStyle = grinch ? '#39ff14' : '#27ae60';
    ctx.fillRect(Math.round(ex), sy + sh - 16, 4, 6);
    ctx.fillStyle = '#e74c3c';
    ctx.fillRect(Math.round(ex), sy + sh - 18, 4, 2);
  }
  // control deck + joystick + buttons
  ctx.fillStyle = '#2c3e50';
  ctx.fillRect(x + 4, y + 68, w - 8, 16);
  ctx.fillStyle = '#bdc3c7'; ctx.fillRect(x + 15, y + 70, 3, 7);
  ctx.fillStyle = grinch ? '#39ff14' : '#e74c3c';
  ctx.beginPath(); ctx.arc(x + 16.5, y + 69, 4, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#f1c40f'; ctx.beginPath(); ctx.arc(x + 39, y + 75, 3, 0, Math.PI * 2); ctx.fill();
  ctx.fillStyle = '#2ecc71'; ctx.beginPath(); ctx.arc(x + 49, y + 75, 3, 0, Math.PI * 2); ctx.fill();
  // coin door
  ctx.fillStyle = '#1c2833';
  ctx.fillRect(x + 16, y + 90, w - 32, 22);
  ctx.fillStyle = grinch ? '#39ff14' : '#e67e22';
  ctx.fillRect(x + 22, y + 96, 6, 8);
  ctx.fillRect(x + w - 28, y + 96, 6, 8);
  if (near) {
    ctx.strokeStyle = `rgba(241,196,15,${0.5 + 0.5 * Math.sin(t * 6)})`;
    ctx.lineWidth = 3;
    ctx.strokeRect(x - 4, y - 4, w + 8, h + 8);
  }
  ctx.restore();
}

// ------------------------------------------------------------------ frame

/**
 * @param ctx 2d context already transformed to world coordinates
 * @param f frame info: {t, now, data, me, users, avatars (render list), stage, msLeft, nearHotspot, hoverHotspot, prefs, footprints, giftPop}
 */
export function renderWorld(ctx, f) {
  const { t, data, stage, prefs } = f;
  const grinch = data.settings.grinch;
  ctx.drawImage(background(), 0, 0);

  drawStringLights(ctx, prefs.reduceMotion ? 0 : t, stage, grinch);
  drawWindows(ctx, t, stage, prefs.reduceMotion);
  const fr = WALL_DECOR.drawingFrame;
  drawWall(ctx, fr.x, fr.y, fr.w, fr.h);
  drawFire(ctx, t, stage, grinch);
  drawStockings(ctx, data, t, grinch);
  drawPanicMeter(ctx, f.msLeft, stage, t);
  drawFuseBox(ctx, grinch, f.nearHotspot === 'fusebox', t);

  // footprints
  for (const fp of f.footprints) {
    const age = (f.now - fp.at) / 15000;
    if (age >= 1) continue;
    ctx.fillStyle = `rgba(57,255,20,${0.85 * (1 - age)})`;
    ctx.shadowColor = '#39ff14'; ctx.shadowBlur = 10;
    ctx.beginPath(); ctx.ellipse(fp.x + (fp.i % 2 ? 5 : -5), fp.y, 4, 7, 0, 0, Math.PI * 2); ctx.fill();
    ctx.shadowBlur = 0;
  }

  // y-sorted: tree + gift pile + arcade + avatars
  const arcade = furn('arcade');
  const drawables = [
    { y: TREE_BOX.y + TREE_BOX.h, draw: () => {
      drawGiftPile(ctx, data.giftPile, TREE_BOX.x + TREE_BOX.w / 2, TREE_BOX.y + TREE_BOX.h + 16, { popAt: f.giftPop, now: f.now });
      drawTree(ctx, TREE_BOX.x, TREE_BOX.y, TREE_BOX.w, TREE_BOX.h, { grinch, ornaments: data.ornaments, users: data.users, t, ornSize: 15 });
    } },
    ...(arcade ? [{ y: arcade.y + arcade.h + 4, draw: () => drawArcadeCabinet(ctx, t, grinch, f.nearHotspot === 'arcade', prefs.reduceMotion) }] : []),
  ];
  if (art.ready) for (const p of PROPS) {
    const pl = propPlacement(p);
    if (pl) drawables.push({ y: pl.bottom - 6, draw: () => drawObject(ctx, p.art, pl.cx, pl.bottom, pl.k) });
  }
  for (const a of f.avatars) drawables.push({ y: a.y, draw: () => drawAvatarWithLabels(ctx, a, f) });
  drawables.sort((a, b) => a.y - b.y).forEach(d => d.draw());

  // hotspot highlight
  for (const h of HOTSPOTS) {
    const isNear = f.nearHotspot === h.id, isHover = f.hoverHotspot === h.id;
    if (!isNear && !isHover) continue;
    if (h.id === 'fusebox' && !isNear) continue; // keep it a little hidden
    ctx.save();
    ctx.strokeStyle = isNear ? 'rgba(241,196,15,0.9)' : 'rgba(255,255,255,0.6)';
    ctx.setLineDash([8, 6]); ctx.lineDashOffset = -t * 20; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.roundRect(h.click.x - 6, h.click.y - 6, h.click.w + 12, h.click.h + 12, 10); ctx.stroke();
    ctx.restore();
  }
}

function drawAvatarWithLabels(ctx, a, f) {
  const grinch = f.data.settings.grinch;
  drawAvatar(ctx, a.avatar, a.x, a.y, { dir: a.dir, t: f.t + a.phase, moving: a.moving, grinch, sleeping: a.sleeping, doodles: a.doodles });

  // name tag
  ctx.font = '600 11px system-ui, sans-serif';
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  const label = a.name + (a.isMe ? ' (you)' : '');
  const tw = ctx.measureText(label).width + 10;
  const ny = a.sleeping ? a.y + 14 : a.y + 12;
  const nx = a.sleeping ? a.x - 18 : a.x;
  ctx.fillStyle = a.isMe ? 'rgba(192,57,43,0.9)' : 'rgba(0,0,0,0.55)';
  ctx.beginPath(); ctx.roundRect(nx - tw / 2, ny - 8, tw, 16, 8); ctx.fill();
  ctx.fillStyle = '#fff'; ctx.fillText(label, nx, ny);

  if (a.sleeping) {
    for (let k = 0; k < 3; k++) {
      const ph = ((f.t * 0.5) + k / 3) % 1;
      ctx.globalAlpha = 1 - ph;
      ctx.fillStyle = grinch ? '#39ff14' : '#d6eaf8';
      ctx.font = `bold ${10 + ph * 8}px system-ui`;
      ctx.fillText('Z', a.x - 30 + ph * 14 + k * 4, a.y - 22 - ph * 30);
    }
    ctx.globalAlpha = 1;
  }

  const b = f.bubbles[a.id];
  if (b && b.until > f.now) drawBubble(ctx, a.sleeping ? a.x - 30 : a.x, a.sleeping ? a.y - 30 : a.y - 66, b.text, b.kind, f.data.settings.grinch);
}

function wrap(ctx, text, max) {
  const words = text.split(/\s+/);
  const lines = [];
  let cur = '';
  for (const w of words) {
    const next = cur ? `${cur} ${w}` : w;
    if (ctx.measureText(next).width > max && cur) { lines.push(cur); cur = w; } else cur = next;
  }
  if (cur) lines.push(cur);
  return lines.slice(0, 5).map(l => (ctx.measureText(l).width > max ? `${l.slice(0, 26)}…` : l));
}

function drawBubble(ctx, x, y, text, kind, grinch) {
  ctx.font = `${kind === 'snort' ? 'bold 14px' : '13px'} "Comic Sans MS","Comic Neue",cursive`;
  const lines = wrap(ctx, text, 170);
  const w = Math.max(...lines.map(l => ctx.measureText(l).width)) + 20;
  const h = lines.length * 16 + 12;
  const bx = x - w / 2, by = y - h;
  ctx.fillStyle = grinch ? '#1c1c1c' : '#ffffff';
  ctx.strokeStyle = grinch ? '#39ff14' : '#1c1c1c';
  ctx.lineWidth = 2;
  ctx.beginPath(); ctx.roundRect(bx, by, w, h, 12); ctx.fill(); ctx.stroke();
  ctx.beginPath(); ctx.moveTo(x - 6, by + h - 1); ctx.lineTo(x, by + h + 9); ctx.lineTo(x + 6, by + h - 1); ctx.fill();
  ctx.beginPath(); ctx.moveTo(x - 6, by + h); ctx.lineTo(x, by + h + 9); ctx.lineTo(x + 6, by + h); ctx.stroke();
  ctx.fillStyle = grinch ? '#39ff14' : '#111';
  ctx.textAlign = 'center'; ctx.textBaseline = 'top';
  lines.forEach((l, i) => ctx.fillText(l, x, by + 7 + i * 16));
}

export { TREE_BOX, panicStage };
