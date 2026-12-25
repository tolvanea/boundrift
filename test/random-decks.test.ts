import { describe, expect, it } from 'vitest';
import { CARDS } from '../src/shared/cards.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame, legalActions, viewFor } from '../src/shared/engine.ts';
import { check, freeze, lcg, randomDeck } from './fuzz.ts';

describe('random decks', () => {
  it('stay legal, lose no card, end, and between them play every card', () => {
    const seen = new Set<string>(), kinds = new Set<string>();
    for (let seed = 1; seed <= 70; seed++) {
      const rand = lcg(seed * 31);
      let s = createGame({ seed, players: [{ name: 'A', deck: randomDeck(rand, seed % STARTER_DECKS.length) }, { name: 'B', deck: randomDeck(rand, (seed >> 2) % STARTER_DECKS.length) }] }).state;
      for (const seat of [0, 1] as const) s = applyAction(s, seat, { type: 'mulligan', cards: [] }).state;
      for (let n = 0; s.phase !== 'over'; n++) {
        if (n > 5000) throw new Error(`game ${seed} does not end`);
        const l = legalActions(viewFor(s, s.active));
        if (s.pending) kinds.add(s.pending.kind);
        const r = applyAction(freeze(s), s.active, l[Math.floor(rand() * l.length)]);
        for (const e of r.events) if (e.t === 'play') seen.add(e.def);
        s = r.state;
        check(s);
      }
    }
    expect(CARDS.filter((c) => !c.token && !seen.has(c.id)).map((c) => c.id)).toEqual([]);
    expect([...kinds].sort()).toEqual(['assign', 'discard', 'may', 'omen', 'order', 'target']);
  }, 60_000);
});
