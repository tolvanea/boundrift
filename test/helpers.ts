import { CARD } from '../src/shared/cards.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame, findUnit, powerOf } from '../src/shared/engine.ts';
import type { Action, GameEvent, GameState, Picks, Place, Seat, SiteIndex, Target, UnitInst, WickOrder } from '../src/shared/types.ts';

/** Indexes into STARTER_DECKS. */
export const KILN = 0, MOSS = 1, TIDE = 2, HUSH = 3;

/** A quiet test board: turn 3, seat 0's day, empty hands, cairns without rules, 8 ready wicks each. */
export function board(o: { wardens?: [number, number]; sites?: [string, string]; wicks?: number } = {}): GameState {
  const [a, b] = o.wardens ?? [TIDE, TIDE];
  const s = createGame({ seed: 7, first: 0, players: [{ name: 'A', deck: STARTER_DECKS[a] }, { name: 'B', deck: STARTER_DECKS[b] }] }).state;
  s.phase = 'day'; s.step = 'day'; s.turn = 3; s.turnSeat = s.active = 0;
  for (const p of s.players) { p.deck.push(...p.hand); p.hand = []; p.mulliganed = true; p.wicks = p.wickDeck.splice(0, o.wicks ?? 8); }
  s.sites.forEach((x, i) => { x.def = o.sites?.[i] ?? 'plain-test-site'; });
  return s;
}
export function put(s: GameState, seat: Seat, place: Place, def: string, over: Partial<UnitInst> = {}): number {
  const uid = s.nextUid++, d = CARD[def];
  const u: UnitInst = { uid, def, owner: seat, power: d.power!, notch: 0, tempPower: 0, tempFloor: 0, damage: 0, keywords: { ...d.keywords }, tempKeywords: {}, tools: [], spent: false, stirred: false, dazed: false, ...over };
  if (place === 'camp') s.players[seat].camp.push(u);
  else { s.sites[place].units[seat].push(u); s.sites[place].holder = seat; }
  return uid;
}
export function give(s: GameState, seat: Seat, def: string): number {
  const uid = s.nextUid++;
  s.players[seat].hand.push({ uid, def });
  return uid;
}
export const at = (uid: number): Target => ({ kind: 'unit', uid });
export const cairn = (site: SiteIndex): Target => ({ kind: 'site', site });

export class Table {
  s: GameState;
  events: GameEvent[] = [];
  constructor(s: GameState) { this.s = s; }
  act(a: Action, seat: Seat = this.s.active): this {
    const r = applyAction(this.s, seat, a);
    this.s = r.state; this.events.push(...r.events);
    return this;
  }
  /** Give the active player a card and play it. */
  play(def: string, o: { place?: Place; mode?: number; targets?: Target[]; again?: Picks; eager?: boolean } = {}): this {
    return this.act({ type: 'play', card: give(this.s, this.s.active, def), ...o });
  }
  /** Both players let everything happen; simultaneous triggers keep the order they came in. */
  pass(): this {
    for (let i = 0; i < 60 && (this.s.pending?.kind === 'order' || (!this.s.pending && (this.s.stack.length || this.s.standoff))); i++) this.act(this.s.pending?.kind === 'order' ? { type: 'order', items: this.s.pending.items } : { type: 'pass' });
    return this;
  }
  /** Both let the stack empty, but a standoff stays open. */
  settle(): this {
    for (let i = 0; i < 60 && (this.s.pending?.kind === 'order' || (!this.s.pending && this.s.stack.length)); i++) this.act(this.s.pending?.kind === 'order' ? { type: 'order', items: this.s.pending.items } : { type: 'pass' });
    return this;
  }
  move(to: Place, ...units: number[]): this { return this.act({ type: 'move', units, to }); }
  endTurn(): this { return this.act({ type: 'endTurn' }).pass(); }
  place(uid: number): Place | undefined { return findUnit(this.s, uid)?.place; }
  u(uid: number): UnitInst { return findUnit(this.s, uid)!.unit; }
  power(uid: number): number { const f = findUnit(this.s, uid)!; return powerOf(this.s, f.unit, f.place); }
  light(): number[] { return this.s.players.map((p) => p.light); }
  ready(seat: Seat): number { return this.s.players[seat].wicks.filter((w) => !w.spent).length; }
  wicks(seat: Seat, ...orders: WickOrder[]): this {
    this.s.players[seat].wicks = orders.map((order) => ({ uid: this.s.nextUid++, order, spent: false }));
    return this;
  }
}
export const table = (o?: Parameters<typeof board>[0]): Table => new Table(board(o));
