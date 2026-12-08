import { useEffect, useRef, useState } from 'react';
import { WORLD, HOTSPOTS, isWalkable, distance, SPAWN } from '../../../shared/world.js';
import { panicStage, POSITION_HZ } from '../../../shared/constants.js';
import { store, live, sendMove, openModal, serverNow, act } from '../net.js';
import { renderWorld } from './renderer.js';
import { findPath } from './path.js';
import { audio } from '../audio.js';

const SPEED = 210; // world units / second
const keys = new Set();

// atan2 octants (0 = east, clockwise because y points down)
const DIR8 = ['right', 'down-right', 'down', 'down-left', 'left', 'up-left', 'up', 'up-right'];

export const input = {
  dpad: { x: 0, y: 0 },
  /** Walk to a hotspot then open it (used by quick-jump on desktop). */
  goTo: null,
};

const inside = (r, x, y) => x >= r.x && y >= r.y && x <= r.x + r.w && y <= r.y + r.h;

export function nearestHotspot(p) {
  let best = null;
  for (const h of HOTSPOTS) {
    const d = distance(p, h.at);
    if (d <= h.radius && (!best || d < best.d)) best = { id: h.id, d };
  }
  return best?.id ?? null;
}

export function HouseView({ onNear, onSleeperClick }) {
  const canvasRef = useRef(null);
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    const ctx = canvas.getContext('2d');
    let raf = 0;
    let last = performance.now();
    let lastSend = 0;
    let lastSent = null;
    let path = null;
    let cam = { x: 0, y: 0, scale: 1 };
    let hover = { x: -1, y: -1, hotspot: null };
    let lastNear = null;
    let lastBells = 0;
    let footI = 0;
    const phases = {};

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      canvas.width = canvas.clientWidth * dpr;
      canvas.height = canvas.clientHeight * dpr;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(canvas);

    const meId = () => store.get().me;
    const myPos = () => live.positions[meId()];

    const toWorld = (clientX, clientY) => {
      const rect = canvas.getBoundingClientRect();
      return { x: (clientX - rect.left) / cam.scale + cam.x, y: (clientY - rect.top) / cam.scale + cam.y };
    };

    function sleepers() {
      const s = store.get();
      if (!s.data) return [];
      const thr = s.sleepHours * 3_600_000;
      const now = serverNow();
      return s.data.users.filter(u => !u.online && u.avatar && now - u.lastSeen >= thr && live.positions[u.id]);
    }

    function hitSleeper(w) {
      for (const u of sleepers()) {
        const p = live.render[u.id] ?? live.positions[u.id];
        // tipped avatar spans roughly x-60..x+4, y-24..y+6
        if (w.x >= p.x - 64 && w.x <= p.x + 8 && w.y >= p.y - 28 && w.y <= p.y + 10) return u;
      }
      return null;
    }

    function walkTo(target, hotspotId = null) {
      const p = myPos();
      if (!p) return;
      path = findPath(p, target);
      live.walkTarget = path ? hotspotId : null;
      if (!path && hotspotId) openModal(hotspotId);
    }

    function tryOpen(id) {
      const p = myPos();
      const h = HOTSPOTS.find(x => x.id === id);
      if (p && distance(p, h.at) <= h.radius) {
        if (id === 'fusebox') act('grinch.toggle').catch(() => {});
        else openModal(id);
      } else walkTo(h.at, id);
    }
    input.goTo = tryOpen;

    // ---------------- input handlers
    const typing = () => {
      const el = document.activeElement;
      return el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA' || el.tagName === 'SELECT' || el.isContentEditable);
    };
    const onKeyDown = e => {
      if (typing() || store.get().modal) return;
      const k = e.key.toLowerCase();
      if (['w', 'a', 's', 'd', 'arrowup', 'arrowdown', 'arrowleft', 'arrowright'].includes(k)) {
        keys.add(k); path = null; live.walkTarget = null; e.preventDefault();
      }
      if ((k === 'e' || k === 'enter' || k === ' ') && lastNear) { e.preventDefault(); tryOpen(lastNear); }
    };
    const onKeyUp = e => keys.delete(e.key.toLowerCase());
    const onBlur = () => keys.clear();

    const onPointerDown = e => {
      if (e.button !== 0) return;
      const w = toWorld(e.clientX, e.clientY);
      const sl = hitSleeper(w);
      if (sl) { onSleeperClick?.(sl, e.clientX, e.clientY); return; }
      for (const h of HOTSPOTS) if (inside(h.click, w.x, w.y)) { tryOpen(h.id); return; }
      walkTo(w);
    };
    const onPointerMove = e => {
      const w = toWorld(e.clientX, e.clientY);
      hover = { x: w.x, y: w.y, hotspot: HOTSPOTS.find(h => inside(h.click, w.x, w.y))?.id ?? null };
      const sl = hitSleeper(w);
      if (sl) {
        const hrs = Math.max(1, Math.floor((serverNow() - sl.lastSeen) / 3_600_000));
        setTooltip({ x: e.clientX, y: e.clientY, text: `${sl.name} — Passed out for ${hrs} hour${hrs === 1 ? '' : 's'}` });
      } else if (hover.hotspot && hover.hotspot !== 'fusebox') {
        const h = HOTSPOTS.find(x => x.id === hover.hotspot);
        setTooltip({ x: e.clientX, y: e.clientY, text: `${h.icon} ${h.name} — ${h.hint}` });
      } else setTooltip(null);
      canvas.style.cursor = sl || hover.hotspot ? 'pointer' : 'default';
    };
    const onPointerLeave = () => { setTooltip(null); hover.hotspot = null; };

    window.addEventListener('keydown', onKeyDown);
    window.addEventListener('keyup', onKeyUp);
    window.addEventListener('blur', onBlur);
    canvas.addEventListener('pointerdown', onPointerDown);
    canvas.addEventListener('pointermove', onPointerMove);
    canvas.addEventListener('pointerleave', onPointerLeave);

    // ---------------- loop
    const frame = now => {
      raf = requestAnimationFrame(frame);
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      const s = store.get();
      if (!s.data || !s.me) return;
      const me = s.me;
      const t = now / 1000;

      // local movement
      let p = live.positions[me];
      if (!p) p = live.positions[me] = { x: SPAWN.x, y: SPAWN.y, dir: 'down', moving: false };
      let vx = 0, vy = 0;
      if (!s.modal) {
        if (keys.has('a') || keys.has('arrowleft')) vx -= 1;
        if (keys.has('d') || keys.has('arrowright')) vx += 1;
        if (keys.has('w') || keys.has('arrowup')) vy -= 1;
        if (keys.has('s') || keys.has('arrowdown')) vy += 1;
        vx += input.dpad.x; vy += input.dpad.y;
        if (vx || vy) { path = null; live.walkTarget = null; }
      }
      if (!vx && !vy && path?.length) {
        const wp = path[0];
        const dx = wp.x - p.x, dy = wp.y - p.y;
        const d = Math.hypot(dx, dy);
        if (d < 4) {
          path.shift();
          if (!path.length) {
            path = null;
            if (live.walkTarget) { const id = live.walkTarget; live.walkTarget = null; tryOpen(id); }
          }
        } else { vx = dx / d; vy = dy / d; }
      }
      const mag = Math.hypot(vx, vy);
      let moving = false;
      if (mag > 0) {
        vx /= mag; vy /= mag;
        const nx = p.x + vx * SPEED * dt, ny = p.y + vy * SPEED * dt;
        if (isWalkable(nx, ny)) { p.x = nx; p.y = ny; moving = true; }
        else if (isWalkable(nx, p.y)) { p.x = nx; moving = true; }
        else if (isWalkable(p.x, ny)) { p.y = ny; moving = true; }
        else if (path) path = null;
        p.dir = DIR8[(Math.round(Math.atan2(vy, vx) / (Math.PI / 4)) + 8) % 8];
      }
      p.moving = moving;

      // throttle network updates to POSITION_HZ
      if (now - lastSend > 1000 / POSITION_HZ) {
        const changed = !lastSent || lastSent.x !== p.x || lastSent.y !== p.y || lastSent.moving !== p.moving || lastSent.dir !== p.dir;
        if (changed) { sendMove({ x: p.x, y: p.y, dir: p.dir, moving: p.moving }); lastSent = { ...p }; lastSend = now; }
      }

      const msLeft = s.data.settings.eventAt - serverNow();
      const stage = panicStage(msLeft);
      if (moving && stage === 'panic' && s.prefs.sound && now - lastBells > 450) { audio.bells(); lastBells = now; }
      audio.setStage(stage, s.prefs.sound, s.data.settings.grinch);

      const near = nearestHotspot(p);
      if (near !== lastNear) { lastNear = near; onNear?.(near); }

      // smoothing remote avatars
      for (const [uid, tp] of Object.entries(live.positions)) {
        const r = live.render[uid] ??= { x: tp.x, y: tp.y };
        if (uid === me) { r.x = tp.x; r.y = tp.y; continue; }
        const k = Math.min(1, dt * 12);
        r.x += (tp.x - r.x) * k; r.y += (tp.y - r.y) * k;
        if (Math.hypot(tp.x - r.x, tp.y - r.y) > 300) { r.x = tp.x; r.y = tp.y; }
      }

      // grinch footprint trail
      if (live.trailUser && Date.now() < live.trailUntil) {
        const rp = live.render[live.trailUser];
        const lastFp = live.footprints.at(-1);
        if (rp && (!lastFp || Math.hypot(lastFp.x - rp.x, lastFp.y - rp.y) > 22)) live.footprints.push({ x: rp.x, y: rp.y, at: Date.now(), i: footI++ });
      }
      if (live.footprints.length && Date.now() - live.footprints[0].at > 15000) live.footprints.shift();

      // build avatar render list
      const thr = s.sleepHours * 3_600_000;
      const sNow = serverNow();
      const avatars = [];
      for (const u of s.data.users) {
        const rp = live.render[u.id];
        const lp = live.positions[u.id];
        if (!rp || !lp) continue;
        const sleeping = !u.online && sNow - u.lastSeen >= thr;
        if (!u.online && !sleeping && u.id !== me) continue; // went home, not passed out (yet)
        if (!u.avatar && u.id !== me) continue;
        phases[u.id] ??= Math.random() * 10;
        avatars.push({
          id: u.id, name: u.name, avatar: u.avatar, x: rp.x, y: rp.y, dir: lp.dir, moving: !sleeping && lp.moving,
          sleeping, doodles: u.doodles, isMe: u.id === me, phase: phases[u.id],
        });
      }

      // camera
      const cw = canvas.clientWidth, ch = canvas.clientHeight;
      const fit = Math.min(cw / WORLD.width, ch / WORLD.height);
      const scale = Math.max(fit, cw < 700 ? 0.62 : 0.5);
      const vw = cw / scale, vh = ch / scale;
      const cx = vw >= WORLD.width ? (WORLD.width - vw) / 2 : Math.max(0, Math.min(WORLD.width - vw, p.x - vw / 2));
      const cy = vh >= WORLD.height ? (WORLD.height - vh) / 2 : Math.max(0, Math.min(WORLD.height - vh, p.y - vh / 2));
      cam = { x: cx, y: cy, scale };

      const dpr = canvas.width / Math.max(1, cw);
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      ctx.fillStyle = s.data.settings.grinch ? '#0d0f0d' : '#10161d';
      ctx.fillRect(0, 0, canvas.width, canvas.height);
      ctx.setTransform(dpr * scale, 0, 0, dpr * scale, -cx * dpr * scale, -cy * dpr * scale);

      renderWorld(ctx, {
        t, now: Date.now(), data: s.data, me, avatars, stage, msLeft, prefs: s.prefs,
        nearHotspot: near, hoverHotspot: hover.hotspot, bubbles: live.bubbles, footprints: live.footprints,
        giftPop: live.giftPops.at(-1) ?? 0,
      });

      // path preview
      if (path?.length) {
        ctx.fillStyle = 'rgba(255,255,255,0.5)';
        const end = path.at(-1);
        ctx.beginPath(); ctx.arc(end.x, end.y, 5 + Math.sin(t * 8) * 1.5, 0, Math.PI * 2); ctx.fill();
      }

      // panic ambient light (screen space)
      ctx.setTransform(1, 0, 0, 1, 0, 0);
      if (stage === 'panic') {
        const a = s.prefs.reduceMotion ? 0.1 : 0.08 + 0.08 * (0.5 + 0.5 * Math.sin(t * 4));
        const g = ctx.createRadialGradient(canvas.width / 2, canvas.height / 2, canvas.height * 0.3, canvas.width / 2, canvas.height / 2, canvas.width * 0.75);
        g.addColorStop(0, `rgba(255,0,0,${a * 0.4})`); g.addColorStop(1, `rgba(255,0,0,${a * 2.2})`);
        ctx.fillStyle = g; ctx.fillRect(0, 0, canvas.width, canvas.height);
      }
    };
    raf = requestAnimationFrame(frame);

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      window.removeEventListener('keydown', onKeyDown);
      window.removeEventListener('keyup', onKeyUp);
      window.removeEventListener('blur', onBlur);
      canvas.removeEventListener('pointerdown', onPointerDown);
      canvas.removeEventListener('pointermove', onPointerMove);
      canvas.removeEventListener('pointerleave', onPointerLeave);
      input.goTo = null;
    };
  }, [onNear, onSleeperClick]);

  return (
    <>
      <canvas ref={canvasRef} className="house-canvas" aria-label="The Christmas house. Use WASD or arrow keys to walk, click to walk somewhere, E to interact." />
      {tooltip && <div className="tooltip" style={{ left: tooltip.x + 14, top: tooltip.y + 14 }}>{tooltip.text}</div>}
    </>
  );
}
