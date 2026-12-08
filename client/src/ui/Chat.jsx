import { useEffect, useRef, useState } from 'react';
import { useStore, sendChat } from '../net.js';
import { CHAT_MAX_LEN } from '../../../shared/constants.js';

export function Chat() {
  const chat = useStore(s => s.chat);
  const users = useStore(s => s.data?.users ?? []);
  const me = useStore(s => s.me);
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [seen, setSeen] = useState(chat.length);
  const logRef = useRef(null);
  const inputRef = useRef(null);
  const nameOf = id => users.find(u => u.id === id)?.name ?? 'Someone';

  useEffect(() => {
    if (open) setSeen(chat.length);
    const el = logRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [chat.length, open]);

  // "/" or "t" focuses the chat bar, like most games
  useEffect(() => {
    const onKey = e => {
      const el = document.activeElement;
      if (el && (el.tagName === 'INPUT' || el.tagName === 'TEXTAREA')) return;
      if (e.key === '/' || e.key === 't' || e.key === 'T') { e.preventDefault(); inputRef.current?.focus(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const submit = async e => {
    e.preventDefault();
    const t = text.trim();
    if (!t) return;
    setText('');
    await sendChat(t);
  };

  const unread = Math.max(0, chat.length - seen);

  return (
    <>
      <aside className={`chat-log ${open ? 'open' : ''}`} aria-label="Chat log" aria-hidden={!open}>
        <header><strong>💬 House chat</strong><button className="icon-btn" onClick={() => setOpen(false)} aria-label="Hide chat">✕</button></header>
        <div className="chat-scroll" ref={logRef}>
          {chat.length === 0 && <p className="muted small center">It's quiet… too quiet.</p>}
          {chat.map(m => (
            <div key={m.id} className={`msg ${m.kind} ${m.userId === me ? 'mine' : ''}`}>
              {m.kind === 'user' && <span className="who">{nameOf(m.userId)}</span>}
              <span className="text">{m.text}</span>
              <time>{new Date(m.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</time>
            </div>
          ))}
        </div>
      </aside>
      <form className="chat-bar" onSubmit={submit}>
        <button type="button" className="btn log-toggle" onClick={() => setOpen(o => !o)} aria-label="Toggle chat log">
          💬{unread > 0 && !open && <span className="badge">{unread > 9 ? '9+' : unread}</span>}
        </button>
        <input
          ref={inputRef}
          value={text}
          onChange={e => setText(e.target.value)}
          maxLength={CHAT_MAX_LEN}
          placeholder="Say something (press T)…"
          aria-label="Chat message"
          onKeyDown={e => { if (e.key === 'Escape') e.currentTarget.blur(); }}
        />
        <button className="btn primary" disabled={!text.trim()}>Say</button>
      </form>
    </>
  );
}
