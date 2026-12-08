// Lightweight native WebSocket client implementing the Socket.IO client subset
// used by client/src/net.js (on, emit, volatile.emit, timeout(ms).emit, disconnect).

export function createWsClient({
  token,
  url,
  WebSocketImpl = globalThis.WebSocket,
  reconnectDelayMs = 1500,
} = {}) {
  const listeners = new Map();
  const pendingAcks = new Map();
  let nextAckId = 1;
  let ws = null;
  let closedByUser = false;
  let reconnectTimer = null;

  function fire(event, ...args) {
    const set = listeners.get(event);
    if (!set) return;
    for (const fn of [...set]) fn(...args);
  }

  function wsUrl() {
    if (url) return url;
    const proto = globalThis.location?.protocol === 'https:' ? 'wss:' : 'ws:';
    const host = globalThis.location?.host ?? 'localhost';
    return `${proto}//${host}/ws?token=${encodeURIComponent(token ?? '')}`;
  }

  function rejectAllPending(reason) {
    for (const [id, entry] of pendingAcks) {
      clearTimeout(entry.timer);
      entry.cb?.(new Error(reason));
      pendingAcks.delete(id);
    }
  }

  function open() {
    if (closedByUser) return;
    ws = new WebSocketImpl(wsUrl());

    ws.addEventListener('open', () => {
      fire('connect');
    });

    ws.addEventListener('message', ev => {
      let msg;
      try {
        msg = JSON.parse(typeof ev.data === 'string' ? ev.data : '');
      } catch {
        return;
      }
      if (!msg || typeof msg !== 'object') return;
      if (msg.t === 'ev' && typeof msg.e === 'string') {
        fire(msg.e, msg.d);
      } else if (msg.t === 'ack' && pendingAcks.has(msg.id)) {
        const entry = pendingAcks.get(msg.id);
        pendingAcks.delete(msg.id);
        clearTimeout(entry.timer);
        if (entry.withTimeout) entry.cb?.(null, msg.d);
        else entry.cb?.(msg.d);
      } else if (msg.t === 'err') {
        fire('connect_error', new Error(msg.m || 'error'));
      }
    });

    ws.addEventListener('close', ev => {
      rejectAllPending('disconnected');
      fire('disconnect');
      if (ev?.code === 4401) {
        fire('connect_error', new Error('unauthorized'));
        return;
      }
      if (!closedByUser) {
        reconnectTimer = setTimeout(open, reconnectDelayMs);
      }
    });

    ws.addEventListener('error', () => {
      // Browser fires close right after error; reconnect is handled there.
    });
  }

  function sendEvent(event, args, { timeoutMs = null, volatile = false } = {}) {
    let cb = null;
    const payloadArgs = [...args];
    if (typeof payloadArgs.at(-1) === 'function') {
      cb = payloadArgs.pop();
    }

    const OPEN = WebSocketImpl.OPEN ?? 1;
    if (!ws || ws.readyState !== OPEN) {
      if (volatile) return;
      if (cb) {
        if (timeoutMs != null) cb(new Error('Not connected'));
        else cb({ ok: false, error: 'Not connected' });
      }
      return;
    }

    const frame = { t: 'ev', e: event, a: payloadArgs };
    if (cb) {
      const id = nextAckId++;
      frame.id = id;
      const timer = timeoutMs != null
        ? setTimeout(() => {
            if (!pendingAcks.has(id)) return;
            pendingAcks.delete(id);
            cb(new Error('timeout'));
          }, timeoutMs)
        : null;
      pendingAcks.set(id, { cb, timer, withTimeout: timeoutMs != null });
    }

    try {
      ws.send(JSON.stringify(frame));
    } catch {
      if (frame.id != null && pendingAcks.has(frame.id)) {
        const entry = pendingAcks.get(frame.id);
        pendingAcks.delete(frame.id);
        clearTimeout(entry.timer);
        if (entry.withTimeout) entry.cb(new Error('send failed'));
        else entry.cb({ ok: false, error: 'send failed' });
      }
    }
  }

  open();

  return {
    on(event, fn) {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(fn);
      return this;
    },
    off(event, fn) {
      listeners.get(event)?.delete(fn);
      return this;
    },
    emit(event, ...args) {
      sendEvent(event, args);
      return this;
    },
    volatile: {
      emit(event, ...args) {
        sendEvent(event, args, { volatile: true });
      },
    },
    timeout(ms) {
      return {
        emit(event, ...args) {
          sendEvent(event, args, { timeoutMs: ms });
        },
      };
    },
    disconnect() {
      closedByUser = true;
      clearTimeout(reconnectTimer);
      rejectAllPending('disconnected');
      try {
        ws?.close(1000, 'client disconnect');
      } catch {
        // ignore
      }
    },
  };
}
