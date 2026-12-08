// The Christmas tree, its ornaments, topper and gift pile — used in the house and in the decorating modal.
import { drawOrnament } from './sprites.js';
import { drawObjectIn, drawObject, img } from './art.js';

// Normalized tree triangle (relative to the tree box): apex at top, base at 0.9.
const APEX = { x: 0.5, y: 0.04 };
const BASE_Y = 0.88;

/** Is a normalized point inside the decoratable foliage? */
export function insideTree(nx, ny) {
  if (ny < 0.1 || ny > BASE_Y - 0.02) return false;
  const half = ((ny - APEX.y) / (BASE_Y - APEX.y)) * 0.5;
  return Math.abs(nx - 0.5) <= half - 0.02;
}

const hash = s => { let h = 7; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return Math.abs(h); };

/**
 * Draw the tree in box (x, y, w, h).
 * opts: {grinch, ornaments, users, t, ornSize, hoverId, ghostOutline}
 */
export function drawTree(ctx, x, y, w, h, opts = {}) {
  const { grinch = false, ornaments = [], users = [], t = 0, ornSize = Math.max(8, w * 0.07), hoverId = null, ghostOutline = false } = opts;
  const P = (nx, ny) => [x + nx * w, y + ny * h];
  const avatarOf = id => users.find(u => u.id === id)?.avatar;

  const sprite = drawObjectIn(ctx, grinch ? 'tree-grinch' : 'tree', { x, y, w, h });
  if (!sprite) drawPot(ctx, x, y, w, h, P);

  if (grinch) {
    if (!sprite) drawTwig(ctx, x, y, w, h, P);
    if (ghostOutline) drawFoliageOutline(ctx, P);
    // ornaments piled on the floor
    for (const o of ornaments) {
      const hh = hash(o.id);
      const ox = x + w * (0.12 + (hh % 1000) / 1000 * 0.76);
      const oy = y + h * (0.97 + ((hh >> 10) % 100) / 100 * 0.08);
      drawOrnament(ctx, o.type, ox, oy, ornSize * (o.isTopper ? 1.2 : 0.9), { avatar: avatarOf(o.userId), seed: o.id, t });
    }
    return;
  }
  if (!sprite) drawFoliage(ctx, x, y, w, h, P);

  for (const o of ornaments) {
    if (o.isTopper) continue;
    const [ox, oy] = P(o.x, o.y);
    if (o.id === hoverId) {
      ctx.save(); ctx.strokeStyle = '#fff'; ctx.lineWidth = 2; ctx.setLineDash([3, 3]);
      ctx.beginPath(); ctx.arc(ox, oy, ornSize * 0.8, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
    }
    drawOrnament(ctx, o.type, ox, oy, ornSize, { avatar: avatarOf(o.userId), seed: o.id, t });
  }
  const topper = ornaments.find(o => o.isTopper);
  if (topper) {
    const [ox, oy] = P(0.5, 0.02);
    drawOrnament(ctx, topper.type, ox, oy, ornSize * 2, { avatar: avatarOf(topper.userId), seed: topper.id, t });
  }
}

function drawPot(ctx, x, y, w, h, P) {
  // pot + trunk
  ctx.fillStyle = '#6e2c00';
  const [tx, ty] = P(0.44, BASE_Y - 0.02);
  ctx.fillRect(tx, ty, w * 0.12, h * 0.07);
  ctx.fillStyle = '#922b21';
  ctx.beginPath();
  const [px, py] = P(0.34, 0.93);
  ctx.moveTo(px, py); ctx.lineTo(px + w * 0.32, py); ctx.lineTo(px + w * 0.28, y + h); ctx.lineTo(px + w * 0.04, y + h); ctx.closePath(); ctx.fill();
  ctx.fillStyle = '#f1c40f'; ctx.fillRect(px, py, w * 0.32, h * 0.012);

}

function drawTwig(ctx, x, y, w, h, P) {
    // A sad bare twig.
    ctx.strokeStyle = '#5d4037'; ctx.lineCap = 'round';
    ctx.lineWidth = Math.max(2, w * 0.025);
    ctx.beginPath();
    const [bx, by] = P(0.5, BASE_Y); const [topx, topy] = P(0.52, 0.25);
    ctx.moveTo(bx, by); ctx.quadraticCurveTo(x + w * 0.46, y + h * 0.55, topx, topy); ctx.stroke();
    ctx.lineWidth = Math.max(1, w * 0.012);
    for (const [sx, sy, ex, ey] of [[0.49, 0.6, 0.36, 0.48], [0.5, 0.48, 0.64, 0.38], [0.51, 0.36, 0.42, 0.28], [0.495, 0.7, 0.62, 0.62]]) {
      const [a, b] = P(sx, sy); const [c, d] = P(ex, ey);
      ctx.beginPath(); ctx.moveTo(a, b); ctx.lineTo(c, d); ctx.stroke();
    }
    // single sad leaf
    ctx.fillStyle = '#39ff14';
    const [lx, ly] = P(0.64, 0.37);
    ctx.beginPath(); ctx.ellipse(lx, ly, w * 0.02, w * 0.01, 0.6, 0, Math.PI * 2); ctx.fill();
}

function drawFoliage(ctx, x, y, w, h, P) {
  // foliage: 3 stacked triangles
  const tiers = [[0.04, 0.42, 0.34], [0.22, 0.66, 0.42], [0.42, BASE_Y, 0.5]];
  tiers.forEach(([top, bottom, half], i) => {
    const g = ctx.createLinearGradient(x, y + top * h, x + w, y + bottom * h);
    g.addColorStop(0, '#2d8a4e'); g.addColorStop(1, '#14532d');
    ctx.fillStyle = g;
    ctx.beginPath();
    const [ax, ay] = P(0.5, top);
    ctx.moveTo(ax, ay);
    ctx.lineTo(x + (0.5 + half) * w, y + bottom * h);
    // scalloped bottom edge
    const n = 6 + i * 2;
    for (let k = n; k >= 0; k--) {
      const xx = x + (0.5 - half + (2 * half * k) / n) * w;
      ctx.quadraticCurveTo(xx + (half * w) / n, y + bottom * h + h * 0.02, xx, y + bottom * h);
    }
    ctx.closePath();
    ctx.fill();
  });

  // garland
  ctx.strokeStyle = 'rgba(241,196,15,0.7)'; ctx.lineWidth = Math.max(1, w * 0.012);
  for (const [a, b] of [[0.28, 0.36], [0.52, 0.6], [0.74, 0.82]]) {
    const half1 = ((a - APEX.y) / (BASE_Y - APEX.y)) * 0.5, half2 = ((b - APEX.y) / (BASE_Y - APEX.y)) * 0.5;
    ctx.beginPath();
    ctx.moveTo(...P(0.5 - half1 + 0.03, a));
    ctx.quadraticCurveTo(...P(0.5, (a + b) / 2 + 0.05), ...P(0.5 + half2 - 0.03, b));
    ctx.stroke();
  }

}

function drawFoliageOutline(ctx, P) {
  ctx.save();
  ctx.strokeStyle = 'rgba(57,255,20,0.5)'; ctx.setLineDash([6, 6]); ctx.lineWidth = 1.5;
  ctx.beginPath(); ctx.moveTo(...P(0.5, APEX.y)); ctx.lineTo(...P(1, BASE_Y)); ctx.lineTo(...P(0, BASE_Y)); ctx.closePath(); ctx.stroke();
  ctx.restore();
}

const PRESENTS = ['present-red', 'present-green', 'present-blue'];
const GIFT_COLORS = [['#c0392b', '#f1c40f'], ['#2980b9', '#ecf0f1'], ['#27ae60', '#e74c3c'], ['#8e44ad', '#f1c40f'], ['#f39c12', '#2c3e50'], ['#ecf0f1', '#c0392b']];

/** Gift pile spawning under the tree; (cx, cy) = floor center under the tree. */
export function drawGiftPile(ctx, count, cx, cy, { popAt = 0, now = 0 } = {}) {
  const n = Math.min(count, 48);
  for (let i = 0; i < n; i++) {
    const ring = Math.floor(Math.sqrt(i));
    const ang = (i * 2.39996) % (Math.PI * 2); // golden angle spiral
    const rad = 30 + ring * 18;
    const gx = cx + Math.cos(ang) * rad * 1.4;
    const gy = cy + Math.sin(ang) * rad * 0.45 + 6;
    const [c1, c2] = GIFT_COLORS[i % GIFT_COLORS.length];
    const s = 12 + (hash(`g${i}`) % 8);
    let k = 1;
    if (i === n - 1 && now - popAt < 800) k = 1 + Math.sin(((now - popAt) / 800) * Math.PI) * 0.6;
    const pid = PRESENTS[i % PRESENTS.length];
    const pim = img(`obj:${pid}`);
    if (pim) { drawObject(ctx, pid, gx, gy, (s * 1.6 * k) / pim.width, { flip: i % 2 === 1 }); continue; }
    ctx.save();
    ctx.translate(gx, gy);
    ctx.scale(k, k);
    ctx.fillStyle = 'rgba(0,0,0,0.25)'; ctx.fillRect(-s / 2 + 2, -2, s, 4);
    ctx.fillStyle = c1; ctx.fillRect(-s / 2, -s, s, s);
    ctx.fillStyle = c2; ctx.fillRect(-1.5, -s, 3, s); ctx.fillRect(-s / 2, -s / 2 - 1.5, s, 3);
    ctx.beginPath(); ctx.ellipse(-3, -s - 2, 3, 2, -0.5, 0, Math.PI * 2); ctx.ellipse(3, -s - 2, 3, 2, 0.5, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }
}
