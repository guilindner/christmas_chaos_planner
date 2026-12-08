// Framework-agnostic Durable Object HTTP + WebSocket handler for Chaos House.
// Kept free of `cloudflare:workers` imports so it can be unit-tested directly under Node.js.

import { House, ActionError } from '../server/house.js';
import { register, login, logout, userForToken, AuthError } from '../server/auth.js';
import { IoShim, SocketShim } from './ws-transport.js';

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'content-type': 'application/json; charset=utf-8' },
  });
}

async function readJsonBody(request, maxBytes = 32 * 1024) {
  const text = await request.text();
  if (text.length > maxBytes) {
    throw new AuthError('Payload too large', 413);
  }
  if (!text) return {};
  try {
    return JSON.parse(text);
  } catch {
    throw new AuthError('Invalid JSON', 400);
  }
}

function clientIp(request) {
  return (
    request.headers.get('cf-connecting-ip') ||
    request.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ||
    '0.0.0.0'
  );
}

export function createHouseHandler({ db, env = {}, createWebSocketPair }) {
  const inviteCode = env.INVITE_CODE ?? 'JINGLE';
  const sleepHours = Number(env.SLEEP_HOURS ?? 8);
  const io = new IoShim();
  const house = new House(db, io, { sleepHours });

  const currentUser = userId => db.prepare('SELECT * FROM users WHERE id = ?').get(userId);

  function handleWsMessage(socket, raw) {
    let msg;
    try {
      msg = JSON.parse(typeof raw === 'string' ? raw : new TextDecoder().decode(raw));
    } catch {
      return;
    }
    if (!msg || msg.t !== 'ev' || typeof msg.e !== 'string') return;
    const args = Array.isArray(msg.a) ? msg.a : [];
    const userId = socket.data.userId;

    if (msg.e === 'move') {
      house.move(userId, args[0]);
      return;
    }

    const runGuarded = fn => {
      try {
        const user = currentUser(userId);
        if (!user) {
          socket.disconnect();
          return;
        }
        const data = fn(user, ...args);
        socket.ack(msg.id, { ok: true, data });
      } catch (e) {
        if (!(e instanceof ActionError)) console.error(e);
        socket.ack(msg.id, {
          ok: false,
          error: e instanceof ActionError ? e.message : 'Something went wrong',
        });
      }
    };

    switch (msg.e) {
      case 'chat':
        runGuarded((u, text) => house.chat(u, text));
        break;
      case 'action':
        runGuarded((u, type, payload) => house.action(u, type, payload));
        break;
      case 'stroke:live':
        runGuarded((u, s) => house.strokeLive(u, s));
        break;
      case 'stroke:end':
        runGuarded((u, s) => house.strokeEnd(u, s));
        break;
      case 'stamp':
        runGuarded((u, s) => house.stamp(u, s));
        break;
      case 'stats':
        runGuarded((u, opts) => house.stats(u, opts));
        break;
      default:
        break;
    }
  }

  function attachServerSocket(serverWs, user) {
    let closed = false;
    const cleanup = sock => {
      if (closed) return;
      closed = true;
      io.remove(sock);
      house.disconnect(sock, user.id);
    };
    const socket = new SocketShim(serverWs, user.id, cleanup);
    io.add(socket);

    serverWs.addEventListener('message', ev => handleWsMessage(socket, ev.data));
    serverWs.addEventListener('close', () => cleanup(socket));
    serverWs.addEventListener('error', () => cleanup(socket));

    house.connect(socket, user);
    return socket;
  }

  async function fetch(request) {
    const url = new URL(request.url);
    const { pathname } = url;

    if (request.method === 'GET' && pathname === '/api/health') {
      return json({ ok: true, runtime: 'cloudflare-workers' });
    }

    if (request.method === 'POST' && pathname === '/api/register') {
      try {
        const body = await readJsonBody(request);
        const result = register(db, {
          ...body,
          ip: clientIp(request),
          inviteCode: body?.inviteCode,
          expectedInvite: inviteCode,
        });
        return json(result);
      } catch (e) {
        if (e instanceof AuthError) return json({ error: e.message }, e.status);
        console.error(e);
        return json({ error: 'Something went wrong' }, 500);
      }
    }

    if (request.method === 'POST' && pathname === '/api/login') {
      try {
        const body = await readJsonBody(request);
        const result = login(db, { ...body, ip: clientIp(request) });
        return json(result);
      } catch (e) {
        if (e instanceof AuthError) return json({ error: e.message }, e.status);
        console.error(e);
        return json({ error: 'Something went wrong' }, 500);
      }
    }

    if (request.method === 'POST' && pathname === '/api/logout') {
      try {
        const token = request.headers.get('authorization')?.replace(/^Bearer /, '');
        return json(logout(db, token));
      } catch (e) {
        if (e instanceof AuthError) return json({ error: e.message }, e.status);
        console.error(e);
        return json({ error: 'Something went wrong' }, 500);
      }
    }

    if (pathname === '/ws') {
      if (request.headers.get('upgrade')?.toLowerCase() !== 'websocket') {
        return json({ error: 'Expected WebSocket upgrade' }, 426);
      }
      const token = url.searchParams.get('token');
      const user = userForToken(db, token);
      if (!user) {
        return json({ error: 'unauthorized' }, 401);
      }

      const [clientWs, serverWs] = createWebSocketPair();
      serverWs.accept();
      attachServerSocket(serverWs, user);

      return new Response(null, { status: 101, webSocket: clientWs });
    }

    return json({ error: 'Not found' }, 404);
  }

  return {
    fetch,
    house,
    io,
    attachServerSocket,
    handleWsMessage,
    close: () => house.close(),
  };
}
