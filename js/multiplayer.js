// Peer-to-Peer WebRTC Multiplayer via PeerJS (zero backend required)
// Host authoritative for ghost states, motor sync, and shared jimat pickups.

export const ROLES = {
  warga: { label: 'Warga', shirt: 0x3b82f6, accent: 0xfacc15, icon: '🔦' },
  santri: { label: 'Santri', shirt: 0xf8fafc, accent: 0x10b981, icon: '☪' },
  ojek: { label: 'Ojek', shirt: 0x16a34a, accent: 0x0f172a, icon: '🏍' },
};

const PEER_PREFIX = 'ka3d-';
const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function makeRoomCode() {
  let out = '';
  for (let i = 0; i < 4; i++) {
    out += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
  }
  return out;
}

export class MultiplayerClient {
  constructor(callbacks = {}) {
    this.cb = callbacks;
    this.peer = null;
    this.isHost = false;
    this.roomCode = null;
    this.playerId = null;
    this.playerName = 'Pemain';
    this.role = 'warga';
    this.conns = new Map(); // peerId -> DataConnection (host keeps all; client keeps host)
    this.remotePlayers = new Map(); // peerId -> state
    this.connected = false;
    this._sendAccum = 0;
  }

  _ensurePeerJS() {
    if (typeof window.Peer !== 'function') {
      throw new Error('Library multiplayer (PeerJS) belum termuat. Cek koneksi internet.');
    }
  }

  host(name, role) {
    this._ensurePeerJS();
    this.disconnect();
    this.isHost = true;
    this.playerName = (name || 'Host').slice(0, 14);
    this.role = ROLES[role] ? role : 'warga';
    this.roomCode = makeRoomCode();
    const peerId = PEER_PREFIX + this.roomCode;

    return new Promise((resolve, reject) => {
      const peer = new window.Peer(peerId);
      this.peer = peer;

      const timer = setTimeout(() => {
        reject(new Error('Timeout membuat room. Coba lagi.'));
      }, 12000);

      peer.on('open', (id) => {
        clearTimeout(timer);
        this.playerId = id;
        this.connected = true;
        this.cb.onStatus?.({
          connected: true,
          isHost: true,
          code: this.roomCode,
          players: this.getPlayerCount(),
        });
        resolve({
          code: this.roomCode,
          inviteUrl: `${location.origin}${location.pathname}?room=${this.roomCode}`,
        });
      });

      peer.on('connection', (conn) => this._attachHostConn(conn));
      peer.on('error', (err) => {
        clearTimeout(timer);
        if (err.type === 'unavailable-id') {
          this.disconnect();
          this.host(name, role).then(resolve, reject);
          return;
        }
        this.cb.onError?.(err.message || String(err));
        reject(err);
      });
    });
  }

  join(code, name, role) {
    this._ensurePeerJS();
    this.disconnect();
    const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    if (clean.length < 3) return Promise.reject(new Error('Kode room tidak valid.'));
    this.isHost = false;
    this.roomCode = clean;
    this.playerName = (name || 'Pemain').slice(0, 14);
    this.role = ROLES[role] ? role : 'warga';

    return new Promise((resolve, reject) => {
      const peer = new window.Peer();
      this.peer = peer;

      const timer = setTimeout(() => {
        reject(new Error('Room tidak ditemukan atau timeout.'));
      }, 12000);

      peer.on('open', (id) => {
        this.playerId = id;
        const hostId = PEER_PREFIX + clean;
        const conn = peer.connect(hostId, { reliable: false });
        this.conns.set(hostId, conn);

        conn.on('open', () => {
          clearTimeout(timer);
          this.connected = true;
          this.cb.onStatus?.({
            connected: true,
            isHost: false,
            code: this.roomCode,
            players: this.getPlayerCount(),
          });
          conn.send({
            t: 'hello',
            id: this.playerId,
            name: this.playerName,
            role: this.role,
          });
          resolve({ code: this.roomCode });
        });

        conn.on('data', (msg) => this._handleMessage(msg, conn));
        conn.on('close', () => {
          this.cb.onToast?.('Host terputus dari room.');
          this.disconnect();
        });
        conn.on('error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

      peer.on('error', (err) => {
        clearTimeout(timer);
        this.cb.onError?.(err.message || String(err));
        reject(err);
      });
    });
  }

  _attachHostConn(conn) {
    conn.on('open', () => {
      this.conns.set(conn.peer, conn);
      this.cb.onStatus?.({
        connected: true,
        isHost: true,
        code: this.roomCode,
        players: this.getPlayerCount(),
      });
    });
    conn.on('data', (msg) => this._handleMessage(msg, conn));
    conn.on('close', () => {
      this.conns.delete(conn.peer);
      const removed = this.remotePlayers.get(conn.peer);
      this.remotePlayers.delete(conn.peer);
      this.cb.onPlayerLeave?.(conn.peer, removed?.name);
      this.broadcast({ t: 'leave', id: conn.peer });
      this.cb.onStatus?.({
        connected: true,
        isHost: true,
        code: this.roomCode,
        players: this.getPlayerCount(),
      });
    });
  }

  _handleMessage(msg, fromConn) {
    if (!msg || typeof msg !== 'object') return;
    switch (msg.t) {
      case 'hello': {
        const id = msg.id || fromConn.peer;
        this.remotePlayers.set(id, {
          id,
          name: msg.name || 'Pemain',
          role: msg.role || 'warga',
          x: 0, y: 1.65, z: 18, yaw: 0, riding: false, flashOn: true, hp: 100,
        });
        this.cb.onToast?.(`${msg.name || 'Pemain'} (${ROLES[msg.role]?.label || 'Warga'}) bergabung!`);
        this.cb.onStatus?.({
          connected: true,
          isHost: this.isHost,
          code: this.roomCode,
          players: this.getPlayerCount(),
        });
        if (this.isHost) {
          this.broadcast({ t: 'welcome', name: msg.name, role: msg.role, id });
        }
        break;
      }
      case 'state': {
        if (!msg.id || msg.id === this.playerId) return;
        this.remotePlayers.set(msg.id, msg);
        if (this.isHost) {
          for (const [pid, conn] of this.conns) {
            if (pid !== fromConn.peer && conn.open) conn.send(msg);
          }
        }
        break;
      }
      case 'world': {
        if (!this.isHost) {
          this.cb.onWorldSync?.(msg);
        }
        break;
      }
      case 'jimat': {
        this.cb.onJimatPickup?.(msg.idx, msg.by);
        if (this.isHost) this.broadcast(msg);
        break;
      }
      case 'ping': {
        this.cb.onToast?.(`${msg.by}: ${msg.text}`);
        if (this.isHost) {
          for (const [pid, conn] of this.conns) {
            if (pid !== fromConn.peer && conn.open) conn.send(msg);
          }
        }
        break;
      }
      case 'leave': {
        const removed = this.remotePlayers.get(msg.id);
        this.remotePlayers.delete(msg.id);
        this.cb.onPlayerLeave?.(msg.id, removed?.name);
        break;
      }
      default:
        break;
    }
  }

  broadcast(msg) {
    for (const conn of this.conns.values()) {
      if (conn.open) {
        try { conn.send(msg); } catch { /* ignore transient send error */ }
      }
    }
  }

  sendLocalState(state, dt) {
    if (!this.connected) return;
    this._sendAccum += dt;
    if (this._sendAccum < 0.066) return; // ~15Hz
    this._sendAccum = 0;
    this.broadcast({
      t: 'state',
      id: this.playerId,
      name: this.playerName,
      role: this.role,
      ...state,
    });
  }

  sendWorldSync(worldState) {
    if (!this.connected || !this.isHost) return;
    this.broadcast({ t: 'world', ...worldState });
  }

  sendJimatPickup(idx) {
    if (!this.connected) return;
    this.broadcast({ t: 'jimat', idx, by: this.playerName });
  }

  sendPing(text) {
    if (!this.connected) return;
    this.broadcast({ t: 'ping', by: this.playerName, text: String(text || '').slice(0, 60) });
  }

  getPlayerCount() {
    return (this.connected ? 1 : 0) + this.remotePlayers.size;
  }

  disconnect() {
    for (const conn of this.conns.values()) {
      try { conn.close(); } catch { /* noop */ }
    }
    this.conns.clear();
    if (this.peer) {
      try { this.peer.destroy(); } catch { /* noop */ }
      this.peer = null;
    }
    this.remotePlayers.clear();
    this.connected = false;
    this.isHost = false;
    this.roomCode = null;
    this.cb.onStatus?.({ connected: false, isHost: false, code: null, players: 0 });
  }
}
