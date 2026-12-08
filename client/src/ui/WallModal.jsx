import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal.jsx';
import { useStore, live, strokeLive, strokeEnd, sendStamp } from '../net.js';
import { DRAW_PALETTE, GRINCH_PALETTE, DRAW_STAMPS, WALL_CANVAS } from '../../../shared/constants.js';
import { drawWall } from '../house/wallCanvas.js';

const { width: W, height: H } = WALL_CANVAS;

export function WallModal() {
  const grinch = useStore(s => s.data.settings.grinch);
  const palette = grinch ? GRINCH_PALETTE : DRAW_PALETTE;
  const [color, setColor] = useState(palette[0]);
  const [size, setSize] = useState(8);
  const [stamp, setStamp] = useState(null);
  const canvasRef = useRef(null);
  const mine = useRef(null); // stroke in progress {strokeId, color, size, points, pending}
  const opts = useRef({});
  opts.current = { color, size, stamp };

  // Grinch mode locks the palette to greens/black (existing art stays).
  useEffect(() => { if (!palette.includes(color)) setColor(palette[0]); }, [grinch]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const c = canvasRef.current;
    c.width = W; c.height = H;
    const ctx = c.getContext('2d');
    let raf;
    const draw = () => {
      ctx.clearRect(0, 0, W, H);
      drawWall(ctx, 0, 0, W, H, mine.current ? [mine.current] : []);
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    const flush = setInterval(() => {
      const m = mine.current;
      if (m?.pending.length) { strokeLive({ strokeId: m.strokeId, color: m.color, size: m.size, points: m.pending }); m.pending = []; }
    }, 50);
    return () => { cancelAnimationFrame(raf); clearInterval(flush); };
  }, []);

  const pos = e => {
    const r = canvasRef.current.getBoundingClientRect();
    return [Math.round(((e.clientX - r.left) / r.width) * W * 10) / 10, Math.round(((e.clientY - r.top) / r.height) * H * 10) / 10];
  };

  const down = e => {
    e.preventDefault();
    const p = pos(e);
    const o = opts.current;
    if (o.stamp) { sendStamp({ x: p[0], y: p[1], stamp: o.stamp, size: o.size }); return; }
    canvasRef.current.setPointerCapture(e.pointerId);
    mine.current = { strokeId: `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`, color: o.color, size: o.size, points: [p], pending: [p] };
  };
  const move = e => {
    const m = mine.current;
    if (!m) return;
    const p = pos(e);
    const lastP = m.points.at(-1);
    if (Math.hypot(p[0] - lastP[0], p[1] - lastP[1]) < 1.5) return;
    if (m.points.length > 4900) return up();
    m.points.push(p); m.pending.push(p);
  };
  const up = () => {
    const m = mine.current;
    if (!m) return;
    if (m.pending.length) strokeLive({ strokeId: m.strokeId, color: m.color, size: m.size, points: m.pending });
    strokeEnd({ strokeId: m.strokeId });
    // keep drawing it locally until the server echoes it back as persisted
    live.liveStrokes[m.strokeId] = { color: m.color, size: m.size, points: m.points };
    mine.current = null;
  };

  return (
    <Modal title="The Living Room Wall" icon="🎨" wide>
      <div className="wall-tools">
        <div className="swatches" role="radiogroup" aria-label="Color">
          {palette.map(c => (
            <button key={c} role="radio" aria-checked={!stamp && color === c} aria-label={c}
              className={`swatch ${!stamp && color === c ? 'on' : ''}`} style={{ background: c }}
              onClick={() => { setColor(c); setStamp(null); }} />
          ))}
        </div>
        <label className="size">Brush <input type="range" min="2" max="40" value={size} onChange={e => setSize(Number(e.target.value))} /> <span>{size}px</span></label>
        <div className="stamps" role="radiogroup" aria-label="Stamps">
          {DRAW_STAMPS.map(s => (
            <button key={s} role="radio" aria-checked={stamp === s} className={`stamp ${stamp === s ? 'on' : ''}`} onClick={() => setStamp(stamp === s ? null : s)}>{s}</button>
          ))}
        </div>
      </div>
      {grinch && <p className="grinch-note">💚 The Grinch locked the paint cabinet: greens and black only.</p>}
      <canvas ref={canvasRef} className="wall-canvas" onPointerDown={down} onPointerMove={move} onPointerUp={up} onPointerCancel={up} />
      <p className="muted small">Everyone draws on the same wall, live. There's no "clear all" — if you hate it, paint over it. It also shows up on the living room wall.</p>
    </Modal>
  );
}
