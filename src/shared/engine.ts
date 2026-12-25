/** Public rules engine API (see api.md). Pure and deterministic: input states are never mutated. */
import { CARD } from './cards.ts';
import {
  assignable, canPay, cloneState, copySite, defaultOrder, findUnit, Game, keywordOf, other, PLACES, powerOf, SITES2, specOf, strikeTotal, targetsFor, toFell, unitsAt, waryCost, type Price, type Source,
} from './core.ts';
import { validateDeck, WICK_ORDERS } from './decks.ts';
import { FX, SITE_FX, WARDEN_FX } from './effects.ts';
import { RULES } from './rules.ts';
import type { Action, CardInst, Deck, GameEvent, GameState, Place, PlayerState, PlayerView, Seat, SiteIndex, SiteState, Speed, Target, WickOrder } from './types.ts';
import { WARDEN } from './wardens.ts';

export { findUnit, keywordOf, powerOf, strikeTotal, toFell, unitsAt };

export class GameError extends Error {
  constructor(message: string) { super(message); this.name = 'GameError'; }
}
const fail = (message: string): never => { throw new GameError(message); };
type Result = { state: GameState; events: GameEvent[] };

// ---------------------------------------------------------------- setup
export function createGame(o: { seed: number; first?: Seat; players: [{ name: string; deck: Deck }, { name: string; deck: Deck }] }): Result {
  let nextUid = 1;
  const pools: string[][] = [];
  const player = (p: { name: string; deck: Deck }): PlayerState => {
    const v = validateDeck(p.deck);
    if (!v.ok) throw new GameError(v.error);
    const d = v.deck;
    pools.push(d.sites);
    return {
      name: String(p.name).slice(0, RULES.maxPlayerName), warden: d.warden, wardenSpent: false, companion: { uid: nextUid++, def: d.companion },
      deck: d.cards.map((def) => ({ uid: nextUid++, def })), hand: [], discard: [],
      wickDeck: WICK_ORDERS.flatMap((order) => Array.from({ length: d.wicks[order] ?? 0 }, () => ({ uid: nextUid++, order, spent: false }))), wicks: [],
      camp: [], tools: [], embers: 0, glints: { kiln: 0, moss: 0, tide: 0, hush: 0 }, light: 0, mulliganed: false, played: 0, once: [],
    };
  };
  const players: [PlayerState, PlayerState] = [player(o.players[0]), player(o.players[1])];
  const site = (def: string): SiteState => ({ def, holder: null, units: [[], []], buried: null, scored: [false, false] });
  const g = new Game({
    phase: 'mulligan', step: 'day', turn: 0, turnSeat: 0, first: 0, active: 0, passes: 0, stack: [], pending: null, standoff: null, standoffs: [], assigned: [null, null],
    players, sites: [site(''), site('')], winner: null, endReason: null, rng: (Number.isFinite(o.seed) ? Math.floor(o.seed) : 0) >>> 0, nextUid,
  });
  const coin: Seat = g.random() < 0.5 ? 0 : 1;
  g.s.first = g.s.turnSeat = g.s.active = o.first === 0 || o.first === 1 ? o.first : coin;
  for (const i of SITES2) g.s.sites[i].def = pools[i][Math.floor(g.random() * pools[i].length)];
  for (const p of players) { g.shuffle(p.deck); g.shuffle(p.wickDeck); }
  g.draw(0, RULES.openingHand);
  g.draw(1, RULES.openingHand);
  return { state: g.s, events: g.events };
}

// ---------------------------------------------------------------- reading untrusted actions
const isUid = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;
const isSite = (v: unknown): v is SiteIndex => v === 0 || v === 1;
const isPlace = (v: unknown): v is Place => v === 'camp' || isSite(v);
const own = (o: object, k: string): unknown => (Object.hasOwn(o, k) ? (o as Record<string, unknown>)[k] : undefined);

function parseTarget(t: unknown): Target {
  if (typeof t !== 'object' || t === null) return fail('Malformed target.');
  const kind = own(t, 'kind'), uid = own(t, 'uid'), site = own(t, 'site'), id = own(t, 'id');
  if (kind === 'unit' && isUid(uid)) return { kind, uid };
  if (kind === 'site' && isSite(site)) return { kind, site };
  if (kind === 'item' && isUid(id)) return { kind, id };
  return fail('Malformed target.');
}
function parseUids(v: unknown, max: number): number[] {
  if (!Array.isArray(v) || v.length > max) return fail('Malformed list.');
  const out: number[] = [];
  for (let i = 0; i < v.length; i++) {
    const c: unknown = v[i];
    if (!isUid(c) || out.includes(c)) return fail('Malformed list.');
    out.push(c);
  }
  return out;
}
/** Rebuilds an untrusted value as a clean Action, reading own properties only. */
export function parseAction(raw: unknown): Action {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('Malformed action.');
  const get = (k: string): unknown => own(raw, k);
  const uid = (k: string): number => { const v = get(k); return isUid(v) ? v : fail('Malformed action.'); };
  const targets = (): { targets?: Target[] } => {
    const l = get('targets');
    if (l === undefined) return {};
    return Array.isArray(l) && l.length <= 1 ? { targets: l.length ? [parseTarget(l[0])] : [] } : fail('Malformed target.');
  };
  const type = get('type');
  switch (type) {
    case 'pass': case 'endTurn': case 'concede': return { type };
    case 'mulligan': return { type, cards: parseUids(get('cards'), RULES.mulliganMax) };
    case 'assign': return { type, order: parseUids(get('order'), 200) };
    case 'power': return { type, ...targets() };
    case 'fit': return { type, tool: uid('tool'), unit: uid('unit') };
    case 'choose': return { type, target: get('target') === null ? null : parseTarget(get('target')) };
    case 'wick': {
      const give = get('give');
      return give === 'ember' || give === 'glint' ? { type, wick: uid('wick'), give } : fail('Malformed action.');
    }
    case 'bury': {
      const site = get('site'), pay = get('pay');
      return isSite(site) && WICK_ORDERS.includes(pay as WickOrder) ? { type, card: uid('card'), site, pay: pay as WickOrder } : fail('Malformed action.');
    }
    case 'move': {
      const to = get('to'), units = parseUids(get('units'), 200);
      return isPlace(to) && units.length ? { type, units, to } : fail('Malformed move.');
    }
    case 'play': {
      const place = get('place'), eager = get('eager');
      if ((place !== undefined && !isPlace(place)) || (eager !== undefined && typeof eager !== 'boolean')) return fail('Malformed play.');
      return { type, card: uid('card'), ...(place === undefined ? {} : { place }), ...targets(), ...(eager ? { eager } : {}) };
    }
    default: return fail('Unknown action.');
  }
}

// ---------------------------------------------------------------- legality
const NOT_YOURS = 'It is not your turn to act.';
/** Why `seat` cannot act at this speed now; null when it can. */
function timing(s: GameState, seat: Seat, speed: Speed): string | null {
  if (s.phase !== 'day') return s.phase === 'over' ? 'The game is over.' : 'Finish the opening hands first.';
  if (s.active !== seat) return NOT_YOURS;
  if (s.pending) return 'Make your choice first.';
  if (s.stack.length) return speed === 'instant' ? null : 'Only instant cards can answer.';
  if (s.standoff) return speed === 'plain' ? 'Only quick and instant cards work in a standoff.' : null;
  return s.step === 'day' && s.turnSeat === seat ? null : NOT_YOURS;
}
interface Found { card: CardInst; from: 'hand' | 'companion' | 'buried'; site?: SiteIndex }
function findCard(s: GameState, seat: Seat, uid: number): Found | null {
  const p = s.players[seat], card = p.hand.find((c) => c.uid === uid);
  if (card) return { card, from: 'hand' };
  if (p.companion?.uid === uid) return { card: p.companion, from: 'companion' };
  for (const site of SITES2) { const b = s.sites[site].buried; if (b?.seat === seat && b.card.uid === uid) return { card: b.card, from: 'buried', site }; }
  return null;
}
const markOrder = (def: string): WickOrder | null => { const o = CARD[def].order; return o === 'wayfarer' ? null : o; };
function priceOf(f: Found, eager: boolean, wary: number): Price {
  const d = CARD[f.card.def], order = markOrder(d.id), free = f.from === 'buried';
  const extra = eager ? RULES.eagerGlints : 0;
  return { embers: (free ? 0 : d.cost) + (eager ? RULES.eagerEmbers : 0), marks: (free ? 0 : d.marks) + (order ? extra : 0), order, any: wary + (order ? 0 : extra) };
}
/** Problem with starting to play a card, before looking at places, targets and price. */
function startProblem(s: GameState, seat: Seat, f: Found): string | null {
  const b = f.from === 'buried' ? s.sites[f.site!].buried! : null;
  if (b && b.turn >= s.turn) return 'It was buried this turn. It is ready from the next turn.';
  return timing(s, seat, b ? 'instant' : CARD[f.card.def].speed);
}
const placesFor = (s: GameState, seat: Seat, f: Found): Place[] => {
  const type = CARD[f.card.def].type;
  if (type === 'rite') return [];
  if (f.from === 'buried') return [f.site!];
  return type === 'tool' ? ['camp'] : PLACES.filter((p) => p === 'camp' || s.sites[p].holder === seat);
};
const riteSource = (seat: Seat, f: Found): Source => ({ id: 0, seat, kind: 'rite', def: f.card.def, source: f.card.uid, ...(f.from === 'buried' ? { onlyAt: f.site } : {}) });
const powerSource = (s: GameState, seat: Seat): Source => ({ id: 0, seat, kind: 'power', def: s.players[seat].warden, source: null });
const same = (a: Target, b: Target): boolean => JSON.stringify(a) === JSON.stringify(b);
const NO_EMBERS = 'You cannot pay for that.';

/** Why these units cannot move there together; null when they can. */
export function moveProblem(s: GameState, seat: Seat, uids: number[], to: Place): string | null {
  const bad = timing(s, seat, 'plain');
  if (bad) return bad;
  for (const uid of uids) {
    const f = findUnit(s, uid);
    if (!f || f.unit.owner !== seat) return 'That is not your unit.';
    if (f.place === to) return 'It is already there.';
    if (f.unit.spent) return 'It is spent. It wakes on your next turn.';
    if (f.place !== 'camp' && to !== 'camp' && !keywordOf(s, f.unit, f.place, 'roam')) return 'Only units with roam move from cairn to cairn.';
  }
  return null;
}
function checkTarget(legal: Target[], given: Target[] | undefined, needed: boolean): void {
  if (!needed) { if (given?.length) fail('This needs no target.'); return; }
  if (!given?.length) fail(legal.length ? 'Choose a target.' : 'There is no legal target.');
  if (!legal.some((t) => same(t, given![0]))) fail('That is not a legal target.');
}

// ---------------------------------------------------------------- actions
export function applyAction(state: GameState, seat: Seat, action: Action, opts?: { auto?: boolean }): Result {
  if (seat !== 0 && seat !== 1) fail('No such seat.');
  const a = parseAction(action);
  if (state.phase === 'over') fail('The game is over.');
  if (a.type === 'concede') return forfeit(state, seat, 'concede');
  const g = new Game(cloneState(state));
  if (a.type === 'mulligan') doMulligan(g, seat, a.cards);
  else {
    perform(g, seat, a, opts?.auto === true);
    g.advance();
  }
  return { state: g.s, events: g.events };
}

function doMulligan(g: Game, seat: Seat, uids: number[]): void {
  const p = g.s.players[seat];
  if (g.s.phase !== 'mulligan') fail('The opening hands are settled.');
  if (p.mulliganed) fail('You have already chosen your opening hand.');
  const back = p.hand.filter((c) => uids.includes(c.uid));
  if (back.length !== uids.length) fail('Those cards are not in your hand.');
  p.hand = p.hand.filter((c) => !uids.includes(c.uid));
  g.draw(seat, back.length);
  g.shuffle(back);
  p.deck.push(...back);
  p.mulliganed = true;
  if (g.s.players[0].mulliganed && g.s.players[1].mulliganed) {
    g.startTurn(g.s.first);
    g.advance();
  }
}

type Move = Exclude<Action, { type: 'mulligan' | 'concede' }>;
/** Checks fully before changing anything, then does one action. The caller runs the turn machine afterwards. */
function perform(g: Game, seat: Seat, a: Move, auto = false): void {
  const s = g.s, p = s.players[seat], ok = (problem: string | null): void => { if (problem) fail(problem); };
  if (s.phase !== 'day') fail('Finish the opening hands first.');
  if (s.active !== seat) fail(NOT_YOURS);
  switch (a.type) {
    case 'choose': {
      if (s.pending?.kind !== 'target') return fail('There is nothing to choose.');
      const id = s.pending.item, item = s.stack.find((i) => i.id === id)!, legal = targetsFor(s, item, item.needs!);
      const price = (t: Target): Price => ({ embers: 0, marks: 0, order: null, any: waryCost(s, seat, [t]) });
      if (!a.target) return fail('Choose a target.');
      if (!legal.some((t) => same(t, a.target!))) fail('That is not a legal target.');
      if (!canPay(p, price(a.target))) fail(NO_EMBERS);
      g.pay(seat, price(a.target));
      item.targets = [a.target];
      delete item.needs;
      s.pending = null; s.passes = 0; s.active = s.stack[s.stack.length - 1].seat;
      return;
    }
    case 'assign': {
      if (s.pending?.kind !== 'assign') return fail('There is no damage to divide.');
      if (!assignable(s, other(seat), s.pending.site, a.order)) fail('Name every enemy once: guard first, lag last.');
      s.assigned[seat] = a.order;
      s.pending = null;
      return;
    }
    case 'pass': {
      if (s.pending) fail('Make your choice first.');
      if (!s.stack.length && !s.standoff) fail('There is nothing to pass on. End your turn instead.');
      g.events.push({ t: 'pass', seat, ...(auto ? { auto: true } : {}) });
      if (s.stack.length) {
        if (++s.passes >= 2) g.resolveTop();
        else s.active = other(seat);
      } else {
        s.standoff!.passes++;
        s.standoff!.focus = other(s.standoff!.focus);
      }
      return;
    }
    case 'endTurn':
      ok(timing(s, seat, 'plain'));
      if (auto) g.events.push({ t: 'pass', seat, auto: true });
      s.step = 'dusk';
      return;
    case 'wick': {
      if (s.pending) fail('Make your choice first.');
      const w = p.wicks.find((x) => x.uid === a.wick);
      if (!w) return fail('That is not your wick.');
      if (a.give === 'ember' && w.spent) fail('That wick is spent.');
      return g.useWick(seat, w.uid, a.give);
    }
    case 'move': {
      ok(moveProblem(s, seat, a.units, a.to));
      return g.move(a.units.map((uid) => findUnit(s, uid)!.unit), a.to);
    }
    case 'bury': {
      ok(timing(s, seat, 'plain'));
      const f = findCard(s, seat, a.card), x = s.sites[a.site];
      if (!f || f.from === 'buried') return fail('That card is not in your hand.');
      if (!CARD[f.card.def].keywords?.bury) fail('Only cards with bury can be buried.');
      if (x.holder !== seat) fail('You must hold the cairn.');
      if (x.buried) fail('Something is already buried there.');
      const price: Price = { embers: 0, marks: SITE_FX[x.def]?.freeBury ? 0 : RULES.buryGlints, order: a.pay, any: 0 };
      if (!canPay(p, price)) fail(NO_EMBERS);
      g.pay(seat, price);
      removeCard(g, seat, f);
      x.buried = { seat, card: f.card, turn: s.turn };
      g.events.push({ t: 'bury', seat, uid: f.card.uid, site: a.site });
      return;
    }
    case 'power': {
      const w = WARDEN[p.warden];
      if (p.wardenSpent) fail('Your warden is spent until your next turn.');
      ok(timing(s, seat, w.power.speed));
      const src = powerSource(s, seat);
      checkTarget(targetsFor(s, src, w.power.target), a.targets, w.power.target !== 'none');
      const price: Price = { embers: w.power.cost, marks: w.power.marks, order: w.orders[0], any: waryCost(s, seat, a.targets ?? []) };
      if (!canPay(p, price)) fail(NO_EMBERS);
      g.pay(seat, price);
      p.wardenSpent = true;
      return g.push({ ...src, targets: a.targets ?? [] });
    }
    case 'fit': {
      const tool = p.tools.find((t) => t.uid === a.tool), f = findUnit(s, a.unit), fit = tool && CARD[tool.def].fit;
      ok(timing(s, seat, 'plain'));
      if (!tool) return fail('That tool is not at your camp.');
      const spend = FX[tool.def]?.spend;
      if (!f || f.unit.owner !== seat) return fail('That is not your unit.');
      if (!fit) return fail(spend ? 'That tool stays at camp.' : 'That tool cannot be fitted.');
      const price: Price = { embers: fit.cost, marks: fit.marks, order: markOrder(tool.def), any: 0 };
      if (!canPay(p, price)) fail(NO_EMBERS);
      g.pay(seat, price);
      return g.fit(seat, tool, f.unit);
    }
    case 'play': return play(g, seat, a);
  }
}
function removeCard(g: Game, seat: Seat, f: Found): void {
  const p = g.s.players[seat];
  if (f.from === 'hand') p.hand = p.hand.filter((c) => c !== f.card);
  else if (f.from === 'companion') p.companion = null;
  else g.s.sites[f.site!].buried = null;
}
function play(g: Game, seat: Seat, a: Extract<Action, { type: 'play' }>): void {
  const s = g.s, p = s.players[seat], tool = p.tools.find((t) => t.uid === a.card);
  if (tool) { // a tool at camp that is spent for its effect
    const spend = FX[tool.def]?.spend, bad = timing(s, seat, 'plain');
    if (bad || !spend) return fail(bad ?? 'That tool has nothing to do here.');
    if (tool.spent) fail('It is spent until your next turn.');
    tool.spent = true;
    g.events.push({ t: 'spend', uid: tool.uid });
    return spend(g, seat);
  }
  const f = findCard(s, seat, a.card);
  if (!f) return fail('That card is not in your hand.');
  const def = CARD[f.card.def], bad = startProblem(s, seat, f), places = placesFor(s, seat, f), rite = def.type === 'rite';
  if (bad) fail(bad);
  const place = a.place ?? (places.length === 1 ? places[0] : undefined);
  if (rite && a.place !== undefined) fail('A rite is not placed anywhere.');
  if (!rite && (place === undefined || !places.includes(place))) fail(place === undefined ? 'Choose a place.' : 'Units arrive at your camp or at a cairn you hold.');
  if (a.eager && !def.keywords?.eager) fail('It is not eager.');
  const src = riteSource(seat, f);
  checkTarget(rite ? targetsFor(s, src, def.target) : [], a.targets, rite && def.target !== 'none');
  const price = priceOf(f, a.eager === true, waryCost(s, seat, a.targets ?? []));
  if (!canPay(p, price)) fail(NO_EMBERS);
  g.pay(seat, price);
  removeCard(g, seat, f);
  g.events.push({ t: 'play', seat, def: def.id, uid: f.card.uid, from: f.from, ...(place === undefined ? {} : { place }) });
  const chorus = p.played++ > 0;
  if (rite) return g.push({ ...src, targets: a.targets ?? [] });
  if (def.type === 'tool') {
    const t = { uid: f.card.uid, def: def.id, spent: false };
    p.tools.push(t);
    g.events.push({ t: 'tool', seat, tool: { ...t }, unit: null });
  } else {
    const u = g.summon(seat, f.card, place!, a.eager === true);
    if (chorus) FX[def.id]?.chorus?.(g, u);
    g.trigger('arrive', u, place!, f.from === 'buried' ? f.site : undefined);
  }
  if (!s.stack.length) g.handOver();
}

export function forfeit(state: GameState, seat: Seat, reason: 'concede' | 'timeout'): Result {
  if (seat !== 0 && seat !== 1) fail('No such seat.');
  if (state.phase === 'over') fail('The game is over.');
  const g = new Game(cloneState(state));
  g.end(other(seat), reason);
  return { state: g.s, events: g.events };
}

// ---------------------------------------------------------------- views
const cards = (l: CardInst[]): CardInst[] => l.map((c) => ({ uid: c.uid, def: c.def }));
export function viewFor(state: GameState, seat: Seat): PlayerView {
  const { players, sites, rng: _rng, nextUid: _next, ...rest } = cloneState(state);
  const open = (p: PlayerState) => {
    const { deck, hand: _hand, wickDeck, ...pub } = p;
    return { ...pub, deckCount: deck.length, wickDeckCount: wickDeck.length };
  };
  const m = players[seat], f = players[other(seat)];
  return {
    ...rest, seat, me: { ...open(m), hand: cards(m.hand) }, foe: { ...open(f), handCount: f.hand.length },
    sites: sites.map((x) => ({ ...x, buried: x.buried && { ...x.buried, card: x.buried.seat === seat ? x.buried.card : null } })) as PlayerView['sites'],
  };
}
/** Draws are secret; everything else in the log is seen by both sides. */
export const eventsFor = (events: GameEvent[], seat: Seat): GameEvent[] =>
  events.map((e) => (e.t === 'draw' && e.seat !== seat ? { ...e, card: null } : e));

/** Stand-in for cards the viewer cannot see. Its def is unknown on purpose, so it can never be played. */
const HIDDEN: CardInst = { uid: 0, def: '?' };
/** A full state holding exactly what the viewer knows; lets legality and the bot reuse the real rules. */
export function stateFromView(v: PlayerView): GameState {
  const { seat, me, foe, sites, ...rest } = v;
  const hidden = (n: number): CardInst[] => new Array<CardInst>(n).fill(HIDDEN);
  const full = (x: PlayerView['me'] | PlayerView['foe'], hand: CardInst[]): PlayerState => ({
    name: x.name, warden: x.warden, wardenSpent: x.wardenSpent, companion: x.companion, discard: x.discard, wicks: x.wicks, camp: x.camp, tools: x.tools,
    embers: x.embers, glints: x.glints, light: x.light, mulliganed: x.mulliganed, played: x.played, once: x.once, hand, deck: hidden(x.deckCount),
    wickDeck: Array.from({ length: x.wickDeckCount }, () => ({ uid: 0, order: WARDEN[x.warden].orders[0], spent: false })),
  });
  const mine = full(me, me.hand), theirs = full(foe, hidden(foe.handCount));
  return cloneState({
    ...rest, players: seat === 0 ? [mine, theirs] : [theirs, mine], rng: 0, nextUid: 1_000_000,
    sites: sites.map((x) => copySite({ ...x, buried: x.buried && { ...x.buried, card: x.buried.card ?? HIDDEN } })) as GameState['sites'],
  });
}

/** Legal actions, except concede, mulligan and manual wicks. Moves list single units and "everyone who can" per place; other groups: moveProblem. */
export function legalActions(view: PlayerView): Action[] {
  const s = stateFromView(view), seat = view.seat, p = s.players[seat], out: Action[] = [];
  if (s.phase !== 'day' || s.active !== seat) return out;
  if (s.pending?.kind === 'target') {
    const id = s.pending.item, item = s.stack.find((i) => i.id === id)!;
    for (const target of targetsFor(s, item, item.needs!)) if (canPay(p, { embers: 0, marks: 0, order: null, any: waryCost(s, seat, [target]) })) out.push({ type: 'choose', target });
    return out;
  }
  if (s.pending?.kind === 'assign') return [{ type: 'assign', order: defaultOrder(s, other(seat), s.pending.site) }];
  const hold = [...p.hand, ...(p.companion ? [p.companion] : []), ...SITES2.flatMap((i) => (s.sites[i].buried?.seat === seat ? [s.sites[i].buried!.card] : []))];
  for (const card of hold) {
    const f = CARD[card.def] && findCard(s, seat, card.uid);
    if (!f || startProblem(s, seat, f)) continue;
    const def = CARD[card.def];
    if (def.type === 'rite') {
      if (def.target === 'none') { if (canPay(p, priceOf(f, false, 0))) out.push({ type: 'play', card: card.uid }); }
      else for (const t of targetsFor(s, riteSource(seat, f), def.target)) if (canPay(p, priceOf(f, false, waryCost(s, seat, [t])))) out.push({ type: 'play', card: card.uid, targets: [t] });
    } else for (const place of placesFor(s, seat, f)) for (const eager of def.keywords?.eager ? [false, true] : [false]) {
      if (canPay(p, priceOf(f, eager, 0))) out.push({ type: 'play', card: card.uid, place, ...(eager ? { eager } : {}) });
    }
  }
  const w = WARDEN[p.warden];
  if (!p.wardenSpent && !timing(s, seat, w.power.speed)) {
    const price = (t: Target[]): Price => ({ embers: w.power.cost, marks: w.power.marks, order: w.orders[0], any: waryCost(s, seat, t) });
    if (w.power.target === 'none') { if (canPay(p, price([]))) out.push({ type: 'power' }); }
    else for (const t of targetsFor(s, powerSource(s, seat), w.power.target)) if (canPay(p, price([t]))) out.push({ type: 'power', targets: [t] });
  }
  if (timing(s, seat, 'plain')) { out.push({ type: 'pass' }); return out; }
  for (const from of PLACES) for (const to of PLACES) {
    const able = unitsAt(s, seat, from).filter((u) => !moveProblem(s, seat, [u.uid], to)).map((u) => u.uid);
    for (const uid of able) out.push({ type: 'move', units: [uid], to });
    if (able.length > 1) out.push({ type: 'move', units: able, to });
  }
  for (const card of [...p.hand, ...(p.companion ? [p.companion] : [])]) if (CARD[card.def]?.keywords?.bury) for (const site of SITES2) {
    const x = s.sites[site];
    if (x.holder !== seat || x.buried) continue;
    for (const pay of w.orders) if (SITE_FX[x.def]?.freeBury || canPay(p, { embers: 0, marks: RULES.buryGlints, order: pay, any: 0 })) out.push({ type: 'bury', card: card.uid, site, pay });
  }
  for (const t of p.tools) {
    const fit = CARD[t.def].fit;
    if (FX[t.def]?.spend && !t.spent) out.push({ type: 'play', card: t.uid });
    if (fit && canPay(p, { embers: fit.cost, marks: fit.marks, order: markOrder(t.def), any: 0 })) for (const place of PLACES) for (const u of unitsAt(s, seat, place)) out.push({ type: 'fit', tool: t.uid, unit: u.uid });
  }
  out.push({ type: 'endTurn' });
  return out;
}

/** What happens when a player's clock runs out. */
export function defaultAction(state: GameState, seat: Seat): Action {
  if (state.phase === 'mulligan') return { type: 'mulligan', cards: [] };
  if (state.pending) return legalActions(viewFor(state, seat))[0];
  return state.stack.length || state.standoff ? { type: 'pass' } : { type: 'endTurn' };
}
/** For the bot: the known state after `a`. `a` must be legal. */
export function imagine(s: GameState, seat: Seat, a: Action): GameState {
  const g = new Game(cloneState(s));
  if (a.type !== 'mulligan' && a.type !== 'concede') { perform(g, seat, a); g.advance(); }
  return g.s;
}
export { WARDEN_FX };
