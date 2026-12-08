import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal.jsx';
import { Check } from './Check.jsx';
import { useStore, act, store, toast } from '../net.js';
import { ORNAMENT_TYPES, TOPPER_TYPES, WISHLIST_MIN, WISHLIST_MAX, MAX_ORNAMENTS_PER_USER } from '../../../shared/constants.js';
import { drawTree, insideTree } from '../house/tree.js';
import { drawOrnament } from '../house/sprites.js';

export function TreeModal() {
  const modal = useStore(s => s.modal);
  const tab = modal.tab ?? 'gifts';
  const setTab = t => store.set({ modal: { ...modal, tab: t } });
  return (
    <Modal title="Christmas Tree" icon="🎄" wide tabs={[['gifts', '🎁 Gift exchange'], ['decorate', '✨ Decorate']]} tab={tab} onTab={setTab}>
      {tab === 'gifts' ? <Gifts /> : <Decorate />}
    </Modal>
  );
}

// ------------------------------------------------------------------ gift exchange

function Gifts() {
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const isAdmin = data.users.find(u => u.id === me)?.isAdmin;
  const { mySanta, settings } = data;
  const others = data.users.filter(u => u.id !== me);
  const [openUser, setOpenUser] = useState(mySanta?.receiverId ?? null);

  return (
    <div className="gifts">
      <div className={`santa-card ${mySanta ? 'drawn' : ''}`}>
        {mySanta ? (
          <>
            <div className="big-emoji">🎅</div>
            <div>
              <p className="muted small">Your Secret Santa match (shh!)</p>
              <h3>You're getting a gift for <strong>{mySanta.receiverName}</strong></h3>
              <p className="muted small">Budget cap: <strong>${settings.budgetCap}</strong></p>
              <label className="check">
                <Check checked={mySanta.isPurchased} onToggle={v => act('santa.purchased', { value: v })} />
                <span>I bought their gift {mySanta.isPurchased && '🎁 (it\'s under the tree!)'}</span>
              </label>
            </div>
          </>
        ) : (
          <>
            <div className="big-emoji">🎩</div>
            <div>
              <h3>{settings.isDrawn ? 'You joined after the draw' : 'Names not drawn yet'}</h3>
              <p className="muted">{settings.isDrawn ? 'Ask the host to redraw so you get a match.' : 'The host will draw names soon. Fill in your wishlist meanwhile!'} Budget cap: <strong>${settings.budgetCap}</strong>.</p>
            </div>
          </>
        )}
      </div>

      <MyWishlist items={data.wishlists[me] ?? []} />

      <section>
        <h3>Everyone's wishlists</h3>
        <p className="muted small">Claims are anonymous: the owner never sees who claimed or bought what.</p>
        {others.length === 0 && <p className="empty">Nobody else has moved in yet.</p>}
        {others.map(u => {
          const items = data.wishlists[u.id] ?? [];
          const isMatch = mySanta?.receiverId === u.id;
          return (
            <article key={u.id} className={`wish-user ${isMatch ? 'match' : ''}`}>
              <button className="dish-name" onClick={() => setOpenUser(openUser === u.id ? null : u.id)} aria-expanded={openUser === u.id}>
                <span className="caret">{openUser === u.id ? '▾' : '▸'}</span> {u.name} {isMatch && <span className="tag gold">your match</span>}
                <span className="muted small"> · {items.length} wish{items.length === 1 ? '' : 'es'}</span>
              </button>
              {openUser === u.id && (
                <ul className="plain wish-list">
                  {items.length === 0 && <li className="muted small">No wishes yet. Socks it is.</li>}
                  {items.map(w => (
                    <li key={w.id} className={`wish ${w.purchased ? 'bought' : ''}`}>
                      <div className="grow">
                        <strong>{w.title}</strong>
                        {w.url && <> · <a href={w.url} target="_blank" rel="noopener noreferrer nofollow">link ↗</a></>}
                        {w.notes && <div className="muted small">{w.notes}</div>}
                      </div>
                      {w.claimed && !w.claimedByMe && <span className="tag">{w.purchased ? '🎁 bought' : '🔒 claimed'}</span>}
                      {!w.claimed && <button className="btn small primary" data-primary onClick={() => act('wish.claim', { id: w.id })}>Claim</button>}
                      {w.claimedByMe && (
                        <>
                          <label className="check small"><Check checked={w.purchased} onToggle={v => act('wish.purchased', { id: w.id, value: v })} /> bought</label>
                          {!w.purchased && <button className="btn small" onClick={() => act('wish.claim', { id: w.id })}>Release</button>}
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </article>
          );
        })}
      </section>

      {isAdmin && <AdminSanta />}
    </div>
  );
}

function MyWishlist({ items }) {
  const [form, setForm] = useState({ title: '', url: '', notes: '' });
  const [editing, setEditing] = useState(null);
  const full = items.length >= WISHLIST_MAX;
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));
  const submit = async e => {
    e.preventDefault();
    try {
      if (editing) await act('wish.update', { id: editing, ...form });
      else await act('wish.add', form);
      setForm({ title: '', url: '', notes: '' }); setEditing(null);
    } catch { /* toasted */ }
  };
  return (
    <section className="my-wishlist">
      <h3>My wishlist <span className="muted small">({items.length}/{WISHLIST_MAX}{items.length < WISHLIST_MIN ? ` — add at least ${WISHLIST_MIN}` : ''})</span></h3>
      <ul className="plain wish-list">
        {items.map(w => (
          <li key={w.id} className="wish">
            <div className="grow">
              <strong>{w.title}</strong>{w.url && <> · <a href={w.url} target="_blank" rel="noopener noreferrer nofollow">link ↗</a></>}
              {w.notes && <div className="muted small">{w.notes}</div>}
            </div>
            <button className="icon-btn" title="Edit" onClick={() => { setEditing(w.id); setForm({ title: w.title, url: w.url ?? '', notes: w.notes }); }}>✏️</button>
            <button className="icon-btn" title="Delete" onClick={() => act('wish.delete', { id: w.id })}>🗑️</button>
          </li>
        ))}
      </ul>
      {(!full || editing) && (
        <form className="row wrap" onSubmit={submit}>
          <input className="grow" value={form.title} onChange={set('title')} placeholder="I wish for…" maxLength={100} required aria-label="Wish title" />
          <input value={form.url} onChange={set('url')} placeholder="https://link (optional)" maxLength={500} type="url" aria-label="Link" />
          <input value={form.notes} onChange={set('notes')} placeholder="Size / color / notes" maxLength={200} aria-label="Notes" />
          <button className="btn primary" data-primary>{editing ? 'Save' : 'Add wish'}</button>
          {editing && <button type="button" className="btn" onClick={() => { setEditing(null); setForm({ title: '', url: '', notes: '' }); }}>Cancel</button>}
        </form>
      )}
      <p className="muted small">You will never see who claimed your wishes. That's the magic.</p>
    </section>
  );
}

function AdminSanta() {
  const data = useStore(s => s.data);
  const { settings, users } = data;
  const [budget, setBudget] = useState(settings.budgetCap);
  const [pair, setPair] = useState(['', '']);
  const nameOf = id => users.find(u => u.id === id)?.name ?? '?';

  const addPair = () => {
    if (!pair[0] || !pair[1] || pair[0] === pair[1]) return toast('Pick two different people', 'warn');
    const exists = settings.exclusions.some(([a, b]) => (a === pair[0] && b === pair[1]) || (a === pair[1] && b === pair[0]));
    if (exists) return toast('That pair is already excluded', 'warn');
    act('admin.settings', { exclusions: [...settings.exclusions, pair] });
    setPair(['', '']);
  };
  const draw = () => {
    if (settings.isDrawn && !confirm('Redraw? Everyone gets a NEW match and the old ones are thrown away.')) return;
    act('admin.draw');
  };

  return (
    <section className="admin-box">
      <h3>🎩 Host: Secret Santa setup</h3>
      <form className="row wrap" onSubmit={e => { e.preventDefault(); act('admin.settings', { budgetCap: Number(budget) }); }}>
        <label>Budget cap ($)<input type="number" min="0" step="1" value={budget} onChange={e => setBudget(e.target.value)} style={{ width: 100 }} /></label>
        <button className="btn">Save budget</button>
      </form>
      <h4>Exclusions <span className="muted small">(couples, roommates… they won't draw each other)</span></h4>
      <ul className="plain">
        {settings.exclusions.map(([a, b], i) => (
          <li key={i} className="row between">
            <span>{nameOf(a)} ✕ {nameOf(b)}</span>
            <button className="icon-btn" onClick={() => act('admin.settings', { exclusions: settings.exclusions.filter((_, j) => j !== i) })}>🗑️</button>
          </li>
        ))}
      </ul>
      <div className="row wrap">
        {[0, 1].map(k => (
          <select key={k} value={pair[k]} onChange={e => setPair(p => (k ? [p[0], e.target.value] : [e.target.value, p[1]]))} aria-label={`Person ${k + 1}`}>
            <option value="">Pick someone…</option>
            {users.map(u => <option key={u.id} value={u.id}>{u.name}</option>)}
          </select>
        ))}
        <button className="btn" onClick={addPair}>Add exclusion</button>
      </div>
      <div className="row wrap" style={{ marginTop: 12 }}>
        <button className="btn primary" data-primary onClick={draw}>{settings.isDrawn ? '🔁 Redraw names' : '🎩 Draw names'} ({users.length} people)</button>
        {settings.isDrawn && <button className="btn danger" onClick={() => confirm('Cancel the draw entirely?') && act('admin.resetDraw')}>Cancel draw</button>}
      </div>
      <p className="muted small">Even the host can't see who got whom. Everyone currently registered is included.</p>
    </section>
  );
}

// ------------------------------------------------------------------ decorate

const TREE_W = 340, TREE_H = 500;

function Decorate() {
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const canvasRef = useRef(null);
  const [label, setLabel] = useState('');
  const [drag, setDrag] = useState(null); // {type, x, y, id?}
  const [hover, setHover] = useState(null); // {o, x, y}
  const [selected, setSelected] = useState(null);
  const [topperType, setTopperType] = useState('star');
  const [topperLabel, setTopperLabel] = useState('');
  const stateRef = useRef({});
  stateRef.current = { data, drag, hover, me };

  const grinch = data.settings.grinch;
  const myCount = data.ornaments.filter(o => o.userId === me && !o.isTopper).length;
  const topper = data.ornaments.find(o => o.isTopper);
  const myAvatar = data.users.find(u => u.id === me)?.avatar;

  // render loop
  useEffect(() => {
    const c = canvasRef.current;
    const ctx = c.getContext('2d');
    const dpr = window.devicePixelRatio || 1;
    c.width = TREE_W * dpr; c.height = TREE_H * dpr;
    let raf;
    const draw = now => {
      const { data: d, drag: dr, hover: hv, me: m } = stateRef.current;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      const bg = ctx.createLinearGradient(0, 0, 0, TREE_H);
      bg.addColorStop(0, d.settings.grinch ? '#111' : '#173a2a'); bg.addColorStop(1, d.settings.grinch ? '#1c1c1c' : '#0d2219');
      ctx.fillStyle = bg; ctx.fillRect(0, 0, TREE_W, TREE_H);
      const orns = dr?.id ? d.ornaments.filter(o => o.id !== dr.id) : d.ornaments;
      drawTree(ctx, 20, 30, TREE_W - 40, TREE_H - 70, {
        grinch: d.settings.grinch, ornaments: orns, users: d.users, t: now / 1000, ornSize: 26, hoverId: hv?.o.id, ghostOutline: true,
      });
      if (dr && dr.inCanvas) {
        ctx.globalAlpha = dr.valid ? 0.95 : 0.4;
        drawOrnament(ctx, dr.type, dr.cx, dr.cy, 26, { avatar: d.users.find(u => u.id === m)?.avatar, t: now / 1000 });
        ctx.globalAlpha = 1;
      }
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, []);

  const toNorm = (clientX, clientY) => {
    const r = canvasRef.current.getBoundingClientRect();
    const cx = ((clientX - r.left) / r.width) * TREE_W, cy = ((clientY - r.top) / r.height) * TREE_H;
    return { cx, cy, nx: (cx - 20) / (TREE_W - 40), ny: (cy - 30) / (TREE_H - 70), inCanvas: cx >= 0 && cy >= 0 && cx <= TREE_W && cy <= TREE_H };
  };

  const hitOrnament = (nx, ny) => {
    if (data.settings.grinch) return null;
    let best = null;
    for (const o of data.ornaments) {
      if (o.isTopper) continue;
      const d = Math.hypot((o.x - nx) * (TREE_W - 40), (o.y - ny) * (TREE_H - 70));
      if (d < 16 && (!best || d < best.d)) best = { o, d };
    }
    return best?.o ?? null;
  };

  // global pointer tracking while dragging
  useEffect(() => {
    if (!drag) return;
    const move = e => {
      const p = toNorm(e.clientX, e.clientY);
      setDrag(d => d && { ...d, ...p, x: e.clientX, y: e.clientY, valid: p.inCanvas && insideTree(p.nx, p.ny) });
    };
    const up = async e => {
      const p = toNorm(e.clientX, e.clientY);
      const d = stateRef.current.drag;
      setDrag(null);
      if (!d) return;
      if (!(p.inCanvas && insideTree(p.nx, p.ny))) {
        if (p.inCanvas) toast('Ornaments go on the branches, not in the air 🎄', 'warn', 2500);
        return;
      }
      try {
        if (d.id) await act('orn.move', { id: d.id, x: p.nx, y: p.ny });
        else { await act('orn.add', { type: d.type, x: p.nx, y: p.ny, label }); setLabel(''); }
      } catch { /* toasted */ }
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up, { once: true });
    return () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  }, [!!drag]); // eslint-disable-line react-hooks/exhaustive-deps

  const startPaletteDrag = type => e => {
    e.preventDefault();
    if (myCount >= MAX_ORNAMENTS_PER_USER) return toast(`You've hung all ${MAX_ORNAMENTS_PER_USER} of your ornaments — remove one first`, 'warn');
    setSelected(null);
    setDrag({ type, x: e.clientX, y: e.clientY, ...toNorm(e.clientX, e.clientY), valid: false });
  };

  const onCanvasDown = e => {
    const p = toNorm(e.clientX, e.clientY);
    const o = hitOrnament(p.nx, p.ny);
    if (!o) { setSelected(null); return; }
    setSelected(o.id);
    if (o.userId === me) { e.preventDefault(); setDrag({ type: o.type, id: o.id, x: e.clientX, y: e.clientY, ...p, valid: true }); }
  };
  const onCanvasMove = e => {
    if (drag) return;
    const p = toNorm(e.clientX, e.clientY);
    const o = hitOrnament(p.nx, p.ny);
    setHover(o ? { o, x: e.clientX, y: e.clientY } : null);
  };

  const sel = data.ornaments.find(o => o.id === selected);

  return (
    <div className="decorate">
      <div className="tree-stage">
        {grinch && <div className="grinch-note">💚 Grinch mode: the tree is a twig and the ornaments are on the floor. You can still hang new ones inside the dashed outline — they'll come back when Christmas is restored.</div>}
        <canvas
          ref={canvasRef}
          className="tree-canvas"
          onPointerDown={onCanvasDown}
          onPointerMove={onCanvasMove}
          onPointerLeave={() => setHover(null)}
        />
        {hover && !drag && (
          <div className="tooltip" style={{ left: hover.x + 14, top: hover.y + 14, position: 'fixed' }}>
            <strong>{ORNAMENT_TYPES[hover.o.type]?.label}</strong> by {hover.o.userName}
            {hover.o.label && <div>“{hover.o.label}”</div>}
          </div>
        )}
      </div>

      <div className="ornament-panel">
        <h3>Drag an ornament onto the tree</h3>
        <p className="muted small">You've hung {myCount}/{MAX_ORNAMENTS_PER_USER}. Drag your own ornaments to move them.</p>
        <label>Note on your next ornament (optional)
          <input value={label} onChange={e => setLabel(e.target.value)} maxLength={60} placeholder="e.g. For Grandma's cookies" />
        </label>
        {['classic', 'chaotic'].map(kind => (
          <div key={kind}>
            <h4>{kind === 'classic' ? 'Classic' : 'Chaotic'}</h4>
            <div className="ornament-palette">
              {Object.entries(ORNAMENT_TYPES).filter(([, v]) => v.kind === kind).map(([type, v]) => (
                <button key={type} className="orn-chip" onPointerDown={startPaletteDrag(type)} title={v.label} aria-label={`Drag ${v.label}`}>
                  <OrnamentIcon type={type} avatar={myAvatar} />
                  <span>{v.label}</span>
                </button>
              ))}
            </div>
          </div>
        ))}

        {sel && (
          <div className="selected-orn">
            <strong>{ORNAMENT_TYPES[sel.type]?.label}</strong> by {sel.userName}
            {sel.userId === me ? (
              <div className="row wrap">
                <input defaultValue={sel.label} maxLength={60} placeholder="Note" onBlur={e => e.target.value !== sel.label && act('orn.update', { id: sel.id, label: e.target.value })} />
                <button className="btn small danger" onClick={() => { act('orn.delete', { id: sel.id }); setSelected(null); }}>Remove</button>
              </div>
            ) : sel.label ? <p>“{sel.label}”</p> : null}
          </div>
        )}

        <div className="topper-box">
          <h4>👑 The Tree Topper</h4>
          <p className="small">{topper ? <>Currently: <strong>{topper.type.replace(/-/g, ' ')}</strong> by {topper.userName}{topper.label && <> — “{topper.label}”</>}</> : 'Nobody has claimed the top yet!'}</p>
          <div className="row wrap">
            <select value={topperType} onChange={e => setTopperType(e.target.value)} aria-label="Topper type">
              {TOPPER_TYPES.map(t => <option key={t} value={t}>{t.replace(/-/g, ' ')}</option>)}
            </select>
            <input value={topperLabel} onChange={e => setTopperLabel(e.target.value)} placeholder="Victory message" maxLength={60} />
            <button className="btn primary" data-primary onClick={() => act('orn.topper', { type: topperType, label: topperLabel })}>
              {topper && topper.userId !== me ? 'Knock it off & claim the top' : 'Claim the top'}
            </button>
          </div>
          <p className="muted small">Everyone gets a chat announcement when the topper changes. Diplomacy optional.</p>
        </div>
      </div>

      {drag && !drag.inCanvas && (
        <div className="drag-ghost" style={{ left: drag.x, top: drag.y }}><OrnamentIcon type={drag.type} avatar={myAvatar} /></div>
      )}
    </div>
  );
}

function OrnamentIcon({ type, avatar, size = 32 }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const dpr = window.devicePixelRatio || 1;
    c.width = size * dpr; c.height = size * dpr;
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawOrnament(ctx, type, size / 2, size / 2 + 2, size * 0.7, { avatar, seed: type });
  }, [type, avatar, size]);
  return <canvas ref={ref} style={{ width: size, height: size }} />;
}
