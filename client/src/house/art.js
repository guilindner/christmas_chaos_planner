// Pixel-art assets generated with PixelLab (see art/pixellab/). Everything degrades to the procedural sprites
// while the images load or if a file is missing, so the game never waits on art.

const BASE = `${import.meta.env?.BASE_URL ?? "/"}art/`;
export const art = { ready: false, manifest: null, images: {}, patterns: {} };
const listeners = new Set();
export const onArtReady = fn => { listeners.add(fn); return () => listeners.delete(fn); };

function loadImage(src) {
  return new Promise(resolve => {
    const im = new Image();
    im.onload = () => resolve(im);
    im.onerror = () => resolve(null);
    im.src = src;
  });
}

let started = false;
export function loadArt() {
  if (started || typeof window === 'undefined') return;
  started = true;
  fetch(`${BASE}manifest.json`).then(r => (r.ok ? r.json() : null)).then(async man => {
    if (!man) return;
    art.manifest = man;
    const jobs = [];
    const add = (key, path) => jobs.push(loadImage(BASE + path).then(im => { if (im) art.images[key] = im; }));
    for (const id of Object.keys(man.chars)) add(`char:${id}`, `chars/${id}.png`);
    for (const id of Object.keys(man.objects)) add(`obj:${id}`, `objects/${id}.png`);
    for (const id of man.tiles) add(`tile:${id}`, `tiles/${id}.png`);
    for (const id of Object.keys(man.icons)) add(`icon:${id}`, `icons/${id}.png`);
    for (const id of Object.keys(man.anims)) add(`anim:${id}`, `anims/${id}.png`);
    await Promise.all(jobs);
    art.ready = true;
    listeners.forEach(fn => fn());
  }).catch(() => {});
}

export const img = key => art.images[key] ?? null;

/** Draw an object sprite with its bottom-centre at (cx, bottom), `scale` world units per art pixel. */
export function drawObject(ctx, id, cx, bottom, scale = 2, { flip = false, alpha = 1 } = {}) {
  const im = img(`obj:${id}`);
  if (!im) return false;
  const w = im.width * scale, h = im.height * scale;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  if (alpha !== 1) ctx.globalAlpha = alpha;
  if (flip) { ctx.translate(cx, 0); ctx.scale(-1, 1); ctx.drawImage(im, -w / 2, bottom - h, w, h); }
  else ctx.drawImage(im, Math.round(cx - w / 2), Math.round(bottom - h), w, h);
  ctx.restore();
  return true;
}

/** Fit an object sprite inside a box (keeps aspect, anchored bottom-centre). Returns the drawn rect or null. */
export function drawObjectIn(ctx, id, box, opts = {}) {
  const im = img(`obj:${id}`);
  if (!im) return null;
  const s = Math.min(box.w / im.width, box.h / im.height);
  drawObject(ctx, id, box.x + box.w / 2, box.y + box.h, s, opts);
  return { x: box.x + box.w / 2 - (im.width * s) / 2, y: box.y + box.h - im.height * s, w: im.width * s, h: im.height * s, s };
}

/** A repeating pattern from a tile, scaled `scale`x (nearest neighbour). */
export function tilePattern(ctx, id, scale = 2) {
  const key = `${id}@${scale}`;
  if (art.patterns[key]) return art.patterns[key];
  const im = img(`tile:${id}`);
  if (!im) return null;
  const c = document.createElement('canvas');
  c.width = im.width * scale; c.height = im.height * scale;
  const g = c.getContext('2d');
  g.imageSmoothingEnabled = false;
  g.drawImage(im, 0, 0, c.width, c.height);
  return (art.patterns[key] = ctx.createPattern(c, 'repeat'));
}

// ------------------------------------------------------------------ characters

export { charOf } from '../../../shared/constants.js';
import { charOf } from '../../../shared/constants.js';

// game direction -> index in the 8 rotations (south, south-east, east, north-east, north, north-west, west, south-west)
const ROT = { down: 0, 'down-right': 1, right: 2, 'up-right': 3, up: 4, 'up-left': 5, left: 6, 'down-left': 7 };
// walk rows exist for south/east/north; west is east mirrored; diagonals use the horizontal clip
const WALK = { down: ['south', false], up: ['north', false], right: ['east', false], left: ['east', true],
  'down-right': ['east', false], 'up-right': ['east', false], 'down-left': ['east', true], 'up-left': ['east', true] };

const tinted = {};
function grinchSheet(id) {
  if (tinted[id]) return tinted[id];
  const im = img(`char:${id}`);
  const c = document.createElement('canvas');
  c.width = im.width; c.height = im.height;
  const g = c.getContext('2d');
  g.drawImage(im, 0, 0);
  g.globalCompositeOperation = 'multiply';
  g.fillStyle = '#7dff5a';
  g.fillRect(0, 0, c.width, c.height);
  g.globalCompositeOperation = 'destination-in';
  g.drawImage(im, 0, 0);
  return (tinted[id] = c);
}

export const CHAR_SCALE = 1.3; // world units per art pixel

/**
 * Draw a roster character with its feet at (x, y). Returns false if the art is not loaded (caller falls back).
 * opts: {dir, t, moving, grinch, sleeping, scale}
 */
export function drawCharacter(ctx, avatar, x, y, opts = {}) {
  const man = art.manifest;
  const id = charOf(avatar);
  const info = man?.chars[id];
  const sheet = info && img(`char:${id}`);
  if (!sheet) return false;
  const { t = 0, moving = false, grinch = false, sleeping = false, scale = 1, doodles = [] } = opts;
  const dir = sleeping ? 'down' : opts.dir ?? 'down';
  const cell = man.cell;
  const k = CHAR_SCALE * scale;
  let sx, sy, flip = false;
  const [row, mirror] = WALK[dir] ?? WALK.down;
  if (moving && !sleeping && info.frames && (info.walk ?? []).includes(row)) {
    sx = (Math.floor(t * 12) % info.frames) * cell;
    sy = man.walkRows[row] * cell;
    flip = mirror;
  } else {
    sx = (ROT[dir] ?? 0) * cell;
    sy = 0;
  }
  const src = grinch ? grinchSheet(id) : sheet;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.translate(x, y);
  // soft shadow
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(sleeping ? -16 * scale : 0, 0, (sleeping ? 30 : 15) * scale, (sleeping ? 8 : 5) * scale, 0, 0, Math.PI * 2);
  ctx.fill();
  if (sleeping) { ctx.translate(-6 * scale, -10 * scale); ctx.rotate(-Math.PI / 2); }
  else if (!moving) ctx.translate(0, Math.sin(t * 2.2) > 0.96 ? -0.6 : 0);
  if (flip) ctx.scale(-1, 1);
  ctx.drawImage(src, sx, sy, cell, cell, -(cell / 2) * k, -info.feet * k, cell * k, cell * k);
  if (doodles.length && dir === 'down' && !moving) {
    // sharpie on the face: eyes sit about a third of the way down a chibi sprite
    const top = info.top ?? info.feet - 56;
    const fy = -(info.feet - (top + (info.feet - top) * 0.3)) * k;
    const u = k * 1.6;
    ctx.strokeStyle = '#000'; ctx.lineWidth = Math.max(1.5, k * 1.2); ctx.lineCap = 'round';
    if (doodles.includes('sharpie-mustache')) {
      ctx.beginPath();
      ctx.moveTo(-4 * u, fy + 5 * u); ctx.quadraticCurveTo(-2 * u, fy + 2.5 * u, 0, fy + 4 * u);
      ctx.quadraticCurveTo(2 * u, fy + 2.5 * u, 4 * u, fy + 5 * u); ctx.stroke();
    }
    if (doodles.includes('sharpie-unibrow')) {
      ctx.beginPath(); ctx.moveTo(-4.5 * u, fy - 2.5 * u); ctx.lineTo(4.5 * u, fy - 2.5 * u); ctx.stroke();
    }
  }
  ctx.restore();
  return true;
}

/** Where the face is relative to the feet, for doodles/bubbles (world units, scale 1). */
export function headOffset(avatar) {
  const info = art.manifest?.chars[charOf(avatar)];
  return info ? { y: -(info.feet - 30) * CHAR_SCALE } : null;
}

// ------------------------------------------------------------------ icons and animated strips

export function drawIcon(ctx, id, x, y, size) {
  const im = img(`icon:${id}`);
  if (!im) return false;
  const s = size / Math.max(im.width, im.height);
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, x - (im.width * s) / 2, y - (im.height * s) / 2, im.width * s, im.height * s);
  ctx.restore();
  return true;
}

export function drawAnim(ctx, id, t, x, bottom, scale = 2, fps = 10) {
  const info = art.manifest?.anims[id];
  const im = img(`anim:${id}`);
  if (!info || !im) return false;
  const f = Math.floor(t * fps) % info.frames;
  ctx.save();
  ctx.imageSmoothingEnabled = false;
  ctx.drawImage(im, f * info.w, 0, info.w, info.h, x - (info.w * scale) / 2, bottom - info.h * scale, info.w * scale, info.h * scale);
  ctx.restore();
  return true;
}
