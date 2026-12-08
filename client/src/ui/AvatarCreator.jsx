import { useEffect, useRef, useState } from 'react';
import { Modal } from './Modal.jsx';
import { useStore, act, closeModal, store } from '../net.js';
import { CHARACTERS, DEFAULT_AVATAR } from '../../../shared/constants.js';
import { charOf } from '../house/art.js';
import { drawAvatar } from '../house/sprites.js';

export function Preview({ avatar, size = 160, dir = 'down', moving = false, grinch = false }) {
  const ref = useRef(null);
  useEffect(() => {
    const c = ref.current;
    const ctx = c.getContext('2d');
    let raf;
    const draw = now => {
      const dpr = window.devicePixelRatio || 1;
      c.width = size * dpr; c.height = size * dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, size, size);
      drawAvatar(ctx, avatar, size / 2, size * 0.9, { scale: size / 90, t: now / 1000, dir, moving, grinch });
      raf = requestAnimationFrame(draw);
    };
    raf = requestAnimationFrame(draw);
    return () => cancelAnimationFrame(raf);
  }, [avatar, size, dir, moving, grinch]);
  return <canvas ref={ref} style={{ width: size, height: size }} className="avatar-preview" />;
}

const DIRS = ['down', 'down-left', 'left', 'up-left', 'up', 'up-right', 'right', 'down-right'];
const ids = Object.keys(CHARACTERS);

export function AvatarCreator({ first }) {
  const me = useStore(s => s.data.users.find(u => u.id === s.me));
  const grinch = useStore(s => s.data.settings.grinch);
  const [a, setA] = useState(() => ({ char: charOf(me?.avatar ?? DEFAULT_AVATAR) }));
  const [dir, setDir] = useState(0);
  const [walking, setWalking] = useState(true);
  const [busy, setBusy] = useState(false);

  // slowly spin the preview so you see every side
  useEffect(() => {
    const id = setInterval(() => setDir(d => (d + 2) % 8), 2200);
    return () => clearInterval(id);
  }, []);

  const save = async () => {
    setBusy(true);
    try {
      await act('avatar.save', { avatar: a });
      // Apply locally right away so the "first visit" prompt doesn't reopen before the server snapshot lands.
      store.set(s => ({ data: { ...s.data, users: s.data.users.map(u => (u.id === s.me ? { ...u, avatar: a } : u)) } }));
      closeModal();
    } catch { /* toasted */ } finally { setBusy(false); }
  };
  const random = () => setA({ char: ids[Math.floor(Math.random() * ids.length)] });

  return (
    <Modal title={first ? `Welcome, ${me?.name}! Pick who you'll be` : 'Your avatar'} icon="🧑‍🎄" onClose={first ? save : closeModal} wide>
      <div className="avatar-creator">
        <div className="preview-col">
          <Preview avatar={a} size={190} dir={DIRS[dir]} moving={walking} grinch={grinch} />
          <strong className="center">{CHARACTERS[a.char]}</strong>
          <div className="row center">
            <button className="btn tiny" onClick={() => setDir(d => (d + 7) % 8)} aria-label="Turn left">⟲</button>
            <button className={`btn tiny ${walking ? 'on' : ''}`} onClick={() => setWalking(w => !w)}>{walking ? '🚶 Walking' : '🧍 Standing'}</button>
            <button className="btn tiny" onClick={() => setDir(d => (d + 1) % 8)} aria-label="Turn right">⟳</button>
          </div>
          <button className="btn" onClick={random}>🎲 Surprise me</button>
          {grinch && <p className="muted small center">Grinch mode is on — everyone looks a bit… green right now.</p>}
        </div>
        <div className="options-col">
          <fieldset>
            <legend>Character</legend>
            <div className="chips roster">
              {ids.map(id => (
                <button key={id} className={`chip ${a.char === id ? 'on' : ''}`} aria-pressed={a.char === id} onClick={() => setA({ char: id })}>
                  <Preview avatar={{ char: id }} size={64} />
                  <span>{CHARACTERS[id]}</span>
                </button>
              ))}
            </div>
          </fieldset>
        </div>
      </div>
      <footer className="modal-foot">
        <button className="btn primary big" data-primary onClick={save} disabled={busy}>{first ? 'Enter the house 🏠' : 'Save'}</button>
      </footer>
    </Modal>
  );
}
