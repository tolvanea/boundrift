import { describe, expect, it } from 'vitest';
import { applyAction, defaultAction, GameError, legalActions, viewFor } from '../src/shared/engine.ts';
import type { Action, Seat } from '../src/shared/types.ts';
import { check, freeze, lcg, opened, seatToAct, start } from './fuzz.ts';

describe('hostile input', () => {
  it('throws GameError and nothing else', () => {
    const s = freeze(opened(2));
    const bad: unknown[] = [null, 1, 'pass', [], {}, { type: 'x' }, { type: '__proto__' }, { type: 'play' }, { type: 'play', card: -1 }, { type: 'play', card: 1e99 }, { type: 'play', card: 5, place: 2 },
      { type: 'play', card: 5, targets: 'x' }, { type: 'play', card: 5, targets: [{ kind: 'unit' }] }, { type: 'move', units: [], to: 0 }, { type: 'move', units: [1, 1], to: 0 }, { type: 'move', units: [99999], to: 'camp' },
      { type: 'wick', wick: 1, give: 'gold' }, { type: 'bury', card: 1, site: 0, pay: 'wayfarer' }, { type: 'choose', target: null }, { type: 'assign', order: [1] }, { type: 'pass' }, { type: 'fit', tool: 1, unit: 1 }, { type: 'mulligan', cards: [] },
      { type: 'answer', yes: 1 }, { type: 'answer', yes: true }, { type: 'order', items: [1] }, { type: 'discard', card: 1 }, { type: 'split', amounts: [-1] }, { type: 'split', amounts: [3] }, { type: 'stir', unit: 1 },
      { type: 'play', card: 5, mode: -1 }, { type: 'play', card: 5, again: 1 }, { type: 'play', card: 5, targets: Array(9).fill({ kind: 'unit', uid: 1 }) }];
    for (const a of bad) for (const seat of [0, 1] as const) expect(() => applyAction(s, seat, a as Action), JSON.stringify(a)).toThrow(GameError);
    expect(() => applyAction(s, 2 as Seat, { type: 'pass' })).toThrow(GameError);
  });
});

describe('random games', () => {
  // four parts, so that each stays well inside the time limit of one test
  it.each([1, 11, 21, 31])('every offered action is legal, inputs stay untouched, nothing is lost, and games end (10 games from seed %i)', (from) => {
    for (let seed = from; seed < from + 10; seed++) {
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
