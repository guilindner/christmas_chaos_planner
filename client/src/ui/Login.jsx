import { useState } from 'react';
import { authenticate } from '../net.js';

export function Login() {
  const [mode, setMode] = useState('login');
  const [form, setForm] = useState({ name: '', pin: '', inviteCode: new URLSearchParams(location.search).get('invite') ?? '' });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const set = k => e => setForm(f => ({ ...f, [k]: e.target.value }));

  const submit = async e => {
    e.preventDefault();
    setBusy(true); setError('');
    try { await authenticate(mode, form); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  };

  return (
    <div className="login-screen">
      <div className="snowfall" aria-hidden="true" />
      <form className="login-card" onSubmit={submit}>
        <div className="login-logo">🎄</div>
        <h1>Chaotic Christmas Organizer</h1>
        <p className="muted">A cozy house. A real planner. Absolutely no peace.</p>
        <div className="seg">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => setMode('login')}>I've been here</button>
          <button type="button" className={mode === 'register' ? 'on' : ''} onClick={() => setMode('register')}>First visit</button>
        </div>
        {mode === 'register' && (
          <label>Invite code
            <input value={form.inviteCode} onChange={set('inviteCode')} autoComplete="off" placeholder="From the host" required />
          </label>
        )}
        <label>Your name
          <input value={form.name} onChange={set('name')} autoComplete="username" maxLength={24} required autoFocus />
        </label>
        <label>PIN (4–8 digits)
          <input value={form.pin} onChange={set('pin')} type="password" inputMode="numeric" pattern="\d{4,8}" autoComplete={mode === 'register' ? 'new-password' : 'current-password'} required />
        </label>
        {error && <div className="form-error" role="alert">{error}</div>}
        <button className="btn primary big" disabled={busy}>{busy ? 'Opening the door…' : mode === 'register' ? 'Move in 🏠' : 'Come in 🚪'}</button>
        {mode === 'register' && <p className="muted small">Pick a PIN you'll remember — it's how you get back in on another device.</p>}
      </form>
    </div>
  );
}
