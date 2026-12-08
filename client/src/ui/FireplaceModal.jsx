import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal.jsx';
import { useStore, act, serverNow } from '../net.js';
import { STOCKING_PATTERNS, TRINKETS } from '../../../shared/constants.js';
import { drawStocking } from '../house/sprites.js';
import { formatCountdown } from '../house/renderer.js';

const COLORS = ['#c0392b', '#1e8449', '#2563a8', '#f1c40f', '#7d3c98', '#ecf0f1', '#111111', '#e67e22'];

function StockingCanvas({ s, size = 70, upsideDown = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const dpr = window.devicePixelRatio || 1;
    c.width = size * dpr; c.height = size * 1.3 * dpr;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size * 1.3);
    drawStocking(ctx, s, size / 2 - 4, 6, { scale: size / 50, upsideDown });
  }, [s, size, upsideDown]);
  return <canvas ref={ref} style={{ width: size, height: size * 1.3 }} />;
}

export function FireplaceModal() {
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const grinch = data.settings.grinch;
  const mine = data.stockings.find(s => s.userId === me);
  const [stuffing, setStuffing] = useState(null);
  const [editing, setEditing] = useState(!mine);
  const nameOf = id => data.users.find(u => u.id === id)?.name ?? '?';
  const slots = Array.from({ length: data.stockingSlots }, (_, i) => data.stockings.find(s => s.slot === i) ?? { slot: i, empty: true });

  return (
    <Modal title="Fireplace Mantle" icon="🧦" wide>
      <p className="muted">
        {data.stockingsSealed
          ? <>🔒 Stockings are sealed until the big day ({formatCountdown(data.settings.eventAt - serverNow())} to go). You can see how full they are, but not what's inside.</>
          : <>🔓 The seal is broken! Open your stocking to see what people left you.</>}
      </p>
      <div className={`mantle ${grinch ? 'upside' : ''}`}>
        {slots.map(s => (
          <div key={s.slot} className={`hook ${s.empty ? 'empty' : ''} ${s.userId === me ? 'mine' : ''}`}>
            {s.empty ? (
              <span className="muted small">hook {s.slot + 1}</span>
            ) : (
              <button className="stocking-btn" onClick={() => s.userId !== me && setStuffing(s)} disabled={s.userId === me}
                title={s.userId === me ? 'Your stocking' : `Stuff ${nameOf(s.userId)}'s stocking`}>
                <StockingCanvas s={s} upsideDown={grinch} />
                <span className="who">{s.userId === me ? 'You' : nameOf(s.userId)}</span>
                {s.count > 0 && <span className="badge">{s.count}</span>}
                {s.hasCoal && <span className="smoke" title="Something in here is smoking…">💨</span>}
              </button>
            )}
          </div>
        ))}
      </div>

      {mine && !editing && (
        <section className="row wrap between">
          <div>
            <h3>Your stocking</h3>
            <p className="muted small">{mine.count} item{mine.count === 1 ? '' : 's'} inside{mine.hasCoal ? ' (and it smells faintly of coal 💨)' : ''}.</p>
          </div>
          <button className="btn" onClick={() => setEditing(true)}>Restyle / move my stocking</button>
        </section>
      )}
      {mine?.items && (
        <section className="stocking-contents">
          <h3>🎉 What's in your stocking</h3>
          {mine.items.length === 0 && <p className="muted">…nothing. Not even coal. Somehow that's worse.</p>}
          <ul className="plain">
            {mine.items.map(i => (
              <li key={i.id} className="stocking-item">
                <span className="big-emoji small">{i.type === 'COAL' ? '🪨' : i.type === 'TRINKET' ? i.trinket : '💌'}</span>
                <span>{i.type === 'COAL' ? <strong>A lump of coal.</strong> : null} {i.message}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
      {editing && <HangForm mine={mine} slots={slots} onDone={() => setEditing(false)} />}
      {stuffing && <StuffForm s={stuffing} name={nameOf(stuffing.userId)} onDone={() => setStuffing(null)} />}
    </Modal>
  );
}

function HangForm({ mine, slots, onDone }) {
  const me = useStore(s => s.data.users.find(u => u.id === s.me));
  const firstFree = slots.find(s => s.empty)?.slot ?? 0;
  const [f, setF] = useState({
    slot: mine?.slot ?? firstFree, pattern: mine?.pattern ?? 'stripes', primary: mine?.primary ?? '#c0392b',
    secondary: mine?.secondary ?? '#ecf0f1', cuffName: mine?.cuffName ?? me.name.slice(0, 14),
  });
  const submit = async e => {
    e.preventDefault();
    try { await act('stocking.hang', { ...f, slot: Number(f.slot) }); onDone(); } catch { /* toasted */ }
  };
  return (
    <form className="hang-form" onSubmit={submit}>
      <h3>{mine ? 'Restyle your stocking' : 'Hang your stocking'}</h3>
      <div className="row wrap">
        <StockingCanvas s={f} size={90} />
        <div className="grow">
          <label>Hook
            <select value={f.slot} onChange={e => setF({ ...f, slot: Number(e.target.value) })}>
              {slots.filter(s => s.empty || s.slot === mine?.slot).map(s => <option key={s.slot} value={s.slot}>Hook {s.slot + 1}</option>)}
            </select>
          </label>
          <label>Name on the cuff<input value={f.cuffName} onChange={e => setF({ ...f, cuffName: e.target.value })} maxLength={14} required /></label>
          <fieldset><legend>Pattern</legend>
            <div className="chips">{STOCKING_PATTERNS.map(p => <button type="button" key={p} className={`chip ${f.pattern === p ? 'on' : ''}`} onClick={() => setF({ ...f, pattern: p })}>{p}</button>)}</div>
          </fieldset>
          {[['primary', 'Main color'], ['secondary', 'Pattern color']].map(([k, l]) => (
            <fieldset key={k}><legend>{l}</legend>
              <div className="swatches">{COLORS.map(c => <button type="button" key={c} aria-label={c} className={`swatch ${f[k] === c ? 'on' : ''}`} style={{ background: c }} onClick={() => setF({ ...f, [k]: c })} />)}</div>
            </fieldset>
          ))}
        </div>
      </div>
      <div className="row">
        <button className="btn primary" data-primary>{mine ? 'Save' : 'Hang it up 🧦'}</button>
        {mine && <button type="button" className="btn" onClick={onDone}>Cancel</button>}
      </div>
    </form>
  );
}

function StuffForm({ s, name, onDone }) {
  const [type, setType] = useState('NOTE');
  const [trinket, setTrinket] = useState(TRINKETS[0]);
  const [message, setMessage] = useState('');
  const submit = async e => {
    e.preventDefault();
    try { await act('stocking.stuff', { stockingId: s.id, type, trinket, message }); onDone(); } catch { /* toasted */ }
  };
  return (
    <div className="modal-backdrop" onPointerDown={e => e.target === e.currentTarget && onDone()}>
      <form className="modal small" onSubmit={submit}>
        <header className="modal-head"><h2>🧦 Stuff {name}'s stocking</h2><button type="button" className="icon-btn close" onClick={onDone}>✕</button></header>
        <div className="modal-body">
          <p className="muted small">Completely anonymous. They'll only see it on the big day. You've put {s.iStuffed}/5 things in here.</p>
          <div className="seg">
            {[['NOTE', '💌 Note'], ['TRINKET', '🧸 Trinket'], ['COAL', '🪨 Coal']].map(([k, l]) => (
              <button type="button" key={k} className={type === k ? 'on' : ''} onClick={() => setType(k)}>{l}</button>
            ))}
          </div>
          {type === 'TRINKET' && (
            <div className="chips">{TRINKETS.map(t => <button type="button" key={t} className={`chip emoji ${trinket === t ? 'on' : ''}`} onClick={() => setTrinket(t)}>{t}</button>)}</div>
          )}
          <label>{type === 'NOTE' ? 'Your note' : 'Attach a message (optional)'}
            <textarea value={message} onChange={e => setMessage(e.target.value)} maxLength={280} rows={3} required={type === 'NOTE'}
              placeholder={type === 'COAL' ? 'You know what you did.' : 'Merry Christmas!'} />
          </label>
          <button className="btn primary" data-primary>Drop it in</button>
        </div>
      </form>
    </div>
  );
}
