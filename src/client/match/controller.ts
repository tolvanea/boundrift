/** Turns snapshots + events into a display state that is animated step by step and always ends on the real snapshot. */
import type { Action, GameEvent, PlayerView, Seat, SiteIndex } from '../../shared/types.ts';
import type { EmoteId } from '../../shared/protocol.ts';
import { CARD } from '../../shared/cards.ts';
import { sound } from '../lib/sound.ts';
import type { ConnEvent, MatchConnection, NetStatus, Snapshot } from '../net/connection.ts';
import { describe, findUnit, type LogLine } from './text.ts';

export interface Pop { id: number; uid: number; text: string; tone: 'hurt' | 'good' | 'bad' | 'ward' }
export interface Showcase { id: number; def: string | null; warden: string | null; who: 'me' | 'foe'; note: string }
export interface Orb { id: number; site: SiteIndex | null; who: 'me' | 'foe'; amount: number }

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const DUSK_CAP = 3000;

export class MatchController {
  view: PlayerView | null = null;
  busy = false;                       // animating
  pending = false;                    // our action is on its way
  status: NetStatus = 'connecting';
  waitingCode: string | null = null;
  foeOnline = true;
  deadline: number | null = null;     // in local clock
  rematch: [boolean, boolean] = [false, false];
  ended: string | null = null;        // fatal: no more play on this connection
  endedCode: string | null = null;
  log: LogLine[] = [];
  lastFoe = '';                       // what the opponent did last
  pops: Pop[] = []; shake = new Set<number>(); dying = new Set<number>(); struck = new Set<number>();
  showcase: Showcase | null = null; banner: { title: string; sub: string } | null = null;
  clash: SiteIndex | null = null; orbs: Orb[] = []; bump: 'me' | 'foe' | null = null;
  emotes: { me: EmoteId | null; foe: EmoteId | null } = { me: null, foe: null };
  toast: { id: number; text: string } | null = null;

  readonly conn: MatchConnection;
  private queue: Snapshot[] = []; private running = false; private skipping = false; private wake: (() => void) | null = null;
  private n = 1; private off: () => void; private listeners = new Set<() => void>(); private dead = false; private toastTimer = 0; private emoteTimers: Record<string, number> = {};

  constructor(conn: MatchConnection) { this.conn = conn; this.off = conn.subscribe(e => this.receive(e)); }
  subscribe(f: () => void) { this.listeners.add(f); return () => { this.listeners.delete(f); }; }
  private tell() { for (const f of [...this.listeners]) f(); }
  destroy() { this.dead = true; this.off(); this.skip(); clearTimeout(this.toastTimer); }

  get myTurn() { return !!this.view && this.view.phase === 'action' && this.view.active === this.view.seat; }
  get canAct() { return this.myTurn && !this.busy && !this.pending && this.status === 'online' && !this.ended; }

  say(text: string) {
    this.toast = { id: this.n++, text }; clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => { this.toast = null; this.tell(); }, 2800);
    this.tell();
  }
  act(a: Action) {
    if (a.type !== 'concede' && a.type !== 'mulligan' && !this.canAct) return;
    if (a.type === 'mulligan' && this.pending) return;
    this.pending = true; this.tell(); this.conn.action(a);
  }
  /** Finish the current animation at once. */
  skip() { this.skipping = true; this.wake?.(); }

  private receive(e: ConnEvent) {
    if (this.dead) return;
    switch (e.type) {
      case 'status': this.status = e.status; if (e.status !== 'online') this.pending = false; break;
      case 'waiting': this.waitingCode = e.code; break;
      case 'snapshot':
        this.waitingCode = null; this.queue.push(e); this.foeOnline = e.foeOnline;
        this.deadline = e.deadline === null ? null : e.deadline + (Date.now() - e.now);
        void this.run(); break;
      case 'presence': this.foeOnline = e.foeOnline; break;
      case 'rematch': this.rematch[e.seat] = true; break;
      case 'emote': {
        const who = e.seat === (this.view?.seat ?? 0) ? 'me' : 'foe';
        this.emotes = { ...this.emotes, [who]: e.id }; clearTimeout(this.emoteTimers[who]);
        this.emoteTimers[who] = window.setTimeout(() => { this.emotes = { ...this.emotes, [who]: null }; this.tell(); }, 3200); break;
      }
      case 'closed':
        this.ended = { expired: 'This room has closed.', foeLeft: 'Your opponent left.', noShow: 'Your opponent never arrived. Look for another game.', replaced: 'This game was opened in another tab or window.' }[e.reason]; this.endedCode = e.reason; break;
      case 'error':
        this.pending = false;
        if (e.code === 'full' || e.code === 'notFound' || e.code === 'badDeck') { this.ended = e.message; this.endedCode = e.code; }
        else if (e.code === 'stale') this.say('The board had moved on. Try again.');
        else { sound('no'); this.say(e.message); }
    }
    this.tell();
  }

  private wait(ms: number): Promise<void> {
    if (this.skipping || this.dead || ms <= 0) return Promise.resolve();
    return new Promise(res => { const t = window.setTimeout(done, ms); const self = this; function done() { clearTimeout(t); self.wake = null; res(); } this.wake = done; });
  }
  private async run() {
    if (this.running) return;
    this.running = true;
    while (this.queue.length && !this.dead) {
      const s = this.queue.shift()!;
      const prev = this.view, restart = !prev || (prev.phase === 'over' && s.view.phase !== 'over');
      if (restart) { this.log = []; this.lastFoe = ''; this.rematch = [false, false]; }
      if (restart || !s.events.length) this.note(s.events, s.view);
      else {
        this.busy = true; this.skipping = document.hidden || this.queue.length > 3; this.tell();
        try { await this.play(prev, s); } catch (err) { console.error('animation', err); }
      }
      const wasMine = !!prev && prev.phase === 'action' && prev.active === prev.seat;
      // Whatever happened above, the snapshot is the truth.
      this.view = s.view; this.busy = false; this.pending = false; this.skipping = false; this.clear();
      if (this.myTurn && !wasMine && !this.queue.length) sound('turn');
      this.tell();
    }
    this.running = false;
  }
  private clear() { this.pops = []; this.shake.clear(); this.dying.clear(); this.struck.clear(); this.showcase = null; this.banner = null; this.clash = null; this.orbs = []; this.bump = null; }
  private note(events: GameEvent[], v: PlayerView) { for (const e of events) this.record(e, v); }
  private record(e: GameEvent, v: PlayerView) {
    const l = describe(e, v);
    if (!l) return;
    this.log = [...this.log.slice(-160), { ...l, id: this.n++ }];
    if ((e.t === 'play' || e.t === 'move' || e.t === 'power' || e.t === 'pass') && e.seat !== v.seat) this.lastFoe = l.text;
  }

  private async play(from: PlayerView, s: Snapshot) {
    const v = structuredClone(from); // draft shown while animating
    this.view = v;
    const foe: Seat = v.seat === 0 ? 1 : 0;
    const who = (seat: Seat): 'me' | 'foe' => (seat === v.seat ? 'me' : 'foe');
    const quick = calm.matches;
    const ev = s.events;
    const cost = (e: GameEvent, i: number): number => {
      const same = ev[i + 1]?.t === e.t || (isHit(e) && ev[i + 1] && isHit(ev[i + 1]));
      switch (e.t) {
        case 'play': return e.seat === foe ? 1250 : 260;
        case 'power': return e.seat === foe ? 1100 : 300;
        case 'summon': return 220;
        case 'move': return 380;
        case 'pass': return e.seat === foe ? 450 : 80;
        case 'clashStart': return 330;
        case 'damage': case 'wardBreak': return same ? 65 : 430;
        case 'heal': case 'buff': case 'keyword': return same ? 50 : 300;
        case 'death': case 'bounce': return same ? 50 : 360;
        case 'light': return 520;
        case 'draw': return same ? 60 : 160;
        case 'burn': return 300;
        case 'roundStart': return 950;
        case 'gameOver': return 500;
        default: return 60;
      }
    };
    const total = ev.reduce((t, e, i) => t + cost(e, i), 0);
    const scale = quick ? 0.35 : Math.min(1, DUSK_CAP / total);
    for (let i = 0; i < ev.length && !this.dead; i++) {
      const e = ev[i], ms = cost(e, i) * scale;
      this.record(e, v);
      this.step(e, v, s.view, who);
      if (!this.skipping) this.tell();
      await this.wait(ms);
      if (e.t === 'play' || e.t === 'power') this.showcase = null;
      if (e.t === 'roundStart') this.banner = null;
      if (e.t === 'light') { this.orbs = []; this.bump = null; }
      if ((e.t === 'death' || e.t === 'bounce') && ev[i + 1]?.t !== e.t) this.bury(v);
    }
    if (!this.skipping && ev.some(e => e.t === 'gameOver')) await this.wait(400);
  }
  private bury(v: PlayerView) {
    for (const site of v.sites) for (const seat of [0, 1] as const) site.units[seat] = site.units[seat].filter(u => !this.dying.has(u.uid));
    this.dying.clear();
  }
  private pop(uid: number, text: string, tone: Pop['tone']) { this.pops = [...this.pops.slice(-24), { id: this.n++, uid, text, tone }]; }
  private step(e: GameEvent, v: PlayerView, end: PlayerView, who: (s: Seat) => 'me' | 'foe') {
    const play = (x: Parameters<typeof sound>[0]) => { if (!this.skipping) sound(x); };
    const mine = 'seat' in e && e.seat === v.seat;
    switch (e.t) {
      case 'roundStart':
        this.clash = null; v.round = e.round; v.first = e.first; v.phase = 'action';
        v.me.embers = end.me.embers; v.foe.embers = end.foe.embers; v.me.powerUsed = v.foe.powerUsed = false; v.passes = 0;
        for (const x of v.sites) for (const row of x.units) for (const u of row) { u.moved = u.arrived = false; u.tempPower = 0; }
        this.banner = { title: `Round ${e.round}`, sub: `${e.first === v.seat ? 'You lead' : `${v.foe.name} leads`} · each cairn gives ${e.lightValue} light` };
        play('round'); break;
      case 'draw':
        if (mine) { if (e.card && !v.me.hand.some(c => c.uid === e.card!.uid)) v.me.hand = [...v.me.hand, e.card]; v.me.deckCount--; }
        else { v.foe.handCount++; v.foe.deckCount--; }
        play('move'); break;
      case 'burn': if (mine) v.me.deckCount--; else v.foe.deckCount--; break;
      case 'play': {
        const c = CARD[e.def];
        if (mine) { v.me.hand = v.me.hand.filter(h => h.uid !== e.uid); v.me.embers = Math.max(0, v.me.embers - (c?.cost ?? 0)); }
        else { v.foe.handCount = Math.max(0, v.foe.handCount - 1); v.foe.embers = Math.max(0, v.foe.embers - (c?.cost ?? 0)); }
        this.showcase = { id: this.n++, def: e.def, warden: null, who: who(e.seat), note: describe(e, v)?.text ?? '' };
        play('play'); break;
      }
      case 'power':
        (mine ? v.me : v.foe).powerUsed = true;
        this.showcase = { id: this.n++, def: null, warden: e.warden, who: who(e.seat), note: describe(e, v)?.text ?? '' };
        play('play'); break;
      case 'summon': v.sites[e.site].units[e.seat].push(structuredClone(e.unit)); play('land'); break;
      case 'move': {
        const from = v.sites[e.from].units[e.seat], i = from.findIndex(u => u.uid === e.uid);
        if (i >= 0) { const [u] = from.splice(i, 1); u.moved = true; v.sites[e.to].units[e.seat].push(u); }
        play('move'); break;
      }
      case 'pass': play('pass'); break;
      case 'clashStart': this.clash = e.site; this.struck.clear(); break;
      case 'damage': {
        const f = findUnit(v, e.uid); if (f) f.unit.health = e.health;
        if (e.amount > 0) { this.pop(e.uid, `−${e.amount}`, 'hurt'); this.struck.add(e.uid); this.shake.add(e.uid); play('hit'); window.setTimeout(() => { this.shake.delete(e.uid); }, 300); }
        break;
      }
      case 'wardBreak': { const f = findUnit(v, e.uid); if (f) f.unit.wardUp = false; this.pop(e.uid, 'Ward', 'ward'); play('ward'); break; }
      case 'heal': { const f = findUnit(v, e.uid); if (f) f.unit.health = e.health; if (e.amount > 0) { this.pop(e.uid, `+${e.amount}`, 'good'); play('heal'); } break; }
      case 'buff': {
        const f = findUnit(v, e.uid);
        if (f) { if (e.temp) f.unit.tempPower += e.power; else f.unit.power += e.power; f.unit.health += e.health; f.unit.maxHealth += e.health; }
        const bits = [e.power && `${e.power > 0 ? '+' : '−'}${Math.abs(e.power)} power`, e.health && `${e.health > 0 ? '+' : '−'}${Math.abs(e.health)} health`].filter(Boolean).join(', ');
        if (bits) this.pop(e.uid, bits, e.power < 0 || e.health < 0 ? 'bad' : 'good'); play('heal'); break;
      }
      case 'keyword': { const f = findUnit(v, e.uid); if (f) { if (!f.unit.keywords.includes(e.keyword)) f.unit.keywords.push(e.keyword); if (e.keyword === 'ward') f.unit.wardUp = true; } this.pop(e.uid, e.keyword, 'good'); play('heal'); break; }
      case 'death': this.dying.add(e.uid); play('death'); break;
      case 'bounce':
        this.dying.add(e.uid);
        if (!mine) v.foe.handCount++;
        play('move'); break;
      case 'embers': (mine ? v.me : v.foe).embers += e.amount; break;
      case 'light': (mine ? v.me : v.foe).light = e.total; this.orbs = [...this.orbs, { id: this.n++, site: e.site ?? null, who: who(e.seat), amount: e.amount }]; this.bump = who(e.seat); play('light'); break;
      case 'gameOver': play(e.winner === v.seat ? 'win' : 'lose'); break;
    }
  }
}
const isHit = (e: GameEvent) => e.t === 'damage' || e.t === 'wardBreak';
