// Lightweight JSON-over-WebSocket shims that implement the exact Socket.IO
// server surface used by server/house.js (`socket.emit`, `socket.volatile.emit`,
// `io.emit`, `io.volatile.emit`, `socket.disconnect`).

export class SocketShim {
  constructor(ws, userId, onClose) {
    this.ws = ws;
    this.data = { userId };
    this._onClose = onClose;
    this.volatile = {
      emit: (event, payload) => this.emit(event, payload),
    };
  }

  sendRaw(obj) {
    try {
      this.ws.send(JSON.stringify(obj));
    } catch {
      // Socket already closing/closed; disconnect handler will clean up.
    }
  }

  emit(event, payload) {
    this.sendRaw({ t: 'ev', e: event, d: payload });
  }

  ack(id, response) {
    if (id == null) return;
    this.sendRaw({ t: 'ack', id, d: response });
  }

  disconnect() {
    try {
      this.ws.close(1000, 'disconnect');
    } catch {
      // ignore
    }
    this._onClose?.(this);
  }
}

export class IoShim {
  constructor() {
    this.clients = new Set();
    this.volatile = {
      emit: (event, payload) => this.emit(event, payload),
    };
  }

  add(socket) {
    this.clients.add(socket);
  }

  remove(socket) {
    this.clients.delete(socket);
  }

  emit(event, payload) {
    const raw = JSON.stringify({ t: 'ev', e: event, d: payload });
    for (const client of this.clients) {
      try {
        client.ws.send(raw);
      } catch {
        // ignore closed sockets
      }
    }
  }
}
