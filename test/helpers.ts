import { CARD } from '../src/shared/cards.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame } from '../src/shared/engine.ts';
import type { Action, GameEvent, GameState, Seat, SiteIndex, Target, UnitInst } from '../src/shared/types.ts';

/** Warden indexes into STARTER_DECKS. */
export const KILN = 0, MOSS = 1, TIDE = 2, HUSH = 3;

/** A quiet test board: action phase, seat 0 active, empty hands, sites without rules, plenty of embers. */
export function board(o: { wardens?: [number, number]; sites?: string[]; round?: number; embers?: number } = {}): GameState {
  const [a, b] = o.wardens ?? [TIDE, TIDE];
  const s = createGame({ seed: 7, first: 0, players: [{ name: 'A', deck: STARTER_DECKS[a] }, { name: 'B', deck: STARTER_DECKS[b] }] }).state;
  s.phase = 'action'; s.round = o.round ?? 1;
  for (const p of s.players) { p.deck.push(...p.hand); p.hand = []; p.mulliganed = true; p.embers = o.embers ?? 20; }
  s.sites.forEach((x, i) => { x.def = o.sites?.[i] ?? 'plain-test-site'; });
  return s;
}
export function put(s: GameState, seat: Seat, site: SiteIndex, def: string, over: Partial<UnitInst> = {}): number {
  const d = CARD[def], uid = s.nextUid++;
  const keywords = [...(over.keywords ?? d.keywords ?? [])];
  s.sites[site].units[seat].push({
    uid, def, owner: seat, power: d.power!, tempPower: 0, health: d.health!, maxHealth: d.health!,
    wardUp: keywords.includes('ward'), moved: false, arrived: false, ...over, keywords,
  });
  return uid;
}
export function give(s: GameState, seat: Seat, def: string): number {
  const uid = s.nextUid++;
  s.players[seat].hand.push({ uid, def });
  return uid;
}
export const at = (uid: number): Target => ({ kind: 'unit', uid });
export const place = (site: SiteIndex): Target => ({ kind: 'site', site });
export function unit(s: GameState, uid: number): UnitInst | undefined {
  return s.sites.flatMap((x) => [...x.units[0], ...x.units[1]]).find((u) => u.uid === uid);
}
export const siteOf = (s: GameState, uid: number): number => s.sites.findIndex((x) => [...x.units[0], ...x.units[1]].some((u) => u.uid === uid));

export class Table {
  s: GameState;
  events: GameEvent[] = [];
  constructor(s: GameState) { this.s = s; }
  act(a: Action): this {
    const r = applyAction(this.s, this.s.active, a);
    this.s = r.state; this.events = r.events;
    return this;
  }
  /** Give the active player a card and play it at once. */
  play(def: string, o: { site?: SiteIndex; target?: Target } = {}): this {
    const card = give(this.s, this.s.active, def);
    return this.act({ type: 'play', card, ...o });
  }
  endDay(): this {
    this.act({ type: 'pass' });
    const first = this.events;
    this.act({ type: 'pass' });
    this.events = [...first, ...this.events];
    return this;
  }
  u(uid: number): UnitInst {
    const u = unit(this.s, uid);
    if (!u) throw new Error(`unit ${uid} is gone`);
    return u;
  }
  gone(uid: number): boolean { return !unit(this.s, uid); }
}
export const table = (o?: Parameters<typeof board>[0]): Table => new Table(board(o));
