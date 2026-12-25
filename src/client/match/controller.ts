/** Turns snapshots + events into a display state that is animated step by step and always ends on the real snapshot. */
import type { Action, GameEvent, PlayerView, Seat, SiteIndex, UnitInst } from '../../shared/types.ts';
import type { EmoteId } from '../../shared/protocol.ts';
import { legalActions } from '../../shared/engine.ts';
import { sound } from '../lib/sound.ts';
import type { ConnEvent, MatchConnection, NetStatus, Snapshot } from '../net/connection.ts';
import { describe, findUnit, viewUnits, type LogLine } from './text.ts';

export interface Pop { id: number; uid: number; text: string; tone: 'hurt' | 'good' | 'bad' }
export interface Showcase { id: number; def: string | null; warden: string | null; who: 'me' | 'foe'; note: string }
export interface Orb { id: number; site: SiteIndex | null; who: 'me' | 'foe'; amount: number }

const calm = matchMedia('(prefers-reduced-motion: reduce)');
const ANIMATION_CAP = 3000;
const PLACES = ['camp', 0, 1] as const;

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

  get myTurn() { return !!this.view && this.view.phase === 'day' && this.view.active === this.view.seat; }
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
      const wasMine = !!prev && prev.phase === 'day' && prev.active === prev.seat;
      // Whatever happened above, the snapshot is the truth.
      this.view = s.view; this.busy = false; this.pending = false; this.skipping = false; this.clear();
      if (this.myTurn && !wasMine && !this.queue.length) sound('turn');
      this.tell();
      this.autoPass();
    }
    this.running = false;
  }
  /** Passes for the player when passing is the only thing they could do, or when only their own card is waiting. */
  private autoPass() {
    const v = this.view;
    if (!v || !this.canAct || this.queue.length || v.pending || !(v.stack.length || v.standoff)) return;
    const top = v.stack[v.stack.length - 1];
    if ((top && top.seat === v.seat && !v.passes) || legalActions(v).every(a => a.type === 'pass')) this.act({ type: 'pass' });
  }
  private clear() { this.pops = []; this.shake.clear(); this.dying.clear(); this.struck.clear(); this.showcase = null; this.banner = null; this.clash = null; this.orbs = []; this.bump = null; }
  private note(events: GameEvent[], v: PlayerView) { for (const e of events) this.record(e, v); }
  private record(e: GameEvent, v: PlayerView) {
    const l = describe(e, v);
    if (!l) return;
    this.log = [...this.log.slice(-160), { ...l, id: this.n++ }];
    if ((e.t === 'play' || e.t === 'move' || e.t === 'bury') && e.seat !== v.seat) this.lastFoe = l.text;
  }

  private async play(from: PlayerView, s: Snapshot) {
    const v = structuredClone(from); // draft shown while animating
    this.view = v;
    const foe: Seat = v.seat === 0 ? 1 : 0;
    const who = (seat: Seat): 'me' | 'foe' => (seat === v.seat ? 'me' : 'foe');
    const quick = calm.matches;
    const ev = s.events;
    const cost = (e: GameEvent, i: number): number => {
      const same = ev[i + 1]?.t === e.t;
      switch (e.t) {
        case 'play': return e.seat === foe ? 1150 : 200;
        case 'stack': return e.item.seat === foe && e.item.kind === 'power' ? 1000 : e.item.kind === 'fit' || e.item.kind === 'stir' ? 500 : 160;
        case 'summon': return 220;
        case 'move': return 380;
        case 'bury': case 'unearth': return 400;
        case 'standoff': return 450;
        case 'clash': return 420;
        case 'damage': return same ? 65 : 430;
        case 'discard': case 'toolLost': case 'stir': return 300;
        case 'lore': return 200;
        case 'buff': case 'keyword': case 'daze': return same ? 50 : 300;
        case 'lost': case 'death': case 'bounce': return same ? 50 : 360;
        case 'light': return 520;
        case 'lightDenied': return 700;
        case 'draw': return same ? 60 : 160;
        case 'turnStart': return 800;
        case 'gameOver': return 500;
        case 'wick': return 25;
        default: return 40;
      }
    };
    const total = ev.reduce((t, e, i) => t + cost(e, i), 0);
    const scale = quick ? 0.35 : Math.min(1, ANIMATION_CAP / total);
    for (let i = 0; i < ev.length && !this.dead; i++) {
      const e = ev[i], ms = cost(e, i) * scale;
      this.record(e, v);
      this.step(e, v, s.view, who);
      if (!this.skipping) this.tell();
      await this.wait(ms);
      if (e.t === 'play' || e.t === 'stack') this.showcase = null;
      if (e.t === 'turnStart' || e.t === 'lightDenied') this.banner = null;
      if (e.t === 'light') { this.orbs = []; this.bump = null; }
      if ((e.t === 'death' || e.t === 'bounce' || e.t === 'lost') && ev[i + 1]?.t !== e.t) this.bury(v);
    }
    if (!this.skipping && ev.some(e => e.t === 'gameOver')) await this.wait(400);
  }
  private bury(v: PlayerView) {
    for (const place of PLACES) for (const seat of [0, 1] as const) { const row = viewUnits(v, seat, place); row.splice(0, row.length, ...row.filter(u => !this.dying.has(u.uid))); }
    this.dying.clear();
  }
  private pop(uid: number, text: string, tone: Pop['tone']) { this.pops = [...this.pops.slice(-24), { id: this.n++, uid, text, tone }]; }
  private step(e: GameEvent, v: PlayerView, end: PlayerView, who: (s: Seat) => 'me' | 'foe') {
    const play = (x: Parameters<typeof sound>[0]) => { if (!this.skipping) sound(x); };
    const mine = 'seat' in e && e.seat === v.seat;
    const side = 'seat' in e && e.seat !== null ? (e.seat === v.seat ? v.me : v.foe) : null;
    const each = (f: (u: UnitInst) => void) => { for (const p of PLACES) for (const seat of [0, 1] as const) viewUnits(v, seat, p).forEach(f); };
    switch (e.t) {
      case 'turnStart':
        this.clash = null; v.turn = e.turn; v.turnSeat = v.active = e.seat; v.phase = 'day'; v.standoff = null;
        for (const u of PLACES.flatMap(p => viewUnits(v, e.seat, p))) u.spent = false;
        for (const w of side!.wicks) w.spent = false;
        side!.wardenSpent = false;
        this.banner = { title: mine ? 'Your turn' : `${v.foe.name}'s turn`, sub: `Turn ${e.turn}` };
        play('round'); break;
      case 'kindle': side!.wicks = [...side!.wicks, ...e.wicks]; side!.wickDeckCount -= e.wicks.length; break;
      case 'wick':
        if (e.give === 'ember') side!.wicks = side!.wicks.map(w => (w.uid === e.uid ? { ...w, spent: true } : w));
        else { side!.wicks = side!.wicks.filter(w => w.uid !== e.uid); side!.wickDeckCount++; }
        break;
      case 'draw':
        if (mine) { if (e.card && !v.me.hand.some(c => c.uid === e.card!.uid)) v.me.hand = [...v.me.hand, e.card]; } else v.foe.handCount++;
        side!.deckCount--; play('move'); break;
      case 'play':
        if (e.from === 'companion') side!.companion = null;
        else if (e.from === 'buried') { for (const x of v.sites) if (x.buried?.seat === e.seat) x.buried = null; }
        else if (e.from === 'discard') side!.discard = side!.discard.filter(x => x.uid !== e.uid);
        else if (mine) v.me.hand = v.me.hand.filter(h => h.uid !== e.uid);
        else v.foe.handCount = Math.max(0, v.foe.handCount - 1);
        this.showcase = { id: this.n++, def: e.def, warden: null, who: who(e.seat), note: describe(e, v)?.text ?? '' };
        play('play'); break;
      case 'bury':
        if (mine) { const card = v.me.hand.find(h => h.uid === e.uid) ?? v.me.companion; v.me.hand = v.me.hand.filter(h => h.uid !== e.uid); v.sites[e.site].buried = { seat: e.seat, card: card ?? null, turn: v.turn }; }
        else { v.foe.handCount = Math.max(0, v.foe.handCount - 1); v.sites[e.site].buried = { seat: e.seat, card: null, turn: v.turn }; }
        play('land'); break;
      case 'unearth': v.sites[e.site].buried = null; play('death'); break;
      case 'stack':
        v.stack = [...v.stack, e.item];
        if (e.item.kind === 'power') { (e.item.seat === v.seat ? v.me : v.foe).wardenSpent = true; this.showcase = { id: this.n++, def: null, warden: e.item.def, who: who(e.item.seat), note: describe(e, v)?.text ?? '' }; play('play'); }
        break;
      case 'resolve': v.stack = v.stack.filter(i => i.id !== e.id); break;
      case 'summon': viewUnits(v, e.seat, e.place).push(structuredClone(e.unit)); play('land'); break;
      case 'tool': {
        side!.tools = side!.tools.filter(t => t.uid !== e.tool.uid);
        each(u => { u.tools = u.tools.filter(t => t.uid !== e.tool.uid); });
        if (e.unit === null) side!.tools = [...side!.tools, e.tool]; else findUnit(v, e.unit)?.unit.tools.push(e.tool);
        play('land'); break;
      }
      case 'move':
        for (const uid of e.uids) {
          const f = findUnit(v, uid);
          if (!f) continue;
          const row = viewUnits(v, e.seat, f.place);
          row.splice(row.indexOf(f.unit), 1);
          if (!e.recall) f.unit.spent = true;
          viewUnits(v, e.seat, e.to).push(f.unit);
        }
        play('move'); break;
      case 'ready': case 'spend': { const f = findUnit(v, e.uid); if (f) f.unit.spent = e.t === 'spend'; break; }
      case 'pass': if (!mine) play('pass'); break;
      case 'standoff': this.clash = e.site; play('round'); break;
      case 'clash': this.clash = e.site; this.struck.clear(); break;
      case 'damage': {
        const f = findUnit(v, e.uid); if (f) f.unit.damage += e.amount;
        this.pop(e.uid, `−${e.amount}`, 'hurt'); this.struck.add(e.uid); this.shake.add(e.uid); play('hit'); window.setTimeout(() => { this.shake.delete(e.uid); }, 300); break;
      }
      case 'heal': each(u => { u.damage = 0; }); break;
      case 'buff': {
        const f = findUnit(v, e.uid);
        if (f) { if (e.notch) f.unit.notch++; else if (e.temp) f.unit.tempPower += e.power; else f.unit.power += e.power; }
        this.pop(e.uid, e.notch ? 'Buff' : `${e.power > 0 ? '+' : '−'}${Math.abs(e.power)}`, e.power < 0 ? 'bad' : 'good'); play('heal'); break;
      }
      case 'keyword': { const f = findUnit(v, e.uid); if (f) f.unit.tempKeywords[e.keyword] = (f.unit.tempKeywords[e.keyword] ?? 0) + e.value; this.pop(e.uid, e.keyword, 'good'); play('heal'); break; }
      case 'daze': { const f = findUnit(v, e.uid); if (f) f.unit.dazed = true; this.pop(e.uid, 'Stunned', 'bad'); play('ward'); break; }
      case 'discard':
        if (mine) v.me.hand = v.me.hand.filter(h => h.uid !== e.uid); else v.foe.handCount = Math.max(0, v.foe.handCount - 1);
        side!.discard = [...side!.discard, { uid: e.uid, def: e.def }]; play('move'); break;
      case 'lore': side!.lore = e.total; play('heal'); break;
      case 'stir': { const f = findUnit(v, e.uid); if (f) f.unit.stirred = true; this.pop(e.uid, 'Empowered', 'good'); play('heal'); break; }
      case 'toolLost': side!.tools = side!.tools.filter(t => t.uid !== e.uid); each(u => { u.tools = u.tools.filter(t => t.uid !== e.uid); }); play('death'); break;
      case 'lost': case 'death': this.dying.add(e.uid); play('death'); break;
      case 'bounce': this.dying.add(e.uid); if (!mine) v.foe.handCount++; play('move'); break;
      case 'holder': v.sites[e.site].holder = e.seat; this.clash = null; break;
      case 'light': side!.light = e.total; this.orbs = [...this.orbs, { id: this.n++, site: e.site ?? null, who: who(e.seat), amount: e.amount }]; this.bump = who(e.seat); play('light'); break;
      case 'lightDenied': this.banner = { title: 'One conquest is not enough', sub: 'The winning point needs every battlefield or a hold. Draw a card instead.' }; break;
      case 'gameOver': play(e.winner === v.seat ? 'win' : 'lose'); break;
    }
    void end;
  }
}
