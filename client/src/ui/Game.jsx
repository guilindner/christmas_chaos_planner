import { useCallback, useEffect, useState } from 'react';
import { Dashboard } from './Dashboard.jsx';
import { useStore, store, live, act, openModal, serverNow, toast, userById } from '../net.js';
import { HOTSPOTS } from '../../../shared/world.js';
import { panicStage } from '../../../shared/constants.js';
import { HouseView, input } from '../house/HouseView.jsx';
import { formatCountdown } from '../house/renderer.js';
import { Toasts } from './Toasts.jsx';
import { Chat } from './Chat.jsx';
import { AvatarCreator } from './AvatarCreator.jsx';
import { Kitchen } from './Kitchen.jsx';
import { TreeModal } from './TreeModal.jsx';
import { WallModal } from './WallModal.jsx';
import { FireplaceModal } from './FireplaceModal.jsx';
import { ArcadeModal } from './ArcadeModal.jsx';
import { Settings } from './Settings.jsx';
import { Elf } from './Elf.jsx';
import { DPad } from './DPad.jsx';
import { audio } from '../audio.js';

const STAGE_LABEL = {
  cozy: '☕ Cozy', festive: '🎶 Festive', hectic: '😬 Hectic', panic: '🚨 PANIC', arrived: '🎉 It\'s here!',
};

export function Game() {
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const modal = useStore(s => s.modal);
  const connected = useStore(s => s.connected);
  const wake = useStore(s => s.wake);
  const prefs = useStore(s => s.prefs);
  const [near, setNear] = useState(null);
  const [jumpOpen, setJumpOpen] = useState(false);
  const [sleeperMenu, setSleeperMenu] = useState(null);
  const [, tick] = useState(0);

  useEffect(() => { const i = setInterval(() => tick(x => x + 1), 1000); return () => clearInterval(i); }, []);

  const meUser = userById(data, me);
  // First visit: force the avatar creator.
  useEffect(() => {
    if (data && meUser && !meUser.avatar && modal?.id !== 'avatar') openModal('avatar', 'first');
  }, [data, meUser, modal]);

  useEffect(() => { if (data) document.body.classList.toggle('grinch', data.settings.grinch); }, [data?.settings.grinch]);
  const grinchOn = data?.settings.grinch;
  useEffect(() => { if (grinchOn !== undefined && prefs.sound) audio.clunk(); }, [grinchOn]); // eslint-disable-line react-hooks/exhaustive-deps

  const onNear = useCallback(id => setNear(id), []);
  const onSleeperClick = useCallback((u, x, y) => setSleeperMenu({ user: u, x, y }), []);

  if (!data || !me) {
    return <div className="loading"><div className="spinner">🎄</div><p>{connected ? 'Decorating…' : 'Knocking on the door…'}</p></div>;
  }

  const msLeft = data.settings.eventAt - serverNow();
  const stage = panicStage(msLeft);
  const online = data.users.filter(u => u.online);
  const nearSpot = HOTSPOTS.find(h => h.id === near);

  const jump = async id => {
    setJumpOpen(false);
    try {
      const pos = await act('teleport', { hotspot: id }, { quiet: id === 'arcade' });
      const p = live.positions[me];
      if (p && pos) { p.x = pos.x; p.y = pos.y; p.dir = 'up'; }
      if (id === 'fusebox') toast('You are standing at the fuse box. Click it… if you dare. ⚡', 'warn');
      else openModal(id);
    } catch {
      if (id === 'arcade') openModal('arcade');
    }
  };

  const sleeperAction = async (type, extra = {}) => {
    const u = sleeperMenu.user;
    setSleeperMenu(null);
    try {
      await act(type, { userId: u.id, ...extra });
      if (type === 'sleeper.doodle') toast(`You drew on ${u.name}. They will find out when they wake up. 🖊️`);
    } catch { /* toasted */ }
  };

  return (
    <div className={`game stage-${stage}`}>
      <HouseView onNear={onNear} onSleeperClick={onSleeperClick} />

      <header className="hud">
        <div className="hud-left">
          <span className={`dot ${connected ? 'ok' : 'bad'}`} title={connected ? 'Connected' : 'Reconnecting…'} />
          <strong className="house-name">{data.settings.houseName}</strong>
          <span className="online" title={online.map(u => u.name).join(', ')}>👥 {online.length} here</span>
        </div>
        <div className={`panic-chip ${stage}`} title={`Countdown to ${new Date(data.settings.eventAt).toLocaleString()}`}>
          <span className="stage">{STAGE_LABEL[stage]}</span>
          <span className="count">{formatCountdown(msLeft)}</span>
        </div>
        <div className="hud-right">
          <div className="jump-wrap">
            <button className="btn" onClick={() => setJumpOpen(o => !o)} aria-expanded={jumpOpen}>🧭 <span className="hide-sm">Go to…</span></button>
            {jumpOpen && (
              <div className="jump-menu" role="menu">
                {HOTSPOTS.map(h => (
                  <button key={h.id} role="menuitem" onClick={() => jump(h.id)}>
                    <span className="ji">{h.icon}</span>
                    <span><strong>{h.name}</strong><small>{h.hint}</small></span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <button className="btn" onClick={() => openModal('arcade')} title="Elf Lemmings mini-game" aria-label="Elf Lemmings mini-game">🕹️</button>
          <button className="btn" onClick={() => openModal('stats')} title="North Pole stats" aria-label="North Pole stats">📊</button>
          <button className="btn" onClick={() => openModal('avatar')} title="Edit your avatar">👤</button>
          <button className="btn" onClick={() => openModal('settings')} title="Settings">⚙️</button>
        </div>
      </header>

      {nearSpot && !modal && (
        <button className="interact-pill" onClick={() => input.goTo?.(nearSpot.id)}>
          <kbd>E</kbd> {nearSpot.id === 'fusebox' ? (data.settings.grinch ? 'Restore Christmas ⚡' : 'Flip the breaker…') : `Open ${nearSpot.name}`}
        </button>
      )}

      <Chat />
      <DPad />
      {prefs.elf && modal?.id !== 'avatar' && modal?.id !== 'arcade' && <Elf />}

      {sleeperMenu && (
        <div className="popover-backdrop" onPointerDown={() => setSleeperMenu(null)}>
          <div className="popover" style={{ left: sleeperMenu.x, top: sleeperMenu.y }} onPointerDown={e => e.stopPropagation()}>
            <div className="popover-title">💤 {sleeperMenu.user.name} is passed out</div>
            <button onClick={() => sleeperAction('sleeper.poke')}>👉 Poke</button>
            <button onClick={() => sleeperAction('sleeper.doodle', { doodle: 'sharpie-mustache' })}>🖊️ Sharpie mustache</button>
            <button onClick={() => sleeperAction('sleeper.doodle', { doodle: 'sharpie-unibrow' })}>🖊️ Sharpie unibrow</button>
          </div>
        </div>
      )}

      {wake && (
        <div className="modal-backdrop">
          <div className="modal small wake">
            <div className="modal-body center">
              <div className="big-emoji">🪞😱</div>
              <h2>Good morning, sunshine.</h2>
              <p>While you were passed out on the floor, someone drew a <strong>{wake.doodles.map(d => d.replace('sharpie-', 'sharpie ')).join(' and a ')}</strong> on your face.</p>
              <p className="muted">It washed off. Mostly.</p>
              <button className="btn primary" onClick={() => store.set({ wake: null })}>Wash face 🧼</button>
            </div>
          </div>
        </div>
      )}

      {modal?.id === 'avatar' && <AvatarCreator first={modal.tab === 'first'} />}
      {modal?.id === 'kitchen' && <Kitchen />}
      {modal?.id === 'tree' && <TreeModal />}
      {modal?.id === 'wall' && <WallModal />}
      {modal?.id === 'fireplace' && <FireplaceModal />}
      {modal?.id === 'arcade' && <ArcadeModal />}
      {modal?.id === 'settings' && <Settings />}
      {modal?.id === 'stats' && <Dashboard />}

      <Toasts />
    </div>
  );
}
