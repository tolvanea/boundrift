import { expect } from 'vitest';
import { CARDS } from '../src/shared/cards.ts';
import { STARTER_DECKS, validateDeck } from '../src/shared/decks.ts';
import { applyAction, createGame } from '../src/shared/engine.ts';
import type { Deck, GameState, Seat } from '../src/shared/types.ts';

export const lcg = (seed: number) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; };
export const start = (seed: number): GameState => createGame({ seed, players: [{ name: 'A', deck: STARTER_DECKS[seed % 4] }, { name: 'B', deck: STARTER_DECKS[(seed >> 2) % 4] }] }).state;
export const seatToAct = (s: GameState): Seat => (s.phase === 'mulligan' ? (s.players[0].mulliganed ? 1 : 0) : s.active);
export const opened = (seed: number): GameState => ([0, 1] as const).reduce((s, seat) => applyAction(s, seat, { type: 'mulligan', cards: [] }).state, start(seed));
/** A legal deck of random cards for one warden. */
export function randomDeck(rand: () => number, i: number): Deck {
  const base = STARTER_DECKS[i], cards: string[] = [];
  while (cards.length < 39) { const c = CARDS[Math.floor(rand() * CARDS.length)].id; if (cards.length === 38 ? validateDeck({ ...base, cards: [...cards, c] }).ok : fits(base, [...cards, c])) cards.push(c); }
  const pals = CARDS.filter((c) => c.companionOf === base.warden).map((c) => c.id).filter((c) => cards.filter((x) => x === c).length < 3);
  const deck = { ...base, companion: pals[Math.floor(rand() * pals.length)] ?? base.companion, cards };
  return validateDeck(deck).ok ? deck : { ...deck, companion: base.companion };
}
/** Same checks as a full deck, with neutral filler. */
const FILL = ['lamp-oil-seller', 'causeway-dog', 'map-mender', 'tollgate-twins', 'long-stick-drover', 'cairn-mason', 'peat-ox', 'walking-milestone', 'good-thick-coat', 'storm-lantern', 'road-tinker', 'tramping-scholar', 'pocket-knife'];
function fits(base: Deck, cards: string[]): boolean {
  const full = cards.slice();
  for (const f of FILL) while (full.length < 39 && full.filter((x) => x === f).length < 3) full.push(f);
  return validateDeck({ ...base, cards: full }).ok;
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
    for (const n of Object.values(p.glints)) expect(n).toBeGreaterThanOrEqual(0);
    expect(p.wicks.length + p.wickDeck.length).toBe(12);
    ids.push(...[...p.deck, ...p.hand, ...p.discard, ...p.lost, ...p.tools, ...(p.companion ? [p.companion] : [])].map((c) => c.uid));
  }
  const units = [...s.players.flatMap((p) => p.camp), ...s.sites.flatMap((x) => x.units.flat())];
  ids.push(...units.filter((u) => u.def !== 'capling').map((u) => u.uid), ...units.flatMap((u) => u.tools.map((t) => t.uid)));
  ids.push(...s.sites.flatMap((x) => (x.buried ? [x.buried.card.uid] : [])), ...s.stack.filter((i) => i.kind === 'rite').map((i) => i.source!));
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(80);
  for (const x of s.sites) if (!s.standoff && !s.standoffs.length && !s.stack.length && !s.pending) expect(x.units[0].length && x.units[1].length).toBe(0);
}
