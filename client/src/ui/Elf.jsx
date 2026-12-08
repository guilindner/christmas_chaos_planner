import { useEffect, useRef, useState } from 'react';
import { toast } from '../net.js';

// The Elf Cursor: every 3–5 minutes of active use an elf dashes in, grabs a fake cursor and drags it
// away from primary buttons. Clicks land where the *fake* cursor is. Shake the mouse, double-click
// or press Escape to shoo it. Disabled on touch devices and via Settings.
//
// Testing: add ?elf=5 to the URL to make it appear after 5 seconds.

const LATCH_MS = 25_000;
const ESCAPE_SPEED = 0.6;

function nextDelay() {
  const override = Number(new URLSearchParams(location.search).get('elf'));
  if (override > 0) return override * 1000;
  return (180 + Math.random() * 120) * 1000;
}

const PRIMARY_SELECTOR = '[data-primary], .btn.primary';

export function Elf() {
  const [phase, setPhase] = useState('hidden'); // hidden | dashing | latched | fleeing
  const [from, setFrom] = useState({ x: 0, y: 0 });
  const [, force] = useState(0);
  const st = useRef({ real: { x: innerWidth / 2, y: innerHeight / 2 }, off: { x: 0, y: 0 }, vel: { x: 0, y: 0 }, reversals: [], lastDx: 0, activeMs: 0 });
  const phaseRef = useRef(phase);
  phaseRef.current = phase;

  // schedule appearances based on active time (visible tab + recent mouse movement)
  useEffect(() => {
    if (matchMedia('(pointer: coarse)').matches) return;
    let target = nextDelay();
    let lastMove = 0;
    const onMove = e => {
      st.current.real = { x: e.clientX, y: e.clientY };
      lastMove = Date.now();
    };
    window.addEventListener('pointermove', onMove, { passive: true });
    const tick = setInterval(() => {
      if (phaseRef.current !== 'hidden') return;
      if (document.visibilityState === 'visible' && Date.now() - lastMove < 30_000) st.current.activeMs += 1000;
      if (st.current.activeMs >= target) {
        st.current.activeMs = 0;
        target = nextDelay();
        const el = document.activeElement;
        if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return; // be merciful while typing
        const side = Math.random() < 0.5 ? -60 : innerWidth + 60;
        setFrom({ x: side, y: innerHeight * (0.3 + Math.random() * 0.5) });
        st.current.off = { x: 0, y: 0 };
        setPhase('dashing');
        setTimeout(() => setPhase(p => (p === 'dashing' ? 'latched' : p)), 650);
      }
    }, 1000);
    return () => { clearInterval(tick); window.removeEventListener('pointermove', onMove); };
  }, []);

  // latched behavior: drift the fake cursor away from primary buttons, hijack clicks, detect shakes
  useEffect(() => {
    if (phase !== 'latched') return;
    document.body.classList.add('elf-active');
    const s = st.current;
    s.reversals = [];
    let raf;
    const started = Date.now();

    const shoo = reason => {
      if (phaseRef.current !== 'latched') return;
      setPhase('fleeing');
      toast(reason === 'timeout' ? '🧝 The elf got bored and wandered off.' : '🧝 Shoo! The elf scampers back behind the furniture.', 'info', 2500);
      setTimeout(() => setPhase('hidden'), 700);
    };

    const loop = () => {
      raf = requestAnimationFrame(loop);
      const v = { x: s.real.x + s.off.x, y: s.real.y + s.off.y };
      // repel from the nearest primary button
      let fx = 0, fy = 0;
      for (const b of document.querySelectorAll(PRIMARY_SELECTOR)) {
        const r = b.getBoundingClientRect();
        if (!r.width) continue;
        const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
        const dx = v.x - cx, dy = v.y - cy;
        const d = Math.hypot(dx, dy);
        if (d < 220) { const k = (220 - d) / 220; fx += (dx / (d || 1)) * k * 3.2; fy += (dy / (d || 1)) * k * 3.2; }
      }
      // mischievous wobble
      const t = Date.now() / 1000;
      fx += Math.sin(t * 2.3) * 0.6; fy += Math.cos(t * 1.7) * 0.5;
      s.off.x = Math.max(-170, Math.min(170, s.off.x + fx));
      s.off.y = Math.max(-140, Math.min(140, s.off.y + fy));
      s.off.x *= 0.995; s.off.y *= 0.995;
      if (Date.now() - started > LATCH_MS) shoo('timeout');
      force(x => (x + 1) % 1e6);
    };
    raf = requestAnimationFrame(loop);

    const onMove = e => {
      const dx = e.movementX;
      if (Math.abs(dx) > 12 * ESCAPE_SPEED) {
        if (s.lastDx && Math.sign(dx) !== Math.sign(s.lastDx)) s.reversals.push(Date.now());
        s.lastDx = dx;
      }
      s.reversals = s.reversals.filter(ts => Date.now() - ts < 900);
      if (s.reversals.length >= 5) shoo('shake');
    };

    const block = e => {
      if (!e.isTrusted || e.target.closest?.('.toasts')) return;
      e.preventDefault();
      e.stopPropagation();
    };
    const redirectClick = e => {
      if (!e.isTrusted) return;
      e.preventDefault();
      e.stopPropagation();
      const vx = s.real.x + s.off.x, vy = s.real.y + s.off.y;
      const el = document.elementFromPoint(vx, vy);
      if (!el) return;
      if (el.tagName === 'CANVAS') {
        const init = { bubbles: true, clientX: vx, clientY: vy, button: 0, pointerId: 1, isPrimary: true };
        el.dispatchEvent(new PointerEvent('pointerdown', init));
        el.dispatchEvent(new PointerEvent('pointerup', init));
      } else if (['INPUT', 'TEXTAREA', 'SELECT'].includes(el.tagName)) {
        el.focus();
        if (el.type === 'checkbox' || el.type === 'radio') el.click();
      } else {
        el.closest('button, a, label, [role="button"]')?.click?.();
      }
    };
    const onDbl = e => { if (e.isTrusted) { e.preventDefault(); e.stopPropagation(); shoo('dbl'); } };
    const onKey = e => { if (e.key === 'Escape') shoo('esc'); };

    window.addEventListener('pointermove', onMove, true);
    window.addEventListener('pointerdown', block, true);
    window.addEventListener('mousedown', block, true);
    window.addEventListener('pointerup', block, true);
    window.addEventListener('click', redirectClick, true);
    window.addEventListener('dblclick', onDbl, true);
    window.addEventListener('keydown', onKey, true);
    return () => {
      cancelAnimationFrame(raf);
      document.body.classList.remove('elf-active');
      window.removeEventListener('pointermove', onMove, true);
      window.removeEventListener('pointerdown', block, true);
      window.removeEventListener('mousedown', block, true);
      window.removeEventListener('pointerup', block, true);
      window.removeEventListener('click', redirectClick, true);
      window.removeEventListener('dblclick', onDbl, true);
      window.removeEventListener('keydown', onKey, true);
    };
  }, [phase]);

  if (phase === 'hidden') return null;
  const s = st.current;
  const v = { x: s.real.x + s.off.x, y: s.real.y + s.off.y };
  const pos = phase === 'dashing' ? v : phase === 'fleeing' ? from : v;
  return (
    <div className="elf-layer" aria-hidden="true">
      <div
        className={`elf ${phase}`}
        style={{
          transform: `translate(${phase === 'dashing' && !s.dashStarted ? from.x : pos.x}px, ${phase === 'dashing' && !s.dashStarted ? from.y : pos.y}px)`,
        }}
        ref={el => { if (el && phase === 'dashing' && !s.dashStarted) { s.dashStarted = true; requestAnimationFrame(() => force(x => x + 1)); } if (phase !== 'dashing') s.dashStarted = false; }}
      >
        <span className="elf-body">🧝</span>
        {phase === 'latched' && <span className="elf-say">Hehehe! (shake to shoo)</span>}
      </div>
      {phase === 'latched' && (
        <svg className="fake-cursor" style={{ transform: `translate(${v.x}px, ${v.y}px)` }} width="22" height="30" viewBox="0 0 22 30">
          <path d="M1 1 L1 23 L7 17 L11 28 L15 26 L11 16 L19 16 Z" fill="#fff" stroke="#000" strokeWidth="1.5" />
        </svg>
      )}
    </div>
  );
}
