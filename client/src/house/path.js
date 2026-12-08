// Grid A* for click-to-walk, with line-of-sight smoothing.
import { WORLD, isWalkable } from '../../../shared/world.js';

const CELL = 20;
const COLS = Math.ceil(WORLD.width / CELL);
const ROWS = Math.ceil(WORLD.height / CELL);
const grid = new Uint8Array(COLS * ROWS);
for (let r = 0; r < ROWS; r++) for (let c = 0; c < COLS; c++) {
  grid[r * COLS + c] = isWalkable(c * CELL + CELL / 2, r * CELL + CELL / 2) ? 1 : 0;
}

const cellOf = (x, y) => [Math.max(0, Math.min(COLS - 1, Math.floor(x / CELL))), Math.max(0, Math.min(ROWS - 1, Math.floor(y / CELL)))];
const center = (c, r) => ({ x: c * CELL + CELL / 2, y: r * CELL + CELL / 2 });
const ok = (c, r) => c >= 0 && r >= 0 && c < COLS && r < ROWS && grid[r * COLS + c] === 1;

function nearestWalkable(c, r) {
  if (ok(c, r)) return [c, r];
  for (let d = 1; d < 30; d++) {
    for (let dc = -d; dc <= d; dc++) for (const dr of [-d, d]) if (ok(c + dc, r + dr)) return [c + dc, r + dr];
    for (let dr = -d; dr <= d; dr++) for (const dc of [-d, d]) if (ok(c + dc, r + dr)) return [c + dc, r + dr];
  }
  return null;
}

export function lineClear(a, b) {
  const steps = Math.ceil(Math.hypot(b.x - a.x, b.y - a.y) / 6);
  for (let i = 1; i <= steps; i++) {
    const t = i / steps;
    if (!isWalkable(a.x + (b.x - a.x) * t, a.y + (b.y - a.y) * t)) return false;
  }
  return true;
}

/** Returns a list of waypoints from `from` to (near) `to`, or null. */
export function findPath(from, to) {
  if (lineClear(from, to) && isWalkable(to.x, to.y)) return [to];
  const s = nearestWalkable(...cellOf(from.x, from.y));
  const g = nearestWalkable(...cellOf(to.x, to.y));
  if (!s || !g) return null;
  const key = (c, r) => r * COLS + c;
  const goal = key(...g);
  const gScore = new Map([[key(...s), 0]]);
  const came = new Map();
  const open = [[0, ...s]];
  const h = (c, r) => Math.hypot(c - g[0], r - g[1]);
  const closed = new Set();
  let iter = 0;
  while (open.length && iter++ < 20000) {
    // small grids: linear min-extraction is fine
    let bi = 0;
    for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
    const [, c, r] = open.splice(bi, 1)[0];
    const k = key(c, r);
    if (k === goal) {
      const cells = [[c, r]];
      let cur = k;
      while (came.has(cur)) { cur = came.get(cur); cells.unshift([cur % COLS, Math.floor(cur / COLS)]); }
      const pts = cells.map(([cc, rr]) => center(cc, rr));
      if (isWalkable(to.x, to.y)) pts[pts.length - 1] = { x: to.x, y: to.y };
      return smooth(from, pts);
    }
    if (closed.has(k)) continue;
    closed.add(k);
    for (let dc = -1; dc <= 1; dc++) for (let dr = -1; dr <= 1; dr++) {
      if (!dc && !dr) continue;
      const nc = c + dc, nr = r + dr;
      if (!ok(nc, nr)) continue;
      if (dc && dr && (!ok(c + dc, r) || !ok(c, r + dr))) continue; // no corner cutting
      const nk = key(nc, nr);
      const tentative = gScore.get(k) + (dc && dr ? Math.SQRT2 : 1);
      if (tentative < (gScore.get(nk) ?? Infinity)) {
        gScore.set(nk, tentative);
        came.set(nk, k);
        open.push([tentative + h(nc, nr), nc, nr]);
      }
    }
  }
  return null;
}

function smooth(from, pts) {
  const out = [];
  let anchor = from;
  let i = 0;
  while (i < pts.length) {
    let j = pts.length - 1;
    while (j > i && !lineClear(anchor, pts[j])) j--;
    out.push(pts[j]);
    anchor = pts[j];
    i = j + 1;
  }
  return out;
}
