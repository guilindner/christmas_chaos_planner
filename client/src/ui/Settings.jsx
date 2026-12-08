import { useState } from 'react';
import { Modal } from './Modal.jsx';
import { useStore, savePrefs, logout, act } from '../net.js';

const toLocalInput = ms => {
  const d = new Date(ms);
  const pad = n => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
};

export function Settings() {
  const prefs = useStore(s => s.prefs);
  const data = useStore(s => s.data);
  const me = useStore(s => s.me);
  const isAdmin = data.users.find(u => u.id === me)?.isAdmin;
  const [eventAt, setEventAt] = useState(toLocalInput(data.settings.eventAt));
  const [houseName, setHouseName] = useState(data.settings.houseName);

  const Toggle = ({ k, label, hint }) => (
    <label className="toggle-row">
      <input type="checkbox" checked={!!prefs[k]} onChange={e => savePrefs({ [k]: e.target.checked })} />
      <span><strong>{label}</strong>{hint && <small>{hint}</small>}</span>
    </label>
  );

  return (
    <Modal title="Settings" icon="⚙️">
      <section>
        <h3>Your preferences</h3>
        <Toggle k="elf" label="Mischievous elf" hint="An elf occasionally steals your cursor. Turn off if it gets in the way (or for accessibility)." />
        <Toggle k="sound" label="Sound" hint="Fireplace crackle and frantic sleigh bells as the big day approaches." />
        <Toggle k="reduceMotion" label="Reduce motion" hint="Calms snow, blinking lights and the red panic pulse." />
      </section>

      {isAdmin && (
        <section>
          <h3>Host controls</h3>
          <form className="row wrap" onSubmit={e => { e.preventDefault(); act('admin.settings', { houseName, eventAt: new Date(eventAt).getTime() }); }}>
            <label className="grow">House name<input value={houseName} onChange={e => setHouseName(e.target.value)} maxLength={60} /></label>
            <label className="grow">Event date & time (Panic Meter target)
              <input type="datetime-local" value={eventAt} onChange={e => setEventAt(e.target.value)} required />
            </label>
            <button className="btn primary">Save</button>
          </form>
          <h4>Co-hosts</h4>
          <ul className="plain">
            {data.users.map(u => (
              <li key={u.id} className="row between">
                <span>{u.name}{u.id === me && ' (you)'}</span>
                <label className="toggle-inline">
                  <input type="checkbox" checked={u.isAdmin} disabled={u.id === me}
                    onChange={e => act('admin.setAdmin', { userId: u.id, value: e.target.checked })} /> host
                </label>
              </li>
            ))}
          </ul>
          <p className="muted small">Budget, exclusions and the Secret Santa draw live at the Christmas tree.</p>
        </section>
      )}

      <section>
        <button className="btn danger" onClick={logout}>Leave the house (log out)</button>
      </section>
    </Modal>
  );
}
