// A stand-in for PeerJS, for tests/mp.js. Each page gets this as an init script: `new Peer()` and its connections
// behave like PeerJS's (ids, unavailable-id, peer-unavailable, open/data/close events, JSON data), but every message
// goes through the test runner (window.__peerSrv out, window.__peerIn back), which plays the matchmaking server and
// the network between the pages. So the game's own code in 65-peer.js runs unchanged.
(() => {
  class Ev {
    constructor() { this._h = {}; }
    on(t, f) { (this._h[t] = this._h[t] || []).push(f); return this; }
    off(t, f) { const a = this._h[t]; if (a) { const i = a.indexOf(f); if (i >= 0) a.splice(i, 1); } return this; }
    emit(t, ...a) { for (const f of (this._h[t] || []).slice()) { try { f(...a); } catch (e) { console.error('mockpeer ' + t + ' handler: ' + (e && e.message)); } } }
  }
  const peers = new Map(), conns = new Map();
  let n = 0;
  const srv = m => { try { window.__peerSrv(JSON.stringify(m)); } catch (e) { } };
  class MockConn extends Ev {
    constructor(local, remote, cid) { super(); this.local = local; this.peer = remote; this.cid = cid; this.open = false; this.serialization = 'json'; this.reliable = true; conns.set(cid, this); }
    send(d) { if (!this.open) return; srv({ op: 'send', cid: this.cid, data: JSON.parse(JSON.stringify(d)) }); }
    close() { if (!conns.has(this.cid)) return; conns.delete(this.cid); this.open = false; srv({ op: 'close', cid: this.cid }); setTimeout(() => this.emit('close'), 0); }
  }
  class MockPeer extends Ev {
    constructor(id, opts) {
      super(); if (typeof id !== 'string') id = null;
      this.id = null; this.open = false; this.destroyed = false; this.disconnected = false; this.lid = 'L' + (++n) + '-' + Math.random().toString(36).slice(2, 7);
      peers.set(this.lid, this); srv({ op: 'reg', lid: this.lid, id });
    }
    connect(id, o) { const cid = this.lid + ':' + (++n); const c = new MockConn(this, id, cid); srv({ op: 'connect', cid, from: this.id, to: id }); return c; }
    destroy() { if (this.destroyed) return; this.destroyed = true; this.open = false; for (const c of [...conns.values()]) if (c.local === this) c.close(); peers.delete(this.lid); srv({ op: 'unreg', lid: this.lid }); }
    disconnect() { }
    reconnect() { }
  }
  window.__peerIn = s => {
    const m = JSON.parse(s);
    if (m.op === 'open') { const p = peers.get(m.lid); if (p && !p.destroyed) { p.id = m.id; p.open = true; p.emit('open', m.id); } }
    else if (m.op === 'error') { const p = peers.get(m.lid); if (p && !p.destroyed) p.emit('error', { type: m.type }); }
    else if (m.op === 'incoming') {
      const p = peers.get(m.lid); if (!p || p.destroyed) { srv({ op: 'close', cid: m.cid }); return; }
      const c = new MockConn(p, m.from, m.cid); c.open = true; p.emit('connection', c);
      setTimeout(() => { if (conns.get(m.cid) === c) c.emit('open'); }, 0);
    }
    else if (m.op === 'connected') { const c = conns.get(m.cid); if (c) { c.open = true; c.emit('open'); } }
    else if (m.op === 'data') { const c = conns.get(m.cid); if (c && c.open) c.emit('data', m.data); }
    else if (m.op === 'closed') { const c = conns.get(m.cid); if (c) { conns.delete(m.cid); c.open = false; c.emit('close'); } }
    else if (m.op === 'connerr') { const c = conns.get(m.cid); if (c) { conns.delete(m.cid); const p = c.local; if (p && !p.destroyed) p.emit('error', { type: 'peer-unavailable' }); } }
  };
  window.Peer = MockPeer;
})();
