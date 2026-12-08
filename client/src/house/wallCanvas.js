// Offscreen texture of the collaborative wall drawing, shared by the house view and the wall modal.
import { WALL_CANVAS } from '../../../shared/constants.js';
import { live } from '../net.js';
import { EMOJI_FONT } from './sprites.js';

export const WALL_BG = '#fdf6e3';
let base = null;
let drawnArray = null;
let drawnCount = 0;

export function drawStroke(ctx, s) {
  if (!s.points?.length) return;
  if (s.stamp) {
    const [x, y] = s.points[0];
    ctx.save();
    ctx.font = `${Math.max(16, s.size * 3)}px ${EMOJI_FONT}`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(s.stamp, x, y);
    ctx.restore();
    return;
  }
  ctx.save();
  ctx.strokeStyle = s.color; ctx.fillStyle = s.color;
  ctx.lineWidth = s.size; ctx.lineCap = 'round'; ctx.lineJoin = 'round';
  if (s.points.length === 1) {
    ctx.beginPath(); ctx.arc(s.points[0][0], s.points[0][1], s.size / 2, 0, Math.PI * 2); ctx.fill();
  } else {
    ctx.beginPath();
    ctx.moveTo(s.points[0][0], s.points[0][1]);
    for (let i = 1; i < s.points.length; i++) ctx.lineTo(s.points[i][0], s.points[i][1]);
    ctx.stroke();
  }
  ctx.restore();
}

/** Persisted strokes, drawn incrementally into a cached canvas. */
export function wallBase() {
  if (!base) {
    base = document.createElement('canvas');
    base.width = WALL_CANVAS.width; base.height = WALL_CANVAS.height;
  }
  const ctx = base.getContext('2d');
  if (drawnArray !== live.strokes || drawnCount > live.strokes.length) {
    ctx.fillStyle = WALL_BG; ctx.fillRect(0, 0, base.width, base.height);
    drawnArray = live.strokes; drawnCount = 0;
  }
  for (; drawnCount < live.strokes.length; drawnCount++) drawStroke(ctx, live.strokes[drawnCount]);
  return base;
}

/** Draw the full wall (persisted + in-progress strokes) into ctx at the given rect. */
export function drawWall(ctx, x, y, w, h, extraLive = []) {
  ctx.drawImage(wallBase(), x, y, w, h);
  const ls = [...Object.values(live.liveStrokes), ...extraLive];
  if (!ls.length) return;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(w / WALL_CANVAS.width, h / WALL_CANVAS.height);
  for (const s of ls) drawStroke(ctx, s);
  ctx.restore();
}
