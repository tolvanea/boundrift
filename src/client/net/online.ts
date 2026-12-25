import type { Action, Deck } from '../../shared/types.ts';
import { PING, PONG, type ClientMsg, type EmoteId, type QueueMsg, type ServerMsg } from '../../shared/protocol.ts';
import type { ConnEvent, MatchConnection, NetStatus, Snapshot } from './connection.ts';

const wsUrl = (path: string) => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}${path}`;

/** A socket that pings, notices silence and reconnects with backoff. */
class Line {
  private ws: WebSocket | null = null;
  private tries = 0;
  private timer = 0; private beat = 0; private silence = 0;
  private dead = false;
  private path: string; private onOpen: () => void; private onText: (s: string) => void; private onStatus: (s: NetStatus) => void; private onFinal: (code: number) => void;
  constructor(path: string, onOpen: () => void, onText: (s: string) => void, onStatus: (s: NetStatus) => void, onFinal: (code: number) => void) {
    this.path = path; this.onOpen = onOpen; this.onText = onText; this.onStatus = onStatus; this.onFinal = onFinal;
    addEventListener('online', this.wake); document.addEventListener('visibilitychange', this.wake);
    this.open();
  }
  private wake = () => { if (!this.dead && !document.hidden && !this.ws) { clearTimeout(this.timer); this.open(); } };
  private open() {
    if (this.dead) return;
    this.onStatus(this.tries ? 'reconnecting' : 'connecting');
    const ws = new WebSocket(wsUrl(this.path));
    this.ws = ws;
    this.silence = window.setTimeout(() => this.lost(ws), 12_000);
    ws.onopen = () => {
      if (this.ws !== ws) return;
      clearTimeout(this.silence); this.onStatus('online'); this.onOpen();
      this.beat = window.setInterval(() => { this.raw(PING); clearTimeout(this.silence); this.silence = window.setTimeout(() => this.lost(ws), 10_000); }, 25_000);
    };
    ws.onmessage = e => {
      if (this.ws !== ws) return;
      clearTimeout(this.silence);
      if (typeof e.data === 'string' && e.data !== PONG) { this.tries = 0; this.onText(e.data); }
    };
    // 4000 replaced or finished, 4003 refused, 4004 no such room: the server will not take us back.
    ws.onclose = e => { if (this.ws === ws && (e.code === 4000 || e.code === 4003 || e.code === 4004)) { this.stop(); this.onFinal(e.code); } else this.lost(ws); };
    ws.onerror = () => { /* close follows */ };
  }
  private lost(ws: WebSocket) {
    if (this.ws !== ws) return;
    this.ws = null; clearInterval(this.beat); clearTimeout(this.silence);
    try { ws.close(); } catch { /* already closed */ }
    if (this.dead) return;
    this.onStatus('reconnecting');
    const wait = Math.min(10_000, 500 * 2 ** this.tries++) * (0.8 + Math.random() * 0.4);
    this.timer = window.setTimeout(() => this.open(), wait);
  }
  raw(s: string): boolean { if (this.ws?.readyState !== WebSocket.OPEN) return false; this.ws.send(s); return true; }
  restart() { if (this.ws) { const w = this.ws; this.lost(w); } }
  stop() {
    if (this.dead) return;
    this.dead = true; clearTimeout(this.timer); clearTimeout(this.silence); clearInterval(this.beat);
    removeEventListener('online', this.wake); document.removeEventListener('visibilitychange', this.wake);
    const w = this.ws; this.ws = null;
    try { w?.close(1000); } catch { /* fine */ }
  }
}

export class OnlineConnection implements MatchConnection {
  readonly kind = 'online';
  private line: Line; private listeners = new Set<(e: ConnEvent) => void>();
  private last: Snapshot | null = null; private waiting: ConnEvent | null = null; private status: NetStatus = 'connecting'; private ended: ConnEvent | null = null;
  private seq = 0; private inFlight = false;
  constructor(code: string, token: string, name: string, deck: Deck) {
    this.line = new Line(`/api/rooms/${encodeURIComponent(code)}/ws`, () => { this.inFlight = false; this.send({ type: 'join', token, name, deck }); }, s => this.text(s), s => { this.status = s; this.emit({ type: 'status', status: s }); }, code => {
      if (this.ended) return;
      const m: ConnEvent = code === 4000 ? { type: 'closed', reason: 'expired' } : { type: 'error', code: code === 4004 ? 'notFound' : 'full', message: code === 4004 ? 'This room no longer exists.' : 'This room did not let you in.' };
      this.finish(m); this.emit(m);
    });
  }
  private emit(e: ConnEvent) { for (const f of [...this.listeners]) f(e); }
  private text(s: string) {
    let m: ServerMsg;
    try { m = JSON.parse(s) as ServerMsg; } catch { return; }
    if (m.type === 'snapshot' && m.view.foe.name.toLowerCase() === m.view.me.name.toLowerCase()) m.view.foe.name = 'Opponent'; // two unnamed players
    if (m.type === 'snapshot') { this.seq = m.seq; this.last = { ...m, events: [] }; this.waiting = null; this.inFlight = false; }
    else if (m.type === 'waiting') this.waiting = m;
    else if (m.type === 'presence' && this.last) this.last = { ...this.last, foeOnline: m.foeOnline };
    else if (m.type === 'error') {
      this.inFlight = false;
      if (m.code === 'stale') this.line.restart();
      if (m.code === 'full' || m.code === 'notFound' || m.code === 'badDeck') this.finish(m);
    } else if (m.type === 'closed') this.finish(m);
    this.emit(m);
  }
  private finish(m: ConnEvent) { this.ended = m; this.line.stop(); this.status = 'closed'; }
  private send(m: ClientMsg): boolean { return this.line.raw(JSON.stringify(m)); }
  subscribe(f: (e: ConnEvent) => void) {
    this.listeners.add(f);
    f({ type: 'status', status: this.status });
    if (this.last) f(this.last); else if (this.waiting) f(this.waiting);
    if (this.ended) f(this.ended);
    return () => { this.listeners.delete(f); };
  }
  action(action: Action) {
    if (this.inFlight && action.type !== 'concede') return;
    if (this.send({ type: 'action', seq: this.seq, action })) this.inFlight = true;
    else this.emit({ type: 'error', code: 'illegal', message: 'Not connected. Trying to reconnect…' });
  }
  rematch() { this.send({ type: 'rematch' }); }
  emote(id: EmoteId) { this.send({ type: 'emote', id }); }
  leave() { this.send({ type: 'leave' }); this.dispose(); }
  dispose() { this.listeners.clear(); this.line.stop(); }
}

/** Waits in the stranger queue until matched. */
export function joinQueue(on: { waiting(n: number): void; matched(code: string): void; status(s: NetStatus): void }): () => void {
  const line = new Line('/api/queue/ws', () => {}, s => {
    let m: QueueMsg;
    try { m = JSON.parse(s) as QueueMsg; } catch { return; }
    if (m.type === 'queued') on.waiting(m.waiting);
    else if (m.type === 'matched' && /^[A-HJ-NP-Z2-9]{6}$/.test(m.code)) { line.stop(); on.matched(m.code); }
  }, on.status, () => on.status('closed'));
  return () => line.stop();
}
export async function createRoom(): Promise<string> {
  const r = await fetch('/api/rooms', { method: 'POST' });
  if (!r.ok) throw new Error('The server did not answer.');
  const j = await r.json() as { code?: unknown };
  if (typeof j.code !== 'string') throw new Error('The server gave a strange answer.');
  return j.code;
}
export async function roomInfo(code: string): Promise<{ exists: boolean; open: boolean }> {
  const r = await fetch(`/api/rooms/${encodeURIComponent(code)}`);
  if (r.status === 404 || r.status === 400) return { exists: false, open: false };
  if (!r.ok) throw new Error('The server did not answer.');
  return await r.json() as { exists: boolean; open: boolean };
}
