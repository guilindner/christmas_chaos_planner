// Network + client state. React components read `store` via useStore();
// the canvas reads the mutable `live` object every frame (no React re-renders at 60 FPS).
import { io } from 'socket.io-client';
import { createWsClient } from './ws-client.js';
import { useSyncExternalStore } from 'react';
import { BUBBLE_MS, GRINCH_TRAIL_MS } from '../../shared/constants.js';

const TOKEN_KEY = 'ccp.token';
const PREFS_KEY = 'ccp.prefs';

// ------------------------------------------------------------------ tiny store
function createStore(initial) {
  let state = initial;
  const subs = new Set();
  return {
    get: () => state,
    set(patch) {
      state = { ...state, ...(typeof patch === 'function' ? patch(state) : patch) };
      subs.forEach(f => f());
    },
    subscribe(f) { subs.add(f); return () => subs.delete(f); },
  };
}

const loadPrefs = () => {
  try { return { elf: true, sound: false, reduceMotion: false, ...JSON.parse(localStorage.getItem(PREFS_KEY) || '{}') }; }
  catch { return { elf: true, sound: false, reduceMotion: false }; }
};

export const store = createStore({
  token: localStorage.getItem(TOKEN_KEY),
  connected: false,
  me: null,
  data: null,       // personalized snapshot from the server
  clockSkew: 0,     // serverNow - Date.now()
  sleepHours: 8,
  chat: [],
  modal: null,      // {id, tab?}
  toasts: [],
  prefs: loadPrefs(),
  wake: null,
});

export function useStore(selector = s => s) {
  return useSyncExternalStore(store.subscribe, () => selector(store.get()));
}

export const serverNow = () => Date.now() + store.get().clockSkew;

/** Mutable, per-frame state for the canvas. */
export const live = {
  positions: {},      // userId -> {x,y,dir,moving}
  render: {},         // userId -> {x,y} smoothed render positions
  bubbles: {},        // userId -> {text, until, kind}
  strokes: [],        // persisted strokes (wall canvas)
  liveStrokes: {},    // strokeId -> {color,size,points}
  strokeListeners: new Set(),
  footprints: [],     // {x,y,at,userId}
  trailUser: null,
  trailUntil: 0,
  giftPops: [],       // timestamps of recent gift spawns (for animation)
  walkTarget: null,   // hotspot id to open on arrival
};

const notifyStrokes = () => live.strokeListeners.forEach(f => f());

// ------------------------------------------------------------------ toasts
let toastId = 0;
export function toast(text, kind = 'info', ms = 4000) {
  const t = { id: ++toastId, text, kind };
  store.set(s => ({ toasts: [...s.toasts, t] }));
  setTimeout(() => store.set(s => ({ toasts: s.toasts.filter(x => x.id !== t.id) })), ms);
}

// ------------------------------------------------------------------ auth
async function post(path, body) {
  const res = await fetch(path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${store.get().token ?? ''}` },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(json.error || `Request failed (${res.status})`);
  return json;
}

export async function authenticate(mode, form) {
  const { token } = await post(mode === 'register' ? '/api/register' : '/api/login', form);
  localStorage.setItem(TOKEN_KEY, token);
  store.set({ token });
  connect();
}

export async function logout() {
  try { await post('/api/logout'); } catch { /* ignore */ }
  localStorage.removeItem(TOKEN_KEY);
  socket?.disconnect();
  socket = null;
  store.set({ token: null, me: null, data: null, connected: false, modal: null });
}

export function savePrefs(patch) {
  const prefs = { ...store.get().prefs, ...patch };
  localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  store.set({ prefs });
}

// ------------------------------------------------------------------ socket
let socket = null;

export function connect() {
  if (socket || !store.get().token) return;
  socket = import.meta.env.VITE_TRANSPORT === 'ws'
    ? createWsClient({ token: store.get().token })
    : io({ auth: { token: store.get().token }, transports: ['websocket', 'polling'] });

  socket.on('connect', () => store.set({ connected: true }));
  socket.on('disconnect', () => store.set({ connected: false }));
  socket.on('connect_error', err => {
    if (err.message === 'unauthorized') {
      localStorage.removeItem(TOKEN_KEY);
      socket.disconnect();
      socket = null;
      store.set({ token: null, connected: false });
      toast('Your session expired — please log in again', 'warn');
    }
  });

  socket.on('hello', h => {
    live.positions = h.positions;
    live.strokes = h.strokes;
    live.liveStrokes = {};
    notifyStrokes();
    store.set({ me: h.me, chat: h.chat, clockSkew: h.serverNow - Date.now(), sleepHours: h.sleepHours });
  });

  socket.on('state', data => {
    const prev = store.get().data;
    store.set({ data, clockSkew: data.serverNow - Date.now() });
    if (prev && prev.settings.grinch !== data.settings.grinch) document.body.classList.toggle('grinch', data.settings.grinch);
    if (!prev) document.body.classList.toggle('grinch', data.settings.grinch);
  });

  socket.on('positions', batch => {
    const me = store.get().me;
    for (const [uid, p] of Object.entries(batch)) {
      if (uid === me && live.positions[me]) continue; // local avatar is authoritative client-side
      live.positions[uid] = p;
    }
  });

  socket.on('chat', msg => {
    store.set(s => ({ chat: [...s.chat.slice(-199), msg] }));
    if (msg.kind === 'user' && msg.userId) live.bubbles[msg.userId] = { text: msg.text, until: Date.now() + BUBBLE_MS };
  });

  socket.on('bubble', b => { live.bubbles[b.userId] = { text: b.text, until: Date.now() + 2500, kind: b.kind }; });

  socket.on('stroke:live', s => {
    const ls = live.liveStrokes[s.strokeId] ??= { color: s.color, size: s.size, points: [] };
    ls.points.push(...s.points);
    notifyStrokes();
  });
  socket.on('stroke:done', stroke => {
    delete live.liveStrokes[stroke.id];
    if (!live.strokes.some(s => s.id === stroke.id)) live.strokes.push(stroke);
    notifyStrokes();
  });

  socket.on('grinch', g => {
    live.trailUser = g.by;
    live.trailUntil = Date.now() + GRINCH_TRAIL_MS;
    live.footprints = [];
    const me = store.get().me;
    toast(g.on ? '💚 GRINCH MODE! Someone flipped the breaker — follow the green footprints!' : '🎄 Christmas restored! Grinch mode is off.',
      g.on ? 'grinch' : 'info', 6000);
    if (g.by === me) toast('Your footprints are glowing. Everyone can see where you went. 👣', 'warn', 5000);
  });

  socket.on('gift', () => { live.giftPops.push(Date.now()); });

  socket.on('wake', w => store.set({ wake: w }));
}

/** Send a mutation; resolves with data or rejects with a friendly error (and toasts it). */
/** Aggregate numbers for the dashboard (computed on the server, in the viewer's local time zone). */
export function fetchStats() {
  return new Promise((resolve, reject) => {
    if (!socket) return reject(new Error('Not connected'));
    socket.timeout(8000).emit('stats', { tzOffset: new Date().getTimezoneOffset() }, (err, res) => {
      if (err || !res?.ok) return reject(new Error(err ? 'The North Pole is not answering' : res.error));
      resolve(res.data);
    });
  });
}

export function act(type, payload, { quiet = false } = {}) {
  return new Promise((resolve, reject) => {
    if (!socket) return reject(new Error('Not connected'));
    socket.timeout(8000).emit('action', type, payload, (err, res) => {
      if (err || !res?.ok) {
        const msg = err ? 'The North Pole is not answering — check your connection' : res.error;
        if (!quiet) toast(msg, 'error');
        return reject(new Error(msg));
      }
      resolve(res.data);
    });
  });
}

export function sendChat(text) {
  return new Promise(resolve => socket?.emit('chat', text, res => {
    if (!res?.ok) toast(res?.error ?? 'Message not sent', 'error');
    resolve(res?.ok);
  }));
}

export function sendMove(p) { socket?.volatile.emit('move', p); }
export const strokeLive = s => socket?.emit('stroke:live', s);
export const strokeEnd = s => socket?.emit('stroke:end', s);
export const sendStamp = s => socket?.emit('stamp', s, res => { if (!res?.ok) toast(res?.error ?? 'Stamp failed', 'error'); });

export function openModal(id, tab) { store.set({ modal: { id, tab } }); }
export function closeModal() { store.set({ modal: null }); }

export const userById = (data, id) => data?.users.find(u => u.id === id);

// Dev-only handle for debugging in the browser console.
if (import.meta.env.DEV) window.__ccp = { store, live };
