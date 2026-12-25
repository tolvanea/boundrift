/** Computer opponent. Plays only from its PlayerView, trying each action through the real rules. */
import { CARD } from './cards.ts';
import { effectivePower, imagine, imagineDusk, legalActions, lightValue, stateFromView } from './engine.ts';
import { RULES } from './rules.ts';
import type { Action, GameState, PlayerView, Seat } from './types.ts';

const SITES3 = [0, 1, 2] as const;
const KEYWORD_VALUE = { guard: 0.4, swift: 0.6, ward: 1.2, pierce: 0.4, regrow: 0.8 } as const;

/** Worth of a seat's position once dusk has been played out in `after`. */
function side(after: GameState, seat: Seat): number {
  const p = after.players[seat], roundsLeft = RULES.lastRound - after.round;
  const future = Math.min(1, roundsLeft / 4);
  let v = 0;
  for (const site of SITES3) for (const u of after.sites[site].units[seat]) {
    v += future * (0.55 * Math.max(0, u.power) + 0.4 * u.health + 0.05 * u.maxHealth);
    for (const k of u.keywords) v += future * KEYWORD_VALUE[k];
  }
  v += Math.min(1, roundsLeft / 2) * (1.5 * Math.min(p.hand.length, 7) + 0.7 * Math.min(p.embers, RULES.emberCarry));
  return v;
}

function score(s: GameState, seat: Seat): number {
  const foe: Seat = seat === 0 ? 1 : 0;
  const after = imagineDusk(s);
  const mine = after.players[seat].light, theirs = after.players[foe].light;
  let v = side(after, seat) - side(after, foe);
  // light is worth more late: fewer rounds remain to win it back
  v += (mine - theirs) * (1.8 + 0.25 * s.round);
  for (const site of SITES3) {
    // a narrow lead is easily undone by the next enemy action
    const sum = (x: Seat): number => after.sites[site].units[x].reduce((n, u) => n + effectivePower(u), 0);
    v += lightValue(s.round) * 1.2 * Math.tanh((sum(seat) - sum(foe)) / 4);
  }
  if (after.round >= RULES.lastRound || Math.max(mine, theirs) >= RULES.lightToWin) v += mine > theirs ? 1000 : mine < theirs ? -1000 : 0;
  else v += 6 * (Math.max(0, mine - 11) - Math.max(0, theirs - 11)) / 4;
  return v;
}

function mulligan(view: PlayerView): Action {
  const seen = new Set<string>();
  const cards = view.me.hand.filter((c) => {
    const d = CARD[c.def], again = seen.has(c.def);
    seen.add(c.def);
    return d.cost >= 5 || (again && d.cost >= 4) || (d.type === 'rite' && d.cost >= 4);
  });
  return { type: 'mulligan', cards: cards.map((c) => c.uid) };
}

export function chooseBotAction(view: PlayerView, rand: () => number, level: 'easy' | 'normal'): Action {
  if (view.phase === 'mulligan') return level === 'easy' ? { type: 'mulligan', cards: [] } : mulligan(view);
  const actions = legalActions(view);
  if (actions.length < 2) return { type: 'pass' };
  if (level === 'easy' && rand() < 0.2) return actions[Math.floor(rand() * actions.length)];
  const s = stateFromView(view), noise = level === 'easy' ? 10 : 0.05;
  const seen = new Set<string>(); // two copies of a card need judging once
  let best: Action = { type: 'pass' }, top = -Infinity;
  for (const a of actions) {
    if (a.type === 'play') {
      const def = view.me.hand.find((c) => c.uid === a.card)!.def;
      const key = `${def}|${a.site}|${a.target ? (a.target.kind === 'unit' ? a.target.uid : `s${a.target.site}`) : ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
    }
    // passing keeps the option to answer, but only while the foe has not passed too
    const v = score(imagine(s, view.seat, a), view.seat) + (rand() - 0.5) * noise + (a.type === 'pass' && view.passes === 0 ? 0.3 : 0);
    if (v > top) { top = v; best = a; }
  }
  return best;
}
