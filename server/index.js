import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import { fileURLToPath } from 'node:url';
import { dirname, join } from 'node:path';
import { existsSync } from 'node:fs';
import { openDb } from './db.js';
import { House, ActionError } from './house.js';
import { register, login, logout, userForToken, AuthError } from './auth.js';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const PORT = Number(process.env.PORT ?? 3001);
const HOST = process.env.HOST ?? '0.0.0.0';
const DB_FILE = process.env.DB_FILE ?? join(root, 'data', 'house.db');
const INVITE_CODE = process.env.INVITE_CODE ?? 'JINGLE';
const SLEEP_HOURS = Number(process.env.SLEEP_HOURS ?? 8);

const db = openDb(DB_FILE);
const app = express();
const server = createServer(app);
const io = new Server(server, { maxHttpBufferSize: 256 * 1024 });
const house = new House(db, io, { sleepHours: SLEEP_HOURS });

app.disable('x-powered-by');
app.use(express.json({ limit: '32kb' }));

const wrap = fn => (req, res) => {
  try {
    res.json(fn(req));
  } catch (e) {
    if (e instanceof AuthError) return res.status(e.status).json({ error: e.message });
    console.error(e);
    res.status(500).json({ error: 'Something went wrong' });
  }
};

app.post('/api/register', wrap(req => register(db, { ...req.body, ip: req.ip, inviteCode: req.body?.inviteCode, expectedInvite: INVITE_CODE })));
app.post('/api/login', wrap(req => login(db, { ...req.body, ip: req.ip })));
app.post('/api/logout', wrap(req => logout(db, req.get('authorization')?.replace(/^Bearer /, ''))));
app.get('/api/health', (req, res) => res.json({ ok: true }));

const dist = join(root, 'dist');
if (existsSync(dist)) {
  app.use(express.static(dist, { maxAge: '1h', index: false }));
  app.get(/^\/(?!api|socket\.io).*/, (req, res) => res.sendFile(join(dist, 'index.html')));
}

io.use((socket, next) => {
  const user = userForToken(db, socket.handshake.auth?.token);
  if (!user) return next(new Error('unauthorized'));
  socket.data.userId = user.id;
  next();
});

io.on('connection', socket => {
  const userId = socket.data.userId;
  const current = () => db.prepare('SELECT * FROM users WHERE id = ?').get(userId);
  house.connect(socket, current());

  const guard = (fn) => (...args) => {
    const ack = typeof args.at(-1) === 'function' ? args.pop() : null;
    try {
      const user = current();
      if (!user) { socket.disconnect(true); return; }
      const data = fn(user, ...args);
      ack?.({ ok: true, data });
    } catch (e) {
      if (!(e instanceof ActionError)) console.error(e);
      ack?.({ ok: false, error: e instanceof ActionError ? e.message : 'Something went wrong' });
    }
  };

  socket.on('move', p => house.move(userId, p));
  socket.on('chat', guard((u, text) => house.chat(u, text)));
  socket.on('action', guard((u, type, payload) => house.action(u, type, payload)));
  socket.on('stroke:live', guard((u, s) => house.strokeLive(u, s)));
  socket.on('stroke:end', guard((u, s) => house.strokeEnd(u, s)));
  socket.on('stamp', guard((u, s) => house.stamp(u, s)));
  socket.on('stats', guard((u, opts) => house.stats(u, opts)));
  socket.on('disconnect', () => house.disconnect(socket, userId));
});

server.listen(PORT, HOST, () => {
  console.log(`🎄 Chaos House server on http://${HOST === '0.0.0.0' ? 'localhost' : HOST}:${PORT}  (invite code: ${INVITE_CODE}, db: ${DB_FILE})`);
});

const shutdown = () => {
  house.close();
  io.close();
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 2000).unref();
};
process.on('SIGINT', shutdown);
process.on('SIGTERM', shutdown);
