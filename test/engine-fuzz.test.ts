import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../src/shared/bot.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame, defaultAction, GameError, legalActions, viewFor } from '../src/shared/engine.ts';
import type { Action, GameState, Seat } from '../src/shared/types.ts';

const lcg = (seed: number) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; };
const start = (seed: number): GameState => createGame({ seed, players: [{ name: 'A', deck: STARTER_DECKS[seed % 4] }, { name: 'B', deck: STARTER_DECKS[(seed >> 2) % 4] }] }).state;
const seatToAct = (s: GameState): Seat => (s.phase === 'mulligan' ? (s.players[0].mulliganed ? 1 : 0) : s.active);
const opened = (seed: number): GameState => ([0, 1] as const).reduce((s, seat) => applyAction(s, seat, { type: 'mulligan', cards: [] }).state, start(seed));
function freeze<T>(o: T): T {
  if (typeof o === 'object' && o !== null && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); }
  return o;
}
/** Every card and wick exists exactly once, somewhere. */
function check(s: GameState): void {
  const ids: number[] = [];
  for (const p of s.players) {
    expect(p.embers).toBeGreaterThanOrEqual(0);
    for (const n of Object.values(p.glints)) expect(n).toBeGreaterThanOrEqual(0);
    expect(p.wicks.length + p.wickDeck.length).toBe(12);
    ids.push(...[...p.deck, ...p.hand, ...p.discard, ...p.tools, ...(p.companion ? [p.companion] : [])].map((c) => c.uid));
  }
  const units = [...s.players.flatMap((p) => p.camp), ...s.sites.flatMap((x) => x.units.flat())];
  ids.push(...units.filter((u) => u.def !== 'capling').map((u) => u.uid), ...units.flatMap((u) => u.tools.map((t) => t.uid)));
  ids.push(...s.sites.flatMap((x) => (x.buried ? [x.buried.card.uid] : [])), ...s.stack.filter((i) => i.kind === 'rite').map((i) => i.source!));
  expect(new Set(ids).size).toBe(ids.length);
  expect(ids.length).toBe(80);
  for (const x of s.sites) if (!s.standoff && !s.standoffs.length) expect(x.units[0].length && x.units[1].length).toBe(0);
}

describe('hostile input', () => {
  it('throws GameError and nothing else', () => {
    const s = freeze(opened(2));
    const bad: unknown[] = [null, 1, 'pass', [], {}, { type: 'x' }, { type: '__proto__' }, { type: 'play' }, { type: 'play', card: -1 }, { type: 'play', card: 1e99 }, { type: 'play', card: 5, place: 2 },
      { type: 'play', card: 5, targets: 'x' }, { type: 'play', card: 5, targets: [{ kind: 'unit' }] }, { type: 'move', units: [], to: 0 }, { type: 'move', units: [1, 1], to: 0 }, { type: 'move', units: [99999], to: 'camp' },
      { type: 'wick', wick: 1, give: 'gold' }, { type: 'bury', card: 1, site: 0, pay: 'wayfarer' }, { type: 'choose', target: null }, { type: 'assign', order: [1] }, { type: 'pass' }, { type: 'fit', tool: 1, unit: 1 }, { type: 'mulligan', cards: [] }];
    for (const a of bad) for (const seat of [0, 1] as const) expect(() => applyAction(s, seat, a as Action), JSON.stringify(a)).toThrow(GameError);
    expect(() => applyAction(s, 2 as Seat, { type: 'pass' })).toThrow(GameError);
  });
});

describe('random games', () => {
  it('every offered action is legal, inputs stay untouched, nothing is lost, and games end', () => {
    for (let seed = 1; seed <= 40; seed++) {
      const rand = lcg(seed);
      let s = freeze(opened(seed)), n = 0;
      for (; s.phase !== 'over' && n < 5000; n++) {
        const l = legalActions(viewFor(s, s.active));
        expect(l.length).toBeGreaterThan(0);
        expect(legalActions(viewFor(s, s.active === 0 ? 1 : 0))).toEqual([]);
        s = freeze(applyAction(s, s.active, l[Math.floor(rand() * l.length)]).state);
        check(s);
      }
      expect(s.phase).toBe('over');
    }
  });
  it('the timeout answer is always legal', () => {
    let s = start(11);
    for (let n = 0; s.phase !== 'over' && n < 400; n++) { const seat = seatToAct(s); s = applyAction(s, seat, defaultAction(s, seat), { auto: true }).state; }
    expect(s.phase).toBe('over'); // two idle players deck themselves
  });
});

describe('bot', () => {
  const duel = (seed: number, levels: ['easy' | 'normal', 'easy' | 'normal']): GameState => {
    const rand = lcg(seed);
    let s = start(seed);
    for (let n = 0; s.phase !== 'over'; n++) {
      if (n > 3000) throw new Error(`game ${seed} does not end`);
      const seat = seatToAct(s);
      s = applyAction(s, seat, chooseBotAction(viewFor(s, seat), rand, levels[seat])).state;
    }
    return s;
  };
  it('normal beats easy clearly', () => {
    let won = 0;
    for (let seed = 1; seed <= 40; seed++) { const seat = (seed % 2) as Seat; if (duel(seed, seat === 0 ? ['normal', 'easy'] : ['easy', 'normal']).winner === seat) won++; }
    expect(won).toBeGreaterThan(25);
  }, 60_000);
});
