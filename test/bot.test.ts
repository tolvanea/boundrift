import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../src/shared/bot.ts';
import { applyAction, viewFor } from '../src/shared/engine.ts';
import type { GameState, Seat } from '../src/shared/types.ts';
import { lcg, seatToAct, start } from './fuzz.ts';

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
    for (let seed = 1; seed <= 100; seed++) { const seat = (seed % 2) as Seat; if (duel(seed, seat === 0 ? ['normal', 'easy'] : ['easy', 'normal']).winner === seat) won++; }
    expect(won).toBeGreaterThan(65);
  }, 60_000);
});
