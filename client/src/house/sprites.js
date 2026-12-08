// Sprites: pixel-art characters/icons from art.js when loaded, procedural Canvas 2D drawings as the fallback.
import { drawCharacter, drawIcon } from './art.js';

export const EMOJI_FONT = '"Noto Color Emoji","Apple Color Emoji","Segoe UI Emoji",sans-serif';

const SKIN = { 'person-light': '#f5d0b0', 'person-tan': '#d19a6a', 'person-dark': '#7a4b2a' };
const SWEATERS = {
  'red-reindeer': { base: '#c0392b', accent: '#ffffff' },
  'green-tree': { base: '#1e8449', accent: '#f1c40f' },
  'blue-snowflake': { base: '#2563a8', accent: '#ffffff' },
  'purple-tinsel': { base: '#7d3c98', accent: '#f4d03f' },
  'gold-gaudy': { base: '#d4ac0d', accent: '#c0392b' },
  'candy-stripe': { base: '#fdfefe', accent: '#e74c3c' },
};

export function emoji(ctx, ch, x, y, size) {
  ctx.save();
  ctx.font = `${size}px ${EMOJI_FONT}`;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(ch, x, y);
  ctx.restore();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/**
 * Draw an avatar with its feet at (x, y).
 * opts: {dir, t (seconds), moving, grinch, sleeping, doodles, scale, ghost}
 */
export function drawAvatar(ctx, avatar, x, y, opts = {}) {
  if (drawCharacter(ctx, avatar, x, y, opts)) return;
  const a = avatar ?? { base: 'person-light', sweater: 'red-reindeer', hat: 'none', prop: 'none' };
  const { dir = 'down', t = 0, moving = false, grinch = false, sleeping = false, doodles = [], scale = 1 } = opts;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);

  // shadow
  ctx.fillStyle = 'rgba(0,0,0,0.25)';
  ctx.beginPath();
  ctx.ellipse(sleeping ? -18 : 0, 0, sleeping ? 30 : 15, sleeping ? 8 : 5, 0, 0, Math.PI * 2);
  ctx.fill();

  if (sleeping) {
    ctx.translate(-4, -6);
    ctx.rotate(-Math.PI / 2); // tipped over, head to the left
  }

  const bob = moving ? Math.abs(Math.sin(t * 12)) * 2 : 0;
  const swing = moving ? Math.sin(t * 12) * 4 : 0;
  ctx.translate(0, -bob);

  const sw = SWEATERS[a.sweater] ?? SWEATERS['red-reindeer'];
  const isSnowman = a.base === 'snowman';
  const isPenguin = a.base === 'penguin';

  // legs
  ctx.fillStyle = isSnowman ? '#eef3f7' : isPenguin ? '#f39c12' : '#2c3e50';
  if (isSnowman) {
    ctx.beginPath(); ctx.ellipse(0, -6, 13, 8, 0, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.fillRect(-8 + (dir === 'left' || dir === 'right' ? swing / 2 : 0), -12, 6, 12 + (moving ? swing / 2 : 0));
    ctx.fillRect(2 - (dir === 'left' || dir === 'right' ? swing / 2 : 0), -12, 6, 12 - (moving ? swing / 2 : 0));
  }

  // body / sweater
  roundRect(ctx, -13, -34, 26, 24, 7);
  ctx.fillStyle = sw.base;
  ctx.fill();
  ctx.save();
  ctx.clip();
  drawSweaterPattern(ctx, a.sweater, sw, dir);
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)';
  ctx.lineWidth = 1;
  roundRect(ctx, -13, -34, 26, 24, 7);
  ctx.stroke();

  // arms
  ctx.fillStyle = sw.base;
  const armSwing = moving ? -swing : 0;
  roundRect(ctx, -18, -32 + armSwing / 2, 6, 16, 3); ctx.fill();
  roundRect(ctx, 12, -32 - armSwing / 2, 6, 16, 3); ctx.fill();

  // prop in right hand (hidden when facing up)
  if (a.prop && a.prop !== 'none' && dir !== 'up') drawProp(ctx, a.prop, dir === 'left' ? -17 : 17, -16 - armSwing / 2);

  // head
  drawHead(ctx, a, { dir, grinch, sleeping, doodles, t });

  // hat
  if (a.hat && a.hat !== 'none') drawHat(ctx, a.hat, grinch, t);

  ctx.restore();
}

function drawSweaterPattern(ctx, kind, sw, dir) {
  ctx.fillStyle = sw.accent;
  ctx.strokeStyle = sw.accent;
  ctx.lineWidth = 2;
  if (dir === 'up') {
    // back: just a band
    ctx.fillRect(-13, -26, 26, 3);
    return;
  }
  switch (kind) {
    case 'red-reindeer':
      ctx.beginPath();
      for (let i = -13; i <= 13; i += 4) ctx.lineTo(i, -30 + ((i / 4) % 2 === 0 ? 0 : 3));
      ctx.stroke();
      ctx.fillStyle = '#8d5524';
      ctx.beginPath(); ctx.arc(0, -19, 4, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ff2d2d';
      ctx.beginPath(); ctx.arc(0, -17, 1.6, 0, Math.PI * 2); ctx.fill();
      break;
    case 'green-tree':
      ctx.fillStyle = '#0b5345';
      ctx.beginPath(); ctx.moveTo(0, -30); ctx.lineTo(7, -14); ctx.lineTo(-7, -14); ctx.closePath(); ctx.fill();
      ctx.fillStyle = sw.accent;
      ctx.beginPath(); ctx.arc(0, -30, 2, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#e74c3c'; ctx.fillRect(-3, -22, 2, 2); ctx.fillRect(2, -18, 2, 2);
      break;
    case 'blue-snowflake':
      ctx.lineWidth = 1.5;
      for (let k = 0; k < 3; k++) {
        ctx.save(); ctx.translate(0, -21); ctx.rotate((k * Math.PI) / 3);
        ctx.beginPath(); ctx.moveTo(-6, 0); ctx.lineTo(6, 0); ctx.stroke(); ctx.restore();
      }
      break;
    case 'purple-tinsel':
      ctx.lineWidth = 1.5;
      for (let i = -20; i < 20; i += 6) { ctx.beginPath(); ctx.moveTo(i, -34); ctx.lineTo(i + 14, -10); ctx.stroke(); }
      break;
    case 'gold-gaudy': {
      const cols = ['#c0392b', '#27ae60', '#2980b9', '#ffffff'];
      let k = 0;
      for (let yy = -30; yy < -12; yy += 6) for (let xx = -10; xx <= 10; xx += 6) {
        ctx.fillStyle = cols[k++ % cols.length];
        ctx.beginPath(); ctx.arc(xx + ((yy / 6) % 2 ? 3 : 0), yy, 1.6, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
    case 'candy-stripe':
      for (let i = -30; i < 30; i += 7) { ctx.fillRect(-13, -34 + ((i + 30) % 28), 26, 3); }
      break;
  }
}

function drawHead(ctx, a, { dir, grinch, sleeping, doodles, t }) {
  const hy = -44;
  const r = 11;
  let face = SKIN[a.base] ?? '#f5d0b0';
  if (a.base === 'snowman') face = '#f4f8fb';
  if (a.base === 'reindeer') face = '#8d5524';
  if (a.base === 'penguin') face = '#1c2833';
  if (grinch) face = '#6ab04c';

  ctx.fillStyle = face;
  ctx.beginPath(); ctx.arc(0, hy, r, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; ctx.stroke();

  if (grinch) {
    // fur tufts
    ctx.fillStyle = '#4a8a2c';
    for (let k = -2; k <= 2; k++) { ctx.beginPath(); ctx.arc(k * 4.5, hy - 9, 3, 0, Math.PI * 2); ctx.fill(); }
  } else if (a.base === 'reindeer') {
    ctx.strokeStyle = '#5d3a1a'; ctx.lineWidth = 2;
    ctx.beginPath(); ctx.moveTo(-6, hy - 9); ctx.lineTo(-10, hy - 17); ctx.moveTo(-9, hy - 14); ctx.lineTo(-13, hy - 15);
    ctx.moveTo(6, hy - 9); ctx.lineTo(10, hy - 17); ctx.moveTo(9, hy - 14); ctx.lineTo(13, hy - 15); ctx.stroke();
  }

  if (dir === 'up') return; // back of head

  const ox = dir === 'left' ? -4 : dir === 'right' ? 4 : 0;
  const ex = 4;
  // face patch
  if (a.base === 'penguin' && !grinch) {
    ctx.fillStyle = '#ffffff';
    ctx.beginPath(); ctx.ellipse(ox, hy + 2, 7.5, 7, 0, 0, Math.PI * 2); ctx.fill();
  }
  const eyeColor = grinch ? '#f4d03f' : a.base === 'penguin' ? '#000' : a.base === 'snowman' ? '#111' : '#1b1b1b';
  if (sleeping) {
    ctx.strokeStyle = '#111'; ctx.lineWidth = 1.4;
    ctx.beginPath(); ctx.moveTo(ox - ex - 2, hy - 1); ctx.lineTo(ox - ex + 2, hy - 1);
    ctx.moveTo(ox + ex - 2, hy - 1); ctx.lineTo(ox + ex + 2, hy - 1); ctx.stroke();
  } else {
    ctx.fillStyle = eyeColor;
    const blink = (Math.floor(t * 10) % 37) === 0;
    if (blink) { ctx.fillRect(ox - ex - 1.5, hy - 2, 3, 1); ctx.fillRect(ox + ex - 1.5, hy - 2, 3, 1); }
    else {
      ctx.beginPath(); ctx.arc(ox - ex, hy - 2, grinch ? 2.2 : 1.6, 0, Math.PI * 2); ctx.arc(ox + ex, hy - 2, grinch ? 2.2 : 1.6, 0, Math.PI * 2); ctx.fill();
      if (grinch) { ctx.fillStyle = '#c0392b'; ctx.beginPath(); ctx.arc(ox - ex, hy - 2, 0.9, 0, Math.PI * 2); ctx.arc(ox + ex, hy - 2, 0.9, 0, Math.PI * 2); ctx.fill(); }
    }
  }
  // nose / mouth
  if (grinch) {
    ctx.strokeStyle = '#1e3d12'; ctx.lineWidth = 1.5;
    ctx.beginPath(); ctx.moveTo(ox - 6, hy + 4); ctx.quadraticCurveTo(ox, hy + 8, ox + 7, hy + 2); ctx.stroke();
  } else if (a.base === 'snowman') {
    ctx.fillStyle = '#e67e22';
    ctx.beginPath(); ctx.moveTo(ox, hy + 1); ctx.lineTo(ox + (dir === 'left' ? -9 : 9), hy + 3); ctx.lineTo(ox, hy + 4); ctx.fill();
  } else if (a.base === 'reindeer') {
    ctx.fillStyle = '#ff2d2d';
    ctx.beginPath(); ctx.arc(ox, hy + 3, 2.8, 0, Math.PI * 2); ctx.fill();
  } else if (a.base === 'penguin') {
    ctx.fillStyle = '#f39c12';
    ctx.beginPath(); ctx.moveTo(ox - 3, hy + 2); ctx.lineTo(ox + 3, hy + 2); ctx.lineTo(ox, hy + 6); ctx.fill();
  } else {
    ctx.strokeStyle = '#7b241c'; ctx.lineWidth = 1.2;
    ctx.beginPath(); ctx.arc(ox, hy + 2, 4, 0.2 * Math.PI, 0.8 * Math.PI); ctx.stroke();
    ctx.fillStyle = 'rgba(231,76,60,0.35)';
    ctx.beginPath(); ctx.arc(ox - 7, hy + 2, 2, 0, Math.PI * 2); ctx.arc(ox + 7, hy + 2, 2, 0, Math.PI * 2); ctx.fill();
  }
  // sharpie doodles
  ctx.strokeStyle = '#000'; ctx.lineWidth = 2;
  if (doodles.includes('sharpie-mustache')) {
    ctx.beginPath();
    ctx.moveTo(ox - 7, hy + 4); ctx.quadraticCurveTo(ox - 3, hy, ox, hy + 2.5);
    ctx.quadraticCurveTo(ox + 3, hy, ox + 7, hy + 4); ctx.stroke();
  }
  if (doodles.includes('sharpie-unibrow')) {
    ctx.beginPath(); ctx.moveTo(ox - 7, hy - 6); ctx.lineTo(ox + 7, hy - 6); ctx.stroke();
  }
}

function drawHat(ctx, hat, grinch, t) {
  const hy = -44;
  switch (hat) {
    case 'santa':
      ctx.fillStyle = grinch ? '#1e8449' : '#c0392b';
      ctx.beginPath(); ctx.moveTo(-11, hy - 6); ctx.quadraticCurveTo(0, hy - 26, 14, hy - 16); ctx.lineTo(11, hy - 6); ctx.fill();
      ctx.fillStyle = '#fff';
      roundRect(ctx, -12, hy - 9, 24, 5, 2.5); ctx.fill();
      ctx.beginPath(); ctx.arc(14, hy - 16, 3, 0, Math.PI * 2); ctx.fill();
      break;
    case 'elf':
      ctx.fillStyle = '#27ae60';
      ctx.beginPath(); ctx.moveTo(-11, hy - 6); ctx.lineTo(-2, hy - 28); ctx.lineTo(11, hy - 6); ctx.fill();
      ctx.fillStyle = '#c0392b'; ctx.fillRect(-11, hy - 9, 22, 4);
      ctx.fillStyle = '#f1c40f'; ctx.beginPath(); ctx.arc(-2, hy - 28, 2.5, 0, Math.PI * 2); ctx.fill();
      break;
    case 'antlers':
      ctx.strokeStyle = '#8d5524'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
      ctx.beginPath();
      ctx.moveTo(-6, hy - 9); ctx.lineTo(-12, hy - 22); ctx.moveTo(-9, hy - 16); ctx.lineTo(-16, hy - 18); ctx.moveTo(-11, hy - 20); ctx.lineTo(-8, hy - 26);
      ctx.moveTo(6, hy - 9); ctx.lineTo(12, hy - 22); ctx.moveTo(9, hy - 16); ctx.lineTo(16, hy - 18); ctx.moveTo(11, hy - 20); ctx.lineTo(8, hy - 26);
      ctx.stroke(); ctx.lineCap = 'butt';
      break;
    case 'beanie':
      ctx.fillStyle = '#2980b9';
      ctx.beginPath(); ctx.arc(0, hy - 4, 11.5, Math.PI, 0); ctx.fill();
      ctx.fillStyle = '#ecf0f1'; ctx.fillRect(-12, hy - 6, 24, 4);
      ctx.beginPath(); ctx.arc(0, hy - 16, 3.5, 0, Math.PI * 2); ctx.fill();
      break;
    case 'crown':
      ctx.fillStyle = '#f1c40f';
      ctx.beginPath(); ctx.moveTo(-10, hy - 6); ctx.lineTo(-10, hy - 18); ctx.lineTo(-5, hy - 12); ctx.lineTo(0, hy - 20);
      ctx.lineTo(5, hy - 12); ctx.lineTo(10, hy - 18); ctx.lineTo(10, hy - 6); ctx.fill();
      ctx.fillStyle = '#e74c3c'; ctx.beginPath(); ctx.arc(0, hy - 10, 2, 0, Math.PI * 2); ctx.fill();
      break;
    case 'bulbs': {
      ctx.strokeStyle = '#145a32'; ctx.lineWidth = 1.5;
      ctx.beginPath(); ctx.arc(0, hy, 12, Math.PI * 1.1, Math.PI * 1.9); ctx.stroke();
      const cols = ['#e74c3c', '#f1c40f', '#3498db', '#2ecc71', '#e67e22'];
      for (let k = 0; k < 5; k++) {
        const ang = Math.PI * (1.15 + k * 0.175);
        const on = (Math.floor(t * 3) + k) % 2 === 0;
        ctx.fillStyle = on ? cols[k] : '#555';
        ctx.beginPath(); ctx.ellipse(Math.cos(ang) * 14, hy + Math.sin(ang) * 14, 2.2, 3, ang + Math.PI / 2, 0, Math.PI * 2); ctx.fill();
      }
      break;
    }
  }
}

function drawProp(ctx, prop, x, y) {
  switch (prop) {
    case 'cocoa':
      ctx.fillStyle = '#ecf0f1'; ctx.fillRect(x - 4, y - 6, 8, 9);
      ctx.fillStyle = '#6e2c00'; ctx.fillRect(x - 3, y - 5, 6, 2);
      ctx.strokeStyle = '#ecf0f1'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.arc(x + 5, y - 1, 2.5, -Math.PI / 2, Math.PI / 2); ctx.stroke();
      break;
    case 'candy-cane':
      ctx.lineWidth = 3; ctx.lineCap = 'round';
      ctx.strokeStyle = '#fff'; ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x, y - 8); ctx.arc(x + 3.5, y - 8, 3.5, Math.PI, 0); ctx.stroke();
      ctx.strokeStyle = '#e74c3c'; ctx.lineWidth = 3; ctx.setLineDash([2, 3]);
      ctx.beginPath(); ctx.moveTo(x, y + 6); ctx.lineTo(x, y - 8); ctx.arc(x + 3.5, y - 8, 3.5, Math.PI, 0); ctx.stroke();
      ctx.setLineDash([]); ctx.lineCap = 'butt';
      break;
    case 'present':
      ctx.fillStyle = '#2980b9'; ctx.fillRect(x - 6, y - 7, 12, 11);
      ctx.fillStyle = '#f1c40f'; ctx.fillRect(x - 1, y - 7, 2, 11); ctx.fillRect(x - 6, y - 3, 12, 2);
      break;
    case 'mistletoe':
      ctx.strokeStyle = '#7f8c8d'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y + 2); ctx.lineTo(x, y - 14); ctx.stroke();
      ctx.fillStyle = '#27ae60';
      ctx.beginPath(); ctx.ellipse(x - 3, y - 14, 4, 2, -0.5, 0, Math.PI * 2); ctx.ellipse(x + 3, y - 14, 4, 2, 0.5, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#ecf0f1'; ctx.beginPath(); ctx.arc(x, y - 12, 1.5, 0, Math.PI * 2); ctx.fill();
      break;
    case 'eggnog':
      ctx.fillStyle = 'rgba(255,255,255,0.6)';
      ctx.beginPath(); ctx.moveTo(x - 4, y - 8); ctx.lineTo(x + 4, y - 8); ctx.lineTo(x + 3, y + 3); ctx.lineTo(x - 3, y + 3); ctx.fill();
      ctx.fillStyle = '#f9e79f'; ctx.fillRect(x - 3, y - 4, 6, 6);
      break;
    case 'fruitcake':
      ctx.fillStyle = '#6e2c00'; ctx.fillRect(x - 6, y - 5, 12, 8);
      ctx.fillStyle = '#e74c3c'; ctx.fillRect(x - 4, y - 3, 2, 2); ctx.fillStyle = '#27ae60'; ctx.fillRect(x + 1, y - 1, 2, 2);
      ctx.fillStyle = '#f1c40f'; ctx.fillRect(x - 1, y - 4, 2, 2);
      break;
  }
}

// ------------------------------------------------------------------ ornaments

const hash = s => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

/** Draw an ornament centered at (x, y); `size` is roughly its diameter. */
export function drawOrnament(ctx, type, x, y, size, { avatar, seed = '', t = 0 } = {}) {
  const r = size / 2;
  if (type !== 'mini-avatar' && type !== 'lights' && type !== 'disco-ball' && drawIcon(ctx, type, x, y, size * 1.25)) return;
  ctx.save();
  switch (type) {
    case 'bauble-red': case 'bauble-gold': case 'bauble-blue': {
      const base = { 'bauble-red': '#d62828', 'bauble-gold': '#e9b000', 'bauble-blue': '#1d5fbf' }[type];
      const g = ctx.createRadialGradient(x - r * 0.35, y - r * 0.35, r * 0.1, x, y, r);
      g.addColorStop(0, '#ffffff'); g.addColorStop(0.25, base); g.addColorStop(1, shade(base, -40));
      ctx.fillStyle = g;
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#bdc3c7'; ctx.fillRect(x - r * 0.25, y - r - r * 0.25, r * 0.5, r * 0.3);
      break;
    }
    case 'candy-cane': {
      ctx.lineCap = 'round'; ctx.lineWidth = r * 0.45;
      const path = () => { ctx.beginPath(); ctx.moveTo(x - r * 0.2, y + r); ctx.lineTo(x - r * 0.2, y - r * 0.3); ctx.arc(x + r * 0.25, y - r * 0.3, r * 0.45, Math.PI, 0); };
      ctx.strokeStyle = '#fff'; path(); ctx.stroke();
      ctx.strokeStyle = '#e63946'; ctx.setLineDash([r * 0.3, r * 0.35]); path(); ctx.stroke();
      break;
    }
    case 'lights': {
      const cols = ['#ff4d4d', '#ffd60a', '#4dabff', '#5cff7a', '#ff9f1c'];
      const c = cols[hash(seed) % cols.length];
      const on = (Math.floor(t * 2) + hash(seed)) % 3 !== 0;
      if (on) { ctx.shadowColor = c; ctx.shadowBlur = r * 1.5; }
      ctx.fillStyle = on ? c : shade(c, -60);
      ctx.beginPath(); ctx.ellipse(x, y + r * 0.15, r * 0.45, r * 0.75, 0, 0, Math.PI * 2); ctx.fill();
      ctx.shadowBlur = 0;
      ctx.fillStyle = '#2d6a4f'; ctx.fillRect(x - r * 0.25, y - r * 0.8, r * 0.5, r * 0.3);
      break;
    }
    case 'disco-ball': {
      ctx.fillStyle = '#b0b7bf';
      ctx.beginPath(); ctx.arc(x, y, r, 0, Math.PI * 2); ctx.fill();
      ctx.save(); ctx.clip();
      const step = Math.max(2, r / 3);
      for (let yy = y - r; yy < y + r; yy += step) for (let xx = x - r; xx < x + r; xx += step) {
        const k = (hash(`${xx | 0},${yy | 0}`) + Math.floor(t * 4)) % 5;
        ctx.fillStyle = ['#e8edf2', '#9aa5b1', '#d0d7de', '#ffffff', '#ff9ff3'][k];
        ctx.fillRect(xx + 0.5, yy + 0.5, step - 1, step - 1);
      }
      ctx.restore();
      ctx.strokeStyle = '#7f8c8d'; ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(x, y - r); ctx.lineTo(x, y - r - 4); ctx.stroke();
      break;
    }
    case 'mini-avatar':
      drawAvatar(ctx, avatar, x, y + r, { scale: size / 60 });
      break;
    case 'star': emoji(ctx, '⭐', x, y, size * 1.1); break;
    case 'bell': emoji(ctx, '🔔', x, y, size); break;
    case 'pizza': emoji(ctx, '🍕', x, y, size); break;
    case 'rubber-chicken': emoji(ctx, '🐔', x, y, size); break;
    case 'pickle': emoji(ctx, '🥒', x, y, size); break;
    case 'angel': emoji(ctx, '👼', x, y, size); break;
    default: emoji(ctx, '❓', x, y, size);
  }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const c = v => Math.max(0, Math.min(255, v + amt));
  return `rgb(${c(n >> 16)},${c((n >> 8) & 255)},${c(n & 255)})`;
}

// ------------------------------------------------------------------ stockings

/**
 * Stocking hanging from (x, y) (the hook), about 34x56 at scale 1.
 * upsideDown flips it (Grinch mode).
 */
export function drawStocking(ctx, s, x, y, { scale = 1, upsideDown = false, label = true } = {}) {
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  if (upsideDown) { ctx.translate(0, 56); ctx.scale(1, -1); }

  const body = () => {
    ctx.beginPath();
    ctx.moveTo(-11, 10); ctx.lineTo(9, 10); ctx.lineTo(9, 38);
    ctx.quadraticCurveTo(22, 40, 22, 50); ctx.quadraticCurveTo(20, 58, 6, 56);
    ctx.lineTo(-6, 54); ctx.quadraticCurveTo(-12, 52, -11, 44); ctx.closePath();
  };
  body();
  ctx.fillStyle = s.primary; ctx.fill();
  ctx.save(); body(); ctx.clip();
  ctx.fillStyle = s.secondary; ctx.strokeStyle = s.secondary; ctx.lineWidth = 3;
  switch (s.pattern) {
    case 'stripes': for (let yy = 14; yy < 60; yy += 8) ctx.fillRect(-15, yy, 40, 3.5); break;
    case 'dots': for (let yy = 14; yy < 60; yy += 7) for (let xx = -10; xx < 24; xx += 7) { ctx.beginPath(); ctx.arc(xx + (yy % 14 ? 3 : 0), yy, 1.6, 0, Math.PI * 2); ctx.fill(); } break;
    case 'snowflakes': for (const [xx, yy] of [[-3, 20], [4, 32], [-4, 44], [14, 50]]) emoji(ctx, '❄', xx, yy, 8); break;
    case 'zigzag': ctx.beginPath(); for (let yy = 16; yy < 60; yy += 10) { ctx.moveTo(-12, yy); for (let xx = -12; xx < 24; xx += 6) ctx.lineTo(xx + 3, yy + ((xx / 6) % 2 ? 3 : -3)); } ctx.stroke(); break;
  }
  ctx.restore();
  ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1; body(); ctx.stroke();

  // cuff
  ctx.fillStyle = '#fbfcfc';
  ctx.beginPath(); ctx.roundRect(-13, 0, 24, 12, 3); ctx.fill();
  if (label && s.cuffName) {
    ctx.save();
    if (upsideDown) { ctx.translate(0, 6); ctx.scale(1, -1); ctx.translate(0, -6); }
    ctx.fillStyle = '#7b241c';
    ctx.font = `bold ${s.cuffName.length > 7 ? 5 : 6.5}px system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s.cuffName.slice(0, 14), -1, 6.5);
    ctx.restore();
  }
  ctx.restore();
}
