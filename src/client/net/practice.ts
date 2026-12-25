import type { Action, Deck, GameEvent, GameState } from '../../shared/types.ts';
import type { EmoteId } from '../../shared/protocol.ts';
import { applyAction, createGame, eventsFor, viewFor } from '../../shared/engine.ts';
import { chooseBotAction } from '../../shared/bot.ts';
import { STARTER_DECKS } from '../../shared/decks.ts';
import { WARDEN } from '../../shared/wardens.ts';
import type { ConnEvent, MatchConnection, Snapshot } from './connection.ts';

export type BotLevel = 'easy' | 'normal';
interface Saved { state: GameState; seq: number; level: BotLevel; deck: Deck; name: string; bot: Deck }
const KEY = 'cairnlight.practice';
const load = (): Saved | null => { try { const s = JSON.parse(sessionStorage.getItem(KEY) ?? 'null') as Saved | null; return s?.state?.players && s.deck ? s : null; } catch { return null; } };
export const savedPractice = (): boolean => { const s = load(); return !!s && s.state.phase !== 'over'; };
export const clearPractice = () => { try { sessionStorage.removeItem(KEY); } catch { /* blocked */ } };

/** Engine and bot in this tab. The human is always seat 0. */
export class PracticeConnection implements MatchConnection {
  readonly kind = 'practice';
  private g: Saved; private listeners = new Set<(e: ConnEvent) => void>(); private timer = 0; private events: GameEvent[] = [];
  constructor(o: { deck: Deck; name: string; level: BotLevel; resume?: boolean }) {
    const old = o.resume ? load() : null;
    this.g = old ?? this.fresh(o.deck, o.name, o.level);
    this.save(); this.think();
  }
  private fresh(deck: Deck, name: string, level: BotLevel): Saved {
    const others = STARTER_DECKS.filter(d => d.warden !== deck.warden);
    const bot = others[Math.floor(Math.random() * others.length)] ?? STARTER_DECKS[0];
    const { state, events } = createGame({ seed: crypto.getRandomValues(new Uint32Array(1))[0], first: Math.random() < 0.5 ? 0 : 1, players: [{ name: name || 'You', deck }, { name: WARDEN[bot.warden].name, deck: bot }] });
    this.events = events;
    return { state, seq: 1, level, deck, name, bot };
  }
  private save() { try { sessionStorage.setItem(KEY, JSON.stringify(this.g)); } catch { /* blocked */ } }
  private snap(events: GameEvent[]): Snapshot {
    return { type: 'snapshot', seq: this.g.seq, view: viewFor(this.g.state, 0), events: eventsFor(events, 0), deadline: null, now: Date.now(), foeOnline: true };
  }
  private emit(e: ConnEvent) { for (const f of [...this.listeners]) f(e); }
  private apply(seat: 0 | 1, a: Action) {
    const { state, events } = applyAction(this.g.state, seat, a);
    this.g.state = state; this.g.seq++;
    this.save(); this.emit(this.snap(events)); this.think();
  }
  private botDue() { const s = this.g.state; return s.phase === 'mulligan' ? !s.players[1].mulliganed : s.phase === 'action' && s.active === 1; }
  private think() {
    clearTimeout(this.timer);
    if (!this.botDue()) return;
    this.timer = window.setTimeout(() => {
      if (!this.botDue()) return;
      let a: Action;
      try { a = chooseBotAction(viewFor(this.g.state, 1), Math.random, this.g.level); } catch (e) { console.error(e); a = this.g.state.phase === 'mulligan' ? { type: 'mulligan', cards: [] } : { type: 'pass' }; }
      try { this.apply(1, a); } catch (e) { console.error(e); this.apply(1, this.g.state.phase === 'mulligan' ? { type: 'mulligan', cards: [] } : { type: 'pass' }); }
    }, 700 + Math.random() * 900);
  }
  subscribe(f: (e: ConnEvent) => void) {
    this.listeners.add(f);
    f({ type: 'status', status: 'online' });
    f(this.snap(this.events)); this.events = [];
    return () => { this.listeners.delete(f); };
  }
  action(a: Action) {
    try { this.apply(0, a); } catch (e) { this.emit({ type: 'error', code: 'illegal', message: e instanceof Error ? e.message : 'That is not allowed.' }); }
  }
  rematch() { this.g = this.fresh(this.g.deck, this.g.name, this.g.level); this.save(); this.emit(this.snap(this.events)); this.events = []; this.think(); }
  emote(id: EmoteId) {
    this.emit({ type: 'emote', seat: 0, id });
    window.setTimeout(() => this.emit({ type: 'emote', seat: 1, id: id === 'hello' ? 'hello' : id === 'thanks' ? 'thanks' : 'hmm' }), 1100);
  }
  leave() { clearPractice(); this.dispose(); }
  dispose() { clearTimeout(this.timer); this.listeners.clear(); }
}
