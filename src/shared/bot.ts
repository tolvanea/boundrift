/** Computer opponent. Plays only from its PlayerView, trying each action through the real rules. */
import { CARD } from './cards.ts';
import { other, PLACES } from './core.ts';
import { imagine, legalActions, powerOf, stateFromView, strikeTotal, unitsAt } from './engine.ts';
import { RULES } from './rules.ts';
import type { Action, GameState, PlayerView, Seat } from './types.ts';

/** Lets everything that is waiting happen, with nobody answering, so an action is judged by its result. */
function settle(s: GameState): GameState {
  for (let i = 0; i < 60 && s.phase === 'day' && (s.stack.length || s.standoff || s.pending); i++) {
    const own = s.pending ? pickPending(s) : ({ type: 'pass' } as Action);
    s = imagine(s, s.active, own);
  }
  return s;
}
/** Quick answer to a pending choice inside a forecast: hit the strongest enemy, help the strongest ally. */
function pickPending(s: GameState): Action {
  const seat = s.active, l = legalActions({ ...viewOf(s, seat) });
  if (l.length < 2 || l[0].type !== 'choose') return l[0];
  const worth = (a: Action): number => {
    if (a.type !== 'choose' || a.target?.kind !== 'unit') return 0;
    const uid = a.target.uid;
    for (const p of PLACES) for (const x of [0, 1] as const) for (const u of unitsAt(s, x, p)) if (u.uid === uid) return powerOf(s, u, p) + (p === 'camp' ? 0 : 2);
    return 0;
  };
  return l.reduce((a, b) => (worth(b) > worth(a) ? b : a));
}
/** The forecast already holds only known facts, so its own seats can be read directly. */
function viewOf(s: GameState, seat: Seat): PlayerView {
  const { players, sites, rng: _r, nextUid: _n, ...rest } = s, m = players[seat], f = players[other(seat)];
  return { ...rest, seat, sites, me: { ...m, deckCount: m.deck.length, wickDeckCount: m.wickDeck.length }, foe: { ...f, handCount: f.hand.length, deckCount: f.deck.length, wickDeckCount: f.wickDeck.length } };
}

function side(s: GameState, seat: Seat): number {
  const p = s.players[seat], foe = other(seat);
  let v = 1.6 * Math.min(p.hand.length, 8) + 0.9 * p.wicks.length + 0.25 * p.wicks.filter((w) => !w.spent).length + 0.35 * Math.min(p.lore, 8);
  for (const place of PLACES) for (const u of unitsAt(s, seat, place)) {
    v += 1.1 + powerOf(s, u, place) - 0.6 * u.tempPower - (u.dazed ? 0.3 : 0) + (u.spent ? 0 : 0.35) + 0.9 * u.tools.length;
    for (const k of Object.keys(u.keywords)) v += ['bury', 'eager', 'omen', 'deft', 'pounce', 'singular'].includes(k) ? 0 : 0.3;
  }
  v += 1.2 * p.tools.length;
  for (const i of [0, 1] as const) {
    const x = s.sites[i];
    if (x.buried?.seat === seat) v += 1.5;
    if (x.holder !== seat) continue;
    // a held cairn pays at the next dawn if it survives what the other side can send
    const guard = strikeTotal(s, seat, i);
    let threat = 0;
    for (const place of PLACES) if (place !== i) for (const u of unitsAt(s, foe, place)) if (place === 'camp' || u.keywords.roam) threat += powerOf(s, u, place);
    v += 3 + 3 * Math.tanh((guard - threat) / 4);
  }
  return v;
}
function score(s: GameState, seat: Seat): number {
  if (s.phase === 'over') return s.winner === seat ? 10_000 : -10_000;
  const mine = s.players[seat].light, theirs = s.players[other(seat)].light;
  const weight = (n: number): number => 5 * n + (n >= RULES.lightToWin - 2 ? 4 * (n - RULES.lightToWin + 3) : 0);
  return side(s, seat) - side(s, other(seat)) + weight(mine) - weight(theirs);
}

function mulligan(view: PlayerView): Action {
  const cards = view.me.hand.filter((c) => CARD[c.def].cost >= 5).sort((a, b) => CARD[b.def].cost - CARD[a.def].cost).slice(0, RULES.mulliganMax);
  return { type: 'mulligan', cards: cards.map((c) => c.uid) };
}
/** Choices about unseen or unvalued cards, where trying the action out tells nothing. */
function quiet(view: PlayerView): Action | null {
  const q = view.pending, wicks = view.me.wicks.length, dear = (def: string): boolean => CARD[def].cost > wicks + 2;
  if (view.active !== view.seat) return null;
  if (q?.kind === 'omen') return { type: 'answer', yes: !!q.card && (dear(q.card.def) || (wicks >= 7 && CARD[q.card.def].cost <= 1)) };
  if (q?.kind !== 'discard') return null;
  const hand = view.me.hand.slice().sort((a, b) => CARD[a.def].cost - CARD[b.def].cost), top = hand[hand.length - 1];
  return { type: 'discard', card: (dear(top.def) ? top : hand[0]).uid };
}
const keyOf = (view: PlayerView, a: Action): string => {
  const def = 'card' in a ? view.me.hand.find((c) => c.uid === a.card)?.def : undefined; // copies of a card need judging once
  return JSON.stringify(def ? { ...a, card: def } : a);
};

export function chooseBotAction(view: PlayerView, rand: () => number, level: 'easy' | 'normal'): Action {
  if (view.phase === 'mulligan') return level === 'easy' ? { type: 'mulligan', cards: [] } : mulligan(view);
  const actions = legalActions(view), seat = view.seat;
  if (level === 'normal') { const a = quiet(view); if (a) return a; }
  if (actions.length < 2) return actions[0] ?? { type: 'pass' };
  if (level === 'easy' && rand() < 0.25) return actions[Math.floor(rand() * actions.length)];
  const s = stateFromView(view), noise = level === 'easy' ? 6 : 0.05, seen = new Set<string>();
  // waiting is judged by what happens if nobody adds anything
  const rest = score(view.stack.length || view.standoff ? settle(s) : s, seat);
  let best = actions[actions.length - 1], top = -Infinity;
  for (const a of actions) {
    const key = keyOf(view, a);
    if (seen.has(key)) continue;
    seen.add(key);
    const idle = a.type === 'endTurn' || a.type === 'pass';
    const v = (idle ? rest + 0.4 : score(settle(imagine(s, seat, a)), seat)) + (rand() - 0.5) * noise;
    if (v > top) { top = v; best = a; }
  }
  return best;
}
