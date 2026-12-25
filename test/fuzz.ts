import { expect } from 'vitest';
import { CARD, CARDS } from '../src/shared/cards.ts';
import { cardFits, legalOrdersFor, STARTER_DECKS, validateDeck } from '../src/shared/decks.ts';
import { applyAction, createGame } from '../src/shared/engine.ts';
import type { Deck, GameState, Seat } from '../src/shared/types.ts';

export const lcg = (seed: number) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; };
export const start = (seed: number): GameState => createGame({ seed, players: [{ name: 'A', deck: STARTER_DECKS[seed % STARTER_DECKS.length] }, { name: 'B', deck: STARTER_DECKS[(seed >> 2) % STARTER_DECKS.length] }] }).state;
export const seatToAct = (s: GameState): Seat => (s.phase === 'mulligan' ? (s.players[0].mulliganed ? 1 : 0) : s.active);
export const opened = (seed: number): GameState => ([0, 1] as const).reduce((s, seat) => applyAction(s, seat, { type: 'mulligan', cards: [] }).state, start(seed));
/** A legal deck of random cards for one warden. */
export function randomDeck(rand: () => number, i: number): Deck {
  const base = STARTER_DECKS[i], cards: string[] = [], legal = legalOrdersFor(base.warden);
  const pool = CARDS.filter(c => !c.token && cardFits(c, legal) && (!c.keepsakeOf || c.keepsakeOf === base.warden));
  while (cards.length < 39) {
    const def = pool[Math.floor(rand() * pool.length)];
    const copies = cards.filter(x => CARD[x].name === def.name).length + (CARD[base.companion].name === def.name ? 1 : 0);
    if (copies >= 3 || (def.keywords?.singular && copies) || cards.filter(x => CARD[x].keepsakeOf).length + (def.keepsakeOf ? 1 : 0) > 3) continue;
    cards.push(def.id);
  }
  const pals = CARDS.filter((c) => c.companionOf === base.warden).map((c) => c.id).filter((c) => cards.filter((x) => x === c).length < 3);
  const deck = { ...base, companion: pals[Math.floor(rand() * pals.length)] ?? base.companion, cards };
  return validateDeck(deck).ok ? deck : { ...deck, companion: base.companion };
}
export function freeze<T>(o: T): T {
  if (typeof o === 'object' && o !== null && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); }
  return o;
}
/** Every card and wick exists exactly once, somewhere. */
export function check(s: GameState): void {
  const ids: number[] = [];
  for (const p of s.players) {
    expect(p.embers).toBeGreaterThanOrEqual(0);
    for (const n of [...Object.values(p.glints), ...Object.values(p.spellPower)]) expect(n).toBeGreaterThanOrEqual(0);
    expect(p.wicks.length + p.wickDeck.length).toBe(12);
    ids.push(...[...p.deck, ...p.hand, ...p.discard, ...p.lost, ...p.tools, ...(p.companion ? [p.companion] : [])].map((c) => c.uid));
  }
  const units = [...s.players.flatMap((p) => p.camp), ...s.sites.flatMap((x) => x.units.flat())];
  ids.push(...units.filter((u) => u.def !== 'capling' && u.def !== 'recruit-token').map((u) => u.uid), ...units.flatMap((u) => u.tools.map((t) => t.uid)));
  ids.push(...s.sites.flatMap((x) => (x.buried ? [x.buried.card.uid] : [])), ...s.stack.filter((i) => i.kind === 'rite').map((i) => i.source!));
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(80);
  for (const x of s.sites) if (!s.standoff && !s.standoffs.length && !s.stack.length && !s.pending) expect(x.units[0].length && x.units[1].length).toBe(0);
}
