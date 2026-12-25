/**
 * End-to-end check of the online server. Start `wrangler dev`, then:
 *   node --experimental-strip-types scripts/online-test.ts [baseUrl]          all scenarios except clocks
 *   node --experimental-strip-types scripts/online-test.ts [baseUrl] --only=strangers   one scenario
 *   node --experimental-strip-types scripts/online-test.ts [baseUrl] --clock  timeouts; server needs `--var TEST_TURN_MS:1000`
 */
import type { Action, Deck, PlayerView } from '../src/shared/types.ts';
import type { ServerMsg } from '../src/shared/protocol.ts';
import { chooseBotAction } from '../src/shared/bot.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';

const args = process.argv.slice(2);
const BASE = (args.find((a) => !a.startsWith('--')) ?? 'http://localhost:8787').replace(/\/$/, '');
const WS = BASE.replace(/^http/, 'ws');
type Msg = { type: string; [key: string]: any };
type Snapshot = Extract<ServerMsg, { type: 'snapshot' }>;

let failed = 0;
function check(name: string, ok: boolean, detail: unknown = ''): void {
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'} ${name}${ok || detail === '' ? '' : ` -- ${typeof detail === 'string' ? detail : JSON.stringify(detail)?.slice(0, 300)}`}`);
}
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
let tokens = 0;
const newToken = () => `test-token-${++tokens}-${crypto.randomUUID()}`;

/** A socket that records every raw frame. */
class Conn {
  readonly raw: string[] = [];
  readonly msgs: Msg[] = [];
  closed: { code: number; reason: string } | null = null;
  readonly opened: Promise<boolean>;
  private readonly ws: WebSocket;
  private readonly wakers = new Set<() => void>();
  onMsg: ((m: Msg) => void) | null = null;

  constructor(path: string, origin: string | null = BASE) {
    // Node's WebSocket accepts headers as an extension of the standard constructor.
    this.ws = new (WebSocket as any)(WS + path, { headers: origin === null ? {} : { origin } });
    this.opened = new Promise((res) => {
      this.ws.addEventListener('open', () => res(true));
      this.ws.addEventListener('error', () => { res(false); this.wake(); });
      this.ws.addEventListener('close', (e) => { this.closed ??= { code: e.code, reason: e.reason }; res(false); this.wake(); });
    });
    this.ws.addEventListener('message', (e) => {
      const text = String(e.data);
      this.raw.push(text);
      if (text === 'pong') { this.msgs.push({ type: 'pong' }); this.wake(); return; }
      const m = JSON.parse(text) as Msg;
      this.msgs.push(m);
      this.wake();
      this.onMsg?.(m);
    });
  }
  private wake(): void { for (const w of [...this.wakers]) w(); }
  sendRaw(data: string | Uint8Array): void { this.ws.send(data as string); }
  send(m: unknown): void { this.sendRaw(JSON.stringify(m)); }
  close(): void { this.ws.close(); }

  async until<T>(what: string, probe: () => T | undefined | null | false, ms = 10_000): Promise<T> {
    const end = Date.now() + ms;
    for (;;) {
      const v = probe();
      if (v) return v;
      if (Date.now() > end) throw new Error(`timed out waiting for ${what}; last: ${this.raw.at(-1)?.slice(0, 200)}`);
      await new Promise<void>((res) => {
        const done = () => { clearTimeout(t); this.wakers.delete(done); res(); };
        const t = setTimeout(done, 200);
        this.wakers.add(done);
      });
    }
  }
  /** First message of this type at or after index `from`. */
  next(type: string, from = 0, ms?: number): Promise<Msg> {
    return this.until(type, () => this.msgs.slice(from).find((m) => m.type === type), ms);
  }
  /** Fully closed, code known. The local runtime holds a socket the server closed until its object has been idle for 10 s. */
  gone(ms = 30_000) { return this.until('close', () => this.closed, ms); }
  /** The server's close frame is here. Arrives at once, unlike `gone`. */
  shut(ms?: number) { return this.until('close frame', () => this.ws.readyState >= WebSocket.CLOSING, ms); }
  /** Closes from this side; the server must answer promptly. */
  async leave(): Promise<boolean> { this.close(); return this.gone(3_000).then(() => true, () => false); }
  get snap(): Snapshot | undefined { return this.msgs.filter((m) => m.type === 'snapshot').at(-1) as Snapshot | undefined; }
  /** Sends something and returns the error it provokes. */
  async provoke(data: string | Uint8Array | object): Promise<Msg> {
    const from = this.msgs.length;
    if (typeof data === 'string' || data instanceof Uint8Array) this.sendRaw(data); else this.send(data);
    return this.next('error', from);
  }
}

class Player extends Conn {
  readonly token: string;
  readonly deck: Deck;
  readonly name: string;
  constructor(code: string, name: string, deck: Deck, token = newToken()) {
    super(`/api/rooms/${code}/ws`);
    this.token = token; this.deck = deck; this.name = name;
  }
  async join(): Promise<this> {
    if (!await this.opened) throw new Error('socket did not open');
    this.send({ type: 'join', token: this.token, name: this.name, deck: this.deck });
    return this;
  }
  act(action: Action, seq = this.snap!.seq): void { this.send({ type: 'action', seq, action }); }

  /** Plays by itself until `stop` says so or the game ends. */
  autoplay(stop: (s: Snapshot) => boolean = () => false): Promise<Snapshot> {
    return new Promise((resolve, reject) => {
      let done = -1;
      const step = (s: Snapshot) => {
        if (s.view.phase === 'over' || stop(s)) { this.onMsg = null; resolve(s); return; }
        if (s.seq === done || !myMove(s.view)) return;
        done = s.seq;
        this.act(chooseBotAction(s.view, Math.random, 'normal'), s.seq);
      };
      this.onMsg = (m) => {
        if (m.type === 'snapshot') step(m as Snapshot);
        else if (m.type === 'error' && m.code !== 'stale') reject(new Error(`bot move refused: ${m.message}`));
      };
      if (this.snap) step(this.snap);
    });
  }
}
const myMove = (v: PlayerView) => (v.phase === 'mulligan' ? !v.me.mulliganed : v.phase === 'day' && v.active === v.seat);

async function createRoom(): Promise<string> {
  const res = await fetch(`${BASE}/api/rooms`, { method: 'POST', headers: { origin: BASE } });
  if (res.status !== 200) throw new Error(`create room: ${res.status} ${await res.text()}`);
  return ((await res.json()) as { code: string }).code;
}
const roomInfo = async (code: string) => (await fetch(`${BASE}/api/rooms/${code}`)).json() as Promise<{ exists: boolean; open: boolean }>;

async function newGame(deckA = STARTER_DECKS[0], deckB = STARTER_DECKS[1]): Promise<[Player, Player, string]> {
  const code = await createRoom();
  const a = await new Player(code, 'Ann', deckA).join();
  await a.next('waiting');
  const b = await new Player(code, 'Bo', deckB).join();
  await Promise.all([a.next('snapshot'), b.next('snapshot')]);
  return [a, b, code];
}

/** Everything `me` was sent, checked against what the foe's own frames say is secret. */
function leaks(me: Player, foe: Player): string[] {
  const out: string[] = [];
  const secret = new Map<number, number[]>();
  for (const m of foe.msgs) if (m.type === 'snapshot') secret.set(m.seq, m.view.me.hand.map((c: { uid: number }) => c.uid));
  const seen = new Set<number>(); // cards that were public before (played, bounced)
  me.msgs.forEach((m, i) => {
    const raw = me.raw[i];
    if (raw.includes(foe.token) || raw.includes(me.token)) out.push('token');
    if (/"(rng|nextUid|token|seed|deck)"/.test(raw)) out.push(`private key in ${m.type}`);
    if (m.type !== 'snapshot') return;
    if ('hand' in m.view.foe) out.push('foe hand');
    if ((raw.match(/"hand":/g) ?? []).length !== 1) out.push('second hand');
    const foeSeat = 1 - m.view.seat;
    for (const e of m.events) if (e.t === 'draw' && e.seat === foeSeat && e.card !== null) out.push('foe draw');
    const uids = [...raw.matchAll(/"uid":(\d+)/g)].map((x) => Number(x[1]));
    for (const uid of secret.get(m.seq) ?? []) if (uids.includes(uid) && !seen.has(uid) && !m.events.some((e: Msg) => 'uid' in e && e.uid === uid)) out.push(`foe card ${uid}`);
    uids.forEach((u) => seen.add(u));
  });
  return [...new Set(out)];
}

// ---- scenarios ------------------------------------------------------------------------------

async function http(): Promise<void> {
  const res = await fetch(`${BASE}/api/nope`);
  check('unknown /api path is a JSON 404', res.status === 404 && !!((await res.json()) as Msg).error, res.status);
  const none = await roomInfo('ZZZZZ9');
  check('nonexistent room does not exist', !none.exists && !none.open, none);
  check('malformed code does not exist', !(await roomInfo('O0')).exists);
  const post = (origin?: string) => fetch(`${BASE}/api/rooms`, { method: 'POST', headers: origin ? { origin } : {} }).then((r) => r.status);
  check('room creation refuses foreign and missing origin', await post('https://evil.example') === 403 && await post() === 403);
  const code = await createRoom();
  check('room code has the documented form', /^[A-HJ-NP-Z2-9]{6}$/.test(code), code);
  const info = await roomInfo(code);
  check('new room exists and is open', info.exists && info.open, info);
  const evil = [new Conn(`/api/rooms/${code}/ws`, 'https://evil.example'), new Conn('/api/queue/ws', 'https://evil.example')];
  check('WebSocket from a foreign origin is refused', (await Promise.all(evil.map((c) => c.opened))).every((o) => !o));
  const lost = new Conn('/api/rooms/ZZZZZ9/ws');
  check('socket to a nonexistent room gets notFound', (await lost.next('error')).code === 'notFound');
  await lost.gone();
}

async function fullGame(): Promise<void> {
  const [a, b, code] = await newGame();
  check('both seats see each other', a.snap!.view.foe.name === 'Bo' && b.snap!.view.foe.name === 'Ann' && a.snap!.foeOnline && b.snap!.foeOnline);
  check('a full room is not open', !(await roomInfo(code)).open);
  const third = await new Player(code, 'Cy', STARTER_DECKS[0]).join();
  check('third player is refused', (await third.next('error')).code === 'full');
  await third.gone();
  const from = a.msgs.length;
  a.sendRaw('ping');
  await a.next('pong', from);
  check('ping is answered with pong', true);
  const starter = a.snap!.view.first;
  const [ea, eb] = await Promise.all([a.autoplay(), b.autoplay()]);
  check('bots finish a whole game with the same result', ea.view.phase === 'over' && ea.view.winner === eb.view.winner && ea.seq === eb.seq, ea.view.endReason ?? '');
  check('no clock runs after the game', ea.deadline === null);
  const found = [...leaks(a, b), ...leaks(b, a)];
  check(`no hidden information in ${a.raw.length + b.raw.length} raw frames`, found.length === 0, found);

  a.send({ type: 'rematch' });
  check('foe is told about the rematch wish', (await b.next('rematch')).seat === a.snap!.view.seat);
  b.send({ type: 'rematch' });
  await Promise.all([a, b].map((p) => p.until('new game', () => p.snap!.view.phase === 'mulligan')));
  check('rematch starts a new game with the other player first', a.snap!.view.first === 1 - starter && a.snap!.seq > ea.seq);
  console.log(`     (${ea.seq} state changes in the game, ${ea.view.turn} turns, largest frame ${Math.max(...a.raw.map((r) => r.length))} bytes)`);
  a.close(); b.close();
}

async function reconnect(): Promise<void> {
  const [a, b, code] = await newGame(STARTER_DECKS[2] ?? STARTER_DECKS[0], STARTER_DECKS[3] ?? STARTER_DECKS[1]);
  const mid = (s: Snapshot) => s.view.phase === 'day' && s.view.turn >= 3;
  await Promise.all([a.autoplay(mid), b.autoplay(mid)]);
  await sleep(100);
  const before = a.snap!;
  a.close();
  await b.until('presence off', () => b.msgs.some((m) => m.type === 'presence' && !m.foeOnline));
  check('foe is told about a lost connection', true);
  const a2 = await new Player(code, 'Ann', a.deck, a.token).join();
  const back = (await a2.next('snapshot')) as Msg as Snapshot;
  check('rejoin restores the same position without events', back.seq === before.seq && back.events.length === 0
    && JSON.stringify(back.view) === JSON.stringify(before.view));
  await b.until('presence on', () => b.msgs.at(-1)?.type === 'presence' && b.msgs.at(-1)!.foeOnline);
  const a3 = await new Player(code, 'Ann', a.deck, a.token).join();
  check('a second socket with the token replaces the first', (await a2.next('closed')).reason === 'replaced');
  await a2.gone();
  await a3.next('snapshot');
  await sleep(200);
  check('replacing does not look like going offline', b.msgs.at(-1)?.type !== 'presence' || b.msgs.at(-1)!.foeOnline);
  await sleep(11_000); // long enough for the local runtime to hibernate the object
  const [ea] = await Promise.all([a3.autoplay(), b.autoplay()]);
  check('the game continues to the end after an idle pause', ea.view.phase === 'over');
  a3.close(); b.close();
}

async function hostile(): Promise<void> {
  const code = await createRoom();
  const x = new Player(code, 'Xi', STARTER_DECKS[0]);
  await x.opened;
  check('acting before joining is rejected', (await x.provoke({ type: 'action', seq: 0, action: { type: 'pass' } })).code === 'badMessage');
  check('bad deck is rejected', (await x.provoke({ type: 'join', token: x.token, name: 'x', deck: { cards: 5 } })).code === 'badDeck');
  x.close();
  const [a, b] = await newGame();
  const replies = await (async () => {
    const out: string[] = [];
    for (const bad of ['{', 'null', '[]', '{"type":"x"}', '{"type":"action","seq":1,"action":{"type":"play"}}', new Uint8Array([1, 2])]) out.push((await a.provoke(bad)).code);
    return out;
  })();
  check('malformed messages are rejected', replies.every((c) => c === 'badMessage'), replies);
  a.act({ type: 'mulligan', cards: [] }); b.act({ type: 'mulligan', cards: [] }); // at once, with the same seq
  await Promise.all([a, b].map((p) => p.until('action phase', () => p.snap!.view.phase === 'day')));
  check('both players can mulligan at the same time', true);
  const [on, off] = myMove(a.snap!.view) ? [a, b] : [b, a];
  const seq = on.snap!.seq;
  check('acting out of turn is rejected', (await off.provoke({ type: 'action', seq, action: { type: 'pass' } })).code === 'illegal');
  check('playing a card one does not hold is rejected', (await on.provoke({ type: 'action', seq, action: { type: 'play', card: 99999, place: 0 } })).code === 'illegal');
  check('a stale action is rejected', (await on.provoke({ type: 'action', seq: seq - 1, action: { type: 'pass' } })).code === 'stale');
  check('rematch during a game is rejected', (await on.provoke({ type: 'rematch' })).code === 'illegal');
  check('rejected messages change nothing', on.snap!.seq === seq && off.snap!.seq === seq);
  for (let i = 0; i < 5; i++) on.send({ type: 'emote', id: 'hello' });
  await off.next('emote');
  await sleep(300);
  check('emotes are rate-limited', off.msgs.filter((m) => m.type === 'emote').length === 1);
  check('an oversized message is rejected', (await on.provoke(JSON.stringify({ type: 'emote', id: 'x'.repeat(9000) }))).code === 'badMessage');
  check('and closes the socket', (await on.gone()).code === 1009);
  for (let i = 0; i < 60; i++) off.sendRaw('{');
  check('a flood closes the socket', (await off.gone()).code === 1008);
}

async function leaving(): Promise<void> {
  const [a, b, code] = await newGame();
  a.send({ type: 'leave' });
  const end = await b.until('game over', () => b.snap!.view.phase === 'over' && b.snap);
  check('leaving a running game forfeits it', end.view.winner === end.view.seat && !end.foeOnline, end.view.winner);
  await a.gone();
  b.send({ type: 'rematch' });
  check('no rematch with somebody who left', (await b.next('closed')).reason === 'foeLeft');
  await b.gone();
  check('the empty room is deleted', !(await roomInfo(code)).exists);
}

async function strangers(): Promise<void> {
  const q = async () => { const c = new Conn('/api/queue/ws'); await c.next('queued'); return c; };
  const a = await q();
  await sleep(300);
  check('one waiting player is not matched with themselves', !a.msgs.some((m) => m.type === 'matched') && a.msgs[0].waiting === 1, a.msgs);
  const b = await q();
  const [ma, mb] = await Promise.all([a.next('matched'), b.next('matched')]);
  check('two strangers get the same room', ma.code === mb.code, [ma, mb]);
  await Promise.all([a.shut(), b.shut()]);
  const dead = await q();
  check('the queue answers a player who leaves', await dead.leave());
  const late = await q();
  await sleep(300);
  check('a socket that left is not matched', !late.msgs.some((m) => m.type === 'matched'));
  late.close();
  const [pa, pb] = await Promise.all([new Player(ma.code, 'Ann', STARTER_DECKS[0]).join(), new Player(mb.code, 'Bo', STARTER_DECKS[1]).join()]);
  const [ea, eb] = await Promise.all([pa, pb].map(async (p) => { await p.next('snapshot'); return p.autoplay(); }));
  check('matched strangers play a whole game', ea.view.phase === 'over' && ea.view.winner === eb.view.winner);
  check('a room answers a player who closes', (await Promise.all([pa.leave(), pb.leave()])).every(Boolean));
}

async function clock(): Promise<void> {
  const [a, b] = await newGame();
  await Promise.all([a, b].map((p) => p.until('auto mulligan', () => p.snap!.view.phase === 'day', 15_000)));
  check('an expired mulligan keeps all cards', a.snap!.view.me.mulliganed && b.snap!.view.me.mulliganed);
  const end = await a.until('timeout', () => a.snap!.view.phase === 'over' && a.snap, 30_000);
  check('repeated timeouts forfeit the game', end.view.endReason === 'timeout', end.view.endReason ?? '');
  const passes = a.msgs.flatMap((m) => (m.type === 'snapshot' ? m.events : [])).filter((e: Msg) => e.t === 'pass');
  check('turn timeouts pass automatically', passes.length >= 1 && passes.every((e) => (e as Msg).auto === true), passes);
  a.close(); b.close();
}
async function noShow(): Promise<void> {
  const [a, b] = [new Conn('/api/queue/ws'), new Conn('/api/queue/ws')];
  const { code } = await a.next('matched');
  await b.next('matched');
  const p = await new Player(code, 'Ann', STARTER_DECKS[0]).join();
  await p.next('waiting');
  check('a stranger who never comes is reported', (await p.next('closed', 0, 45_000)).reason === 'noShow');
  await p.gone();
  check('the no-show room is deleted', !(await roomInfo(code)).exists);
}

const scenarios = args.includes('--clock') ? { clock, noShow } : { http, fullGame, reconnect, hostile, leaving, strangers };
const started = Date.now();
const only = args.find((a) => a.startsWith('--only='))?.slice(7);
const chosen = Object.entries(scenarios).filter(([name]) => !only || name === only);
if (!chosen.length) throw new Error(`no scenario called ${only}`);
await Promise.all(chosen.map(([name, run]) => run().catch((e: unknown) => check(`scenario ${name}`, false, e instanceof Error ? e.message : String(e)))));
console.log(failed ? `${failed} check(s) FAILED` : `all checks passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exit(failed ? 1 : 0);
