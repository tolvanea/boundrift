import { DurableObject } from 'cloudflare:workers';
import type { Action, Deck, GameEvent, GameState, Seat } from '../shared/types.ts';
import type { ServerMsg } from '../shared/protocol.ts';
import { LIMITS, PING, PONG } from '../shared/protocol.ts';
import { applyAction, createGame, eventsFor, forfeit, GameError, viewFor, defaultAction } from '../shared/engine.ts';
import { validateDeck } from '../shared/decks.ts';
import { CLOSE, answerClose, upgradeResponse } from './env.ts';
import type { Env } from './env.ts';
import { Bucket, hideWickOrder, parseMessage, randomU32, secretShuffle } from './validate.ts';
import type { ParsedMsg } from './validate.ts';

type RoomKind = 'friend' | 'stranger';
interface SeatRec { token: string; name: string; deck: Deck; left: boolean }

/** The whole room is ONE stored value, so each change costs one row write. */
interface Room {
  code: string;
  kind: RoomKind;
  seats: [SeatRec | null, SeatRec | null];
  state: GameState | null;
  seq: number;                    // number of the last snapshot
  gameSeq: number;                // number of this game's first snapshot
  starter: Seat;
  deadline: number | null;        // turn clock while a game runs
  expires: number;                // cleanup time otherwise (waiting, finished)
  timeouts: [number, number];     // consecutive, per seat
  rematch: [boolean, boolean];
}

/** Survives hibernation with the socket. seat null = has not joined (or was replaced). */
interface Attachment { seat: Seat | null; n: number }

const SEATS: readonly Seat[] = [0, 1];
const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
const MAX_SOCKETS = 10;           // two players, their reconnects, a few lost visitors
const EMOTE_GAP_MS = 1500;

export class MatchRoom extends DurableObject<Env> {
  private room: Room | null;
  private readonly flood = new WeakMap<WebSocket, Bucket>();
  private readonly lastEmote: [number, number] = [0, 0];

  constructor(ctx: DurableObjectState, env: Env) {
    super(ctx, env);
    ctx.setWebSocketAutoResponse(new WebSocketRequestResponsePair(PING, PONG));
    this.room = ctx.storage.kv.get<Room>('room') ?? null;
    if (this.room?.state && !this.room.state.arriving) { // a match saved under older rules cannot go on
      this.room = null;
      void ctx.blockConcurrencyWhile(() => ctx.storage.deleteAll());
    }
  }

  // ---- called by the router and the lobby -------------------------------------------------

  /** false = the code is taken. */
  async create(code: string, kind: RoomKind): Promise<boolean> {
    if (this.room) return false;
    const now = Date.now();
    this.room = {
      code, kind, seats: [null, null], state: null, seq: 0, gameSeq: 0, starter: 0, deadline: null,
      expires: now + (kind === 'stranger' ? this.clock(LIMITS.noShowMs) : LIMITS.roomIdleMs),
      timeouts: [0, 0], rematch: [false, false],
    };
    await this.save();
    return true;
  }

  info(): { exists: boolean; open: boolean } {
    const room = this.room;
    return { exists: !!room, open: !!room && !room.state && room.seats.some((s) => !s) };
  }

  async fetch(_request: Request): Promise<Response> {
    const pair = new WebSocketPair();
    const [client, server] = [pair[0], pair[1]];
    if (!this.room) {               // answered without hibernation or storage: nothing is created
      server.accept();
      this.send(server, { type: 'error', code: 'notFound', message: 'This room does not exist or has expired.' });
      server.close(CLOSE.notFound, 'no such room');
      return upgradeResponse(client);
    }
    const sockets = this.ctx.getWebSockets().filter((ws) => ws.readyState === WebSocket.OPEN);
    if (sockets.length >= MAX_SOCKETS) {
      const idle = sockets.filter((ws) => this.attached(ws).seat === null).sort((a, b) => this.attached(a).n - this.attached(b).n);
      idle[0]?.close(CLOSE.policy, 'join took too long');
    }
    this.ctx.acceptWebSocket(server);
    const n = sockets.reduce((max, ws) => Math.max(max, this.attached(ws).n), 0) + 1;
    server.serializeAttachment({ seat: null, n } satisfies Attachment);
    return upgradeResponse(client);
  }

  // ---- socket events ----------------------------------------------------------------------

  async webSocketMessage(ws: WebSocket, data: string | ArrayBuffer): Promise<void> {
    let bucket = this.flood.get(ws);
    if (!bucket) this.flood.set(ws, bucket = new Bucket(30, 4, Date.now()));
    if (!bucket.take(Date.now())) { ws.close(CLOSE.policy, 'too many messages'); return; }

    if (typeof data !== 'string') return this.error(ws, 'badMessage', 'Text messages only.');
    if (data.length > LIMITS.messageMax) {
      this.error(ws, 'badMessage', 'Message too large.');
      ws.close(CLOSE.tooBig, 'message too large');
      return;
    }
    if (data === PING) { ws.send(PONG); return; }
    const msg = parseMessage(data);
    if (!msg) return this.error(ws, 'badMessage', 'Malformed message.');
    if (!this.room) {
      this.error(ws, 'notFound', 'This room has expired.');
      ws.close(CLOSE.notFound, 'no such room');
      return;
    }
    const { seat } = this.attached(ws);
    if (msg.type === 'join') {
      if (seat !== null) return this.error(ws, 'badMessage', 'Already joined.');
      return this.join(ws, this.room, msg);
    }
    if (seat === null) return this.error(ws, 'badMessage', 'Join first.');
    switch (msg.type) {
      case 'action':
        // Accepted moves are already limited by the turn order, so only rejected ones count as noise.
        if (await this.act(ws, this.room, seat, msg.seq, msg.action)) bucket.refund();
        return;
      case 'emote': {
        const now = Date.now();
        if (now - this.lastEmote[seat] < EMOTE_GAP_MS) return;
        this.lastEmote[seat] = now;
        return this.broadcast({ type: 'emote', seat, id: msg.id });
      }
      case 'rematch': return this.askRematch(ws, this.room, seat);
      case 'leave': return this.leave(ws, this.room, seat);
    }
  }

  webSocketClose(ws: WebSocket, code: number): void { this.dropped(ws); answerClose(ws, code); }
  webSocketError(ws: WebSocket): void { this.dropped(ws); }

  private dropped(ws: WebSocket): void {
    const { seat } = this.attached(ws);
    if (seat === null || !this.room || this.socketOf(seat, ws)) return;
    const foe = this.socketOf(other(seat), ws);
    if (foe) this.send(foe, { type: 'presence', foeOnline: false });
  }

  // ---- messages ---------------------------------------------------------------------------

  private async join(ws: WebSocket, room: Room, msg: Extract<ParsedMsg, { type: 'join' }>): Promise<void> {
    const known = SEATS.find((s) => room.seats[s]?.token === msg.token);
    if (known !== undefined) return this.rejoin(ws, room, known, msg);

    const free = SEATS.find((s) => !room.seats[s]);
    if (free === undefined) {
      this.error(ws, 'full', 'This room already has two players.');
      ws.close(CLOSE.refused, 'room is full');
      return;
    }
    if (room.seats[other(free)]?.left) return this.endSocket(ws, room.kind === 'stranger' ? 'noShow' : 'foeLeft');
    const deck = validateDeck(msg.deck);
    if (!deck.ok) return this.error(ws, 'badDeck', deck.error); // stays open: the player may pick another deck

    room.seats[free] = { token: msg.token, name: msg.name, deck: deck.deck, left: false };
    ws.serializeAttachment({ ...this.attached(ws), seat: free } satisfies Attachment);
    if (room.seats[other(free)]) return this.startGame(room, (randomU32() & 1) as Seat);
    await this.save();
    this.send(ws, { type: 'waiting', code: room.code });
  }

  private async rejoin(ws: WebSocket, room: Room, seat: Seat, msg: Extract<ParsedMsg, { type: 'join' }>): Promise<void> {
    const rec = room.seats[seat]!;
    if (rec.left) {
      this.error(ws, 'notFound', 'You left this room.');
      ws.close(CLOSE.notFound, 'left earlier');
      return;
    }
    for (const old of this.ctx.getWebSockets()) {
      if (old === ws || this.attached(old).seat !== seat) continue;
      old.serializeAttachment({ ...this.attached(old), seat: null } satisfies Attachment); // its close event must not signal "offline"
      this.endSocket(old, 'replaced');
    }
    ws.serializeAttachment({ ...this.attached(ws), seat } satisfies Attachment);

    if (!room.state) {
      const deck = validateDeck(msg.deck); // still waiting: a changed name or deck counts
      if (deck.ok && (msg.name !== rec.name || JSON.stringify(deck.deck) !== JSON.stringify(rec.deck))) {
        rec.name = msg.name;
        rec.deck = deck.deck;
        await this.save();
      }
      this.send(ws, { type: 'waiting', code: room.code });
      return;
    }
    this.sendSnapshot(room, seat, []);
    for (const s of SEATS) if (room.rematch[s]) this.send(ws, { type: 'rematch', seat: s });
    const foe = this.socketOf(other(seat));
    if (foe) this.send(foe, { type: 'presence', foeOnline: true });
  }

  private async act(ws: WebSocket, room: Room, seat: Seat, seq: number, action: Action): Promise<boolean> {
    const state = room.state;
    if (!state || state.phase === 'over') { this.error(ws, 'illegal', 'No game is running.'); return false; }
    // Both players mulligan at once, and conceding is always valid: any snapshot of this game will do for those.
    const anyTime = action.type === 'concede' || (action.type === 'mulligan' && state.phase === 'mulligan');
    if (anyTime ? seq < room.gameSeq || seq > room.seq : seq !== room.seq) {
      this.error(ws, 'stale', 'The game has moved on.');
      return false;
    }
    let result: { state: GameState; events: GameEvent[] };
    try {
      result = action.type === 'concede'
        ? forfeit(state, seat, 'concede')
        // Fresh rng for every move, so future draws and effects cannot be worked out from past ones.
        : applyAction({ ...state, rng: randomU32() }, seat, action);
    } catch (e) {
      if (!(e instanceof GameError)) console.error('engine error', action.type, e instanceof Error ? e.message : 'unknown');
      this.error(ws, 'illegal', e instanceof GameError ? e.message : 'That move is not possible.');
      return false;
    }
    room.timeouts[seat] = 0;
    await this.advance(room, result);
    return true;
  }

  private async askRematch(ws: WebSocket, room: Room, seat: Seat): Promise<void> {
    if (room.state?.phase !== 'over') return this.error(ws, 'illegal', 'The game is not over.');
    if (room.seats[other(seat)]?.left) return this.destroy('foeLeft');
    if (room.rematch[seat]) return;
    room.rematch[seat] = true;
    if (room.rematch[other(seat)]) return this.startGame(room, other(room.starter));
    await this.save();
    this.broadcast({ type: 'rematch', seat });
  }

  private async leave(ws: WebSocket, room: Room, seat: Seat): Promise<void> {
    const running = !!room.state && room.state.phase !== 'over';
    room.seats[seat]!.left = true;
    ws.serializeAttachment({ ...this.attached(ws), seat: null } satisfies Attachment);
    ws.close(CLOSE.normal, 'left');
    if (running) return this.advance(room, forfeit(room.state!, seat, 'concede')); // the foe sees the result screen
    // Finished game, or a friend room nobody else is in: the room has no future.
    if (room.state || room.kind === 'friend') return this.destroy('foeLeft');
    // A matched stranger may still be on the way; they are told 'noShow' and the alarm cleans up.
    await this.save();
  }

  // ---- game flow --------------------------------------------------------------------------

  private startGame(room: Room, first: Seat): Promise<void> {
    // The engine seed has only 32 bits. Shuffling the lists here first means that even a player who
    // brute-forces the seed from their own hand learns nothing about the foe's cards. Wicks are shuffled after.
    const player = (seat: Seat) => {
      const { name, deck } = room.seats[seat]!;
      return { name, deck: { ...deck, cards: secretShuffle(deck.cards) } };
    };
    room.starter = first;
    room.timeouts = [0, 0];
    room.rematch = [false, false];
    room.gameSeq = room.seq + 1;
    room.deadline = null;
    room.state = null;
    const { state, events } = createGame({ seed: randomU32(), first, players: [player(0), player(1)] });
    return this.advance(room, { state: hideWickOrder(state), events });
  }

  /** Every change of the game state goes through here: clock, one write, one snapshot per seat. */
  private async advance(room: Room, result: { state: GameState; events: GameEvent[] }): Promise<void> {
    const before = room.state?.phase;
    const now = Date.now();
    room.state = result.state;
    room.seq++;
    if (result.state.phase === 'over') {
      room.deadline = null;
      room.expires = now + LIMITS.finishedMs;
    } else if (result.state.phase === 'mulligan') {
      if (before !== 'mulligan') room.deadline = now + this.clock(LIMITS.mulliganMs); // one clock for both players
    } else {
      room.deadline = now + this.clock(LIMITS.turnMs);
    }
    await this.save();
    for (const seat of SEATS) this.sendSnapshot(room, seat, result.events);
  }

  /** One alarm serves the turn clock, no-shows, idle rooms and cleanup. */
  async alarm(): Promise<void> {
    const room = this.room;
    if (!room) return;
    if (Date.now() < (room.deadline ?? room.expires)) return this.arm(room); // the clock moved on since it was set
    if (!room.state) return this.destroy(room.kind === 'stranger' ? 'noShow' : 'expired');
    if (room.state.phase === 'over') return this.destroy('expired');
    let result: { state: GameState; events: GameEvent[] };
    try {
      result = this.timeUp(room, room.state);
    } catch (e) {
      console.error('timeout failed', e instanceof Error ? e.message : 'unknown');
      return this.destroy('expired');
    }
    await this.advance(room, result);
  }

  private timeUp(room: Room, start: GameState): { state: GameState; events: GameEvent[] } {
    const late = start.phase === 'mulligan' ? SEATS.filter((s) => !start.players[s].mulliganed) : [start.active];
    let state = start;
    const events: GameEvent[] = [];
    for (const seat of late) {
      room.timeouts[seat]++;
      const step = room.timeouts[seat] >= LIMITS.timeoutsToForfeit
        ? forfeit(state, seat, 'timeout')
        : applyAction({ ...state, rng: randomU32() }, seat, defaultAction(state, seat), { auto: true });
      state = step.state;
      events.push(...step.events);
      if (state.phase === 'over') break;
    }
    return { state, events };
  }

  // ---- storage and clock ------------------------------------------------------------------

  private clock(ms: number): number {
    const test = Number(this.env.TEST_TURN_MS);
    return test > 0 ? Math.min(ms, test) : ms;
  }

  private async save(): Promise<void> {
    const room = this.room!;
    this.ctx.storage.kv.put('room', room);
    await this.arm(room);
  }

  /** Setting an alarm costs a row write, so only move it earlier. One that fires too early re-arms itself. */
  private async arm(room: Room): Promise<void> {
    const due = room.deadline ?? room.expires;
    const set = await this.ctx.storage.getAlarm();
    if (set === null || set > due) await this.ctx.storage.setAlarm(due);
  }

  private async destroy(reason: 'expired' | 'foeLeft' | 'noShow'): Promise<void> {
    this.room = null;
    for (const ws of this.ctx.getWebSockets()) if (ws.readyState === WebSocket.OPEN) this.endSocket(ws, reason);
    await this.ctx.storage.deleteAll(); // also removes the alarm (compatibility date >= 2026-02-24)
  }

  // ---- sockets ----------------------------------------------------------------------------

  private attached(ws: WebSocket): Attachment {
    return (ws.deserializeAttachment() as Attachment | null) ?? { seat: null, n: 0 };
  }

  private socketOf(seat: Seat, except?: WebSocket): WebSocket | undefined {
    return this.ctx.getWebSockets().find((ws) => ws !== except && ws.readyState === WebSocket.OPEN && this.attached(ws).seat === seat);
  }

  private sendSnapshot(room: Room, seat: Seat, events: GameEvent[]): void {
    const ws = this.socketOf(seat);
    if (!ws || !room.state) return;
    this.send(ws, {
      type: 'snapshot', seq: room.seq, view: viewFor(room.state, seat), events: eventsFor(events, seat),
      deadline: room.deadline, now: Date.now(), foeOnline: !!this.socketOf(other(seat)),
    });
  }

  private broadcast(msg: ServerMsg): void {
    for (const seat of SEATS) { const ws = this.socketOf(seat); if (ws) this.send(ws, msg); }
  }

  private error(ws: WebSocket, code: Extract<ServerMsg, { type: 'error' }>['code'], message: string): void {
    this.send(ws, { type: 'error', code, message });
  }

  private endSocket(ws: WebSocket, reason: Extract<ServerMsg, { type: 'closed' }>['reason']): void {
    this.send(ws, { type: 'closed', reason });
    ws.close(CLOSE.ended, reason);
  }

  private send(ws: WebSocket, msg: ServerMsg): void {
    try { ws.send(JSON.stringify(msg)); } catch { /* it just closed; its close event follows */ }
  }
}
