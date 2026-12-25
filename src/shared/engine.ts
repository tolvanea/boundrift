/** Public rules engine API (see api.md). Pure and deterministic: input states are never mutated. */
import { CARD } from './cards.ts';
import {
  assignable, canPay, choiceCost, choicesFor, cloneState, copySite, declinable, defaultOrder, findTool, findUnit, Game, keywordOf, other, PLACES, powerOf, sameTarget, SITES2, slotsOf, strikeTotal, targetsFor, toFell, unitsAt, waryCost, type Price, type Source,
} from './core.ts';
import { validateDeck, WICK_ORDERS } from './decks.ts';
import { FX, SITE_FX, WARDEN_FX } from './effects.ts';
import { RULES } from './rules.ts';
import type { Action, CardDef, CardInst, Deck, GameEvent, GameState, Picks, Place, PlayerState, PlayerView, Seat, SiteIndex, SiteState, Speed, Target, TargetSpec, UnitInst, WickOrder } from './types.ts';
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
      deck: d.cards.map((def) => ({ uid: nextUid++, def })), hand: [], discard: [], lost: [], lore: 0,
      wickDeck: WICK_ORDERS.flatMap((order) => Array.from({ length: d.wicks[order] ?? 0 }, () => ({ uid: nextUid++, order, spent: false }))), wicks: [],
      camp: [], tools: [], embers: 0, glints: { kiln: 0, moss: 0, tide: 0, hush: 0, body: 0, order: 0 }, spellPower: { kiln: 0, moss: 0, tide: 0, hush: 0, body: 0, order: 0 }, light: 0, mulliganed: false, played: 0, once: [],
    };
  };
  const players: [PlayerState, PlayerState] = [player(o.players[0]), player(o.players[1])];
  const site = (def: string): SiteState => ({ def, holder: null, units: [[], []], buried: null, scored: [false, false] });
  const g = new Game({
    phase: 'mulligan', step: 'day', turn: 0, turnSeat: 0, first: 0, active: 0, passes: 0, stack: [], arriving: [], pending: null, standoff: null, standoffs: [], assigned: [null, null],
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
  const kind = own(t, 'kind'), uid = own(t, 'uid'), site = own(t, 'site'), id = own(t, 'id'), seat = own(t, 'seat');
  if (kind === 'unit' && isUid(uid)) return { kind, uid };
  if (kind === 'site' && isSite(site)) return { kind, site };
  if (kind === 'base' && (seat === 0 || seat === 1)) return { kind, seat };
  if (kind === 'item' && isUid(id)) return { kind, id };
  if ((kind === 'tool' || kind === 'card') && isUid(uid)) return { kind, uid };
  return fail('Malformed target.');
}
const MAX_TARGETS = 200;
function parsePicks(o: object): Picks {
  const mode = own(o, 'mode'), l = own(o, 'targets');
  if (mode !== undefined && !(typeof mode === 'number' && Number.isInteger(mode) && mode >= 0 && mode < 8)) return fail('Malformed choice.');
  if (l !== undefined && !(Array.isArray(l) && l.length <= MAX_TARGETS)) return fail('Malformed target.');
  return { ...(mode === undefined ? {} : { mode: mode as number }), ...(l === undefined ? {} : { targets: Array.from(l as unknown[], parseTarget) }) };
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
  const type = get('type');
  switch (type) {
    case 'pass': case 'endTurn': case 'concede': return { type };
    case 'mulligan': return { type, cards: parseUids(get('cards'), RULES.mulliganMax) };
    case 'assign': return { type, order: parseUids(get('order'), 200) };
    case 'power': {
      const domain = get('domain');
      if (domain !== undefined && (typeof domain !== 'string' || !WICK_ORDERS.includes(domain as WickOrder))) return fail('Malformed action.');
      return { type, ...parsePicks(raw), ...(domain === undefined ? {} : { domain: domain as WickOrder }) };
    }
    case 'stir': return { type, unit: uid('unit') };
    case 'order': return { type, items: parseUids(get('items'), 300) };
    case 'discard': return { type, card: uid('card') };
    case 'answer': { const yes = get('yes'); return typeof yes === 'boolean' ? { type, yes } : fail('Malformed action.'); }
    case 'split': {
      const l = get('amounts');
      if (!Array.isArray(l) || l.length > MAX_TARGETS) return fail('Malformed list.');
      return { type, amounts: Array.from(l as unknown[], (n) => (typeof n === 'number' && Number.isSafeInteger(n) && n > 0 ? n : fail('Each target takes at least 1 damage.'))) };
    }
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
      const place = get('place'), eager = get('eager'), again = get('again');
      if (again !== undefined && (typeof again !== 'object' || again === null || Array.isArray(again))) return fail('Malformed play.');
      if ((place !== undefined && !isPlace(place)) || (eager !== undefined && typeof eager !== 'boolean')) return fail('Malformed play.');
      return { type, card: uid('card'), ...(place === undefined ? {} : { place }), ...parsePicks(raw), ...(again ? { again: parsePicks(again) } : {}), ...(eager ? { eager } : {}) };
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
interface Found { card: CardInst; from: 'hand' | 'companion' | 'buried' | 'discard'; site?: SiteIndex }
function findCard(s: GameState, seat: Seat, uid: number): Found | null {
  const p = s.players[seat], card = p.hand.find((c) => c.uid === uid);
  if (card) return { card, from: 'hand' };
  if (p.companion?.uid === uid) return { card: p.companion, from: 'companion' };
  for (const site of SITES2) { const b = s.sites[site].buried; if (b?.seat === seat && b.card.uid === uid) return { card: b.card, from: 'buried', site }; }
  const old = p.discard.find((c) => c.uid === uid);
  if (old && CARD[old.def]?.ebb) return { card: old, from: 'discard' };
  return null;
}
const markOrder = (def: string): WickOrder | null => { const o = CARD[def].order; return o === 'wayfarer' ? null : o; };
interface Extras { eager?: boolean; echo?: boolean; wary?: number }
function priceOf(f: Found, x: Extras = {}): Price {
  const d = CARD[f.card.def], order = d.universalPower ? null : markOrder(d.id), base = f.from === 'buried' ? { cost: 0, marks: 0 } : f.from === 'discard' ? d.ebb! : d;
  const more = x.eager ? RULES.eagerGlints : 0, echo = x.echo ? d.echo! : { cost: 0, marks: 0 };
  return { embers: base.cost + echo.cost + (x.eager ? RULES.eagerEmbers : 0), marks: base.marks + echo.marks + (order ? more : 0), order, orders: d.universalPower ? undefined : d.domains, any: (x.wary ?? 0) + (order ? 0 : more), purpose: d.type === 'rite' ? 'spell' : 'other' };
}
const pounceSites = (s: GameState, seat: Seat, f: Found): SiteIndex[] => (f.from !== 'buried' && CARD[f.card.def].keywords?.pounce ? SITES2.filter((i) => unitsAt(s, seat, i).length) : []);
/** Problem with starting to play a card, before looking at places, targets and price. */
function startProblem(s: GameState, seat: Seat, f: Found): string | null {
  const b = f.from === 'buried' ? s.sites[f.site!].buried! : null;
  if (b && b.turn >= s.turn) return 'It was buried this turn. It is ready from the next turn.';
  return timing(s, seat, b || pounceSites(s, seat, f).length ? 'instant' : CARD[f.card.def].speed);
}
const placesFor = (s: GameState, seat: Seat, f: Found): Place[] => {
  const type = CARD[f.card.def].type;
  if (type === 'rite') return [];
  if (f.from === 'buried') return [f.site!];
  if (type === 'tool') return ['camp'];
  const usual = !timing(s, seat, 'plain'), pounce = pounceSites(s, seat, f);
  return PLACES.filter((p) => (usual && (p === 'camp' || s.sites[p].holder === seat)) || (p !== 'camp' && pounce.includes(p)));
};
const riteSource = (seat: Seat, f: Found): Source => ({ id: 0, seat, kind: 'rite', def: f.card.def, source: f.card.uid, ...(f.from === 'buried' ? { onlyAt: f.site } : {}) });
const powerSource = (s: GameState, seat: Seat): Source => ({ id: 0, seat, kind: 'power', def: s.players[seat].warden, source: null });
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
function checkSlots(s: GameState, src: Source, slots: TargetSpec[], targets: Target[], upTo = false, repeatTargets = false): void {
  if (targets.length > slots.length) fail(slots.length ? 'Too many targets.' : 'This needs no target.');
  if (!upTo && targets.length < slots.length) fail(targetsFor(s, src, slots[targets.length]).length > targets.length ? 'Choose a target.' : 'There is no legal target.');
  targets.forEach((t, k) => {
    if (!targetsFor(s, src, slots[k]).some((l) => sameTarget(l, t))) fail('That is not a legal target.');
    if (!repeatTargets && targets.findIndex((x) => sameTarget(x, t)) !== k) fail('Choose different targets.');
  });
}
function validMoveDuel(s: GameState, p: Picks): boolean {
  const [unit, location, other] = p.targets ?? [];
  if (unit?.kind !== 'unit' || (location?.kind !== 'site' && location?.kind !== 'base') || other?.kind !== 'unit') return false;
  const first = findUnit(s, unit.uid), second = findUnit(s, other.uid);
  const destination = location.kind === 'base' ? 'camp' : location.site;
  return !!first && !!second && first.unit.uid !== second.unit.uid && first.place !== destination && second.place === destination;
}
function checkPicks(s: GameState, src: Source, d: CardDef, p: Picks): void {
  if (d.modes ? p.mode === undefined || !d.modes[p.mode] : p.mode !== undefined) fail(d.modes ? 'Choose what it does.' : 'There is nothing to choose.');
  if (d.variableTargets) {
    if ((p.targets ?? []).some(t => t.kind !== 'unit') || (!d.upTo && !(p.targets ?? []).length)) fail('Choose a legal group of units.');
  } else checkSlots(s, src, slotsOf(d, p.mode), p.targets ?? [], d.upTo, d.repeatTargets);
  const units = (p.targets ?? []).flatMap(t => t.kind === 'unit' ? [findUnit(s, t.uid)!.unit] : []);
  const allowGroup = FX[d.id]?.allowGroup;
  if (allowGroup && !allowGroup(s, src, units)) fail('Those targets exceed the allowed total.');
  if (FX[d.id]?.moveThenDuel && !validMoveDuel(s, p)) fail('Choose a unit, its destination, then another enemy there.');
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
      const id = s.pending.item, item = s.stack.find((i) => i.id === id)!, t = a.target;
      if (!t) {
        if (!declinable(s, item)) fail('Choose a target.');
        s.pending = null;
        return g.drop(item, true);
      }
      if (!targetsFor(s, item, item.needs!).some((x) => sameTarget(x, t))) fail('That is not a legal target.');
      const price = choiceCost(s, item, t);
      if (!canPay(p, price)) fail(NO_EMBERS);
      g.pay(seat, price);
      item.targets = [t];
      delete item.needs; delete item.may;
      s.pending = null; s.passes = 0; s.active = s.stack[s.stack.length - 1].seat;
      return;
    }
    case 'answer': {
      const q = s.pending;
      if (q?.kind === 'omen') { s.pending = null; return g.omen(seat, a.yes); }
      if (q?.kind !== 'may') return fail('There is nothing to answer.');
      const item = s.stack.find((i) => i.id === q.item)!;
      s.pending = null;
      if (!a.yes) return g.drop(item, true);
      delete item.may;
      s.passes = 0; s.active = s.stack[s.stack.length - 1].seat;
      return;
    }
    case 'order': {
      const q = s.pending;
      if (q?.kind !== 'order') return fail('There is nothing to put in order.');
      if (a.items.length !== q.items.length || !a.items.every((i) => q.items.includes(i))) fail('Name every effect once.');
      s.pending = null;
      return g.putTriggers(a.items);
    }
    case 'discard': {
      const q = s.pending;
      if (q?.kind !== 'discard') return fail('There is nothing to discard for.');
      if (!p.hand.some((c) => c.uid === a.card)) fail('That card is not in your hand.');
      const remaining = (q.remaining ?? 1) - 1;
      s.pending = remaining > 0 && p.hand.length > 1 ? { ...q, remaining } : null;
      return g.discard(seat, a.card, remaining === 0 || p.hand.length === 1, q.returnCard);
    }
    case 'split': {
      const q = s.pending;
      if (q?.kind !== 'split') return fail('There is no damage to divide.');
      if (a.amounts.length !== q.targets.length || a.amounts.reduce((x, y) => x + y, 0) !== q.total) fail(`Divide exactly ${q.total} damage.`);
      s.pending = null;
      const units = q.targets.map((uid) => findUnit(s, uid)?.unit);
      return units.forEach((u, i) => g.damage(u, a.amounts[i]));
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
      return g.move(a.units.map((uid) => findUnit(s, uid)!.unit), a.to, true);
    }
    case 'bury': {
      ok(timing(s, seat, 'plain'));
      const f = findCard(s, seat, a.card), x = s.sites[a.site];
      if (!f || f.from === 'buried' || f.from === 'discard') return fail('That card is not in your hand.');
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
      const w = WARDEN[p.warden], ability = w.power;
      if (!ability) return fail('This legend has no activated ability.');
      if (p.wardenSpent) fail('Your legend is exhausted until your next turn.');
      if (ability.chooseDomain ? !a.domain || !w.orders.includes(a.domain) : a.domain !== undefined) return fail('Choose a legal Power domain.');
      ok(timing(s, seat, ability.speed));
      const src = powerSource(s, seat);
      checkSlots(s, src, ability.target === 'none' ? [] : [ability.target], a.targets ?? []);
      const price: Price = { embers: ability.cost, marks: ability.marks, order: w.orders[0], orders: w.orders, any: waryCost(s, seat, a.targets ?? []) };
      if (!canPay(p, price)) fail(NO_EMBERS);
      g.pay(seat, price);
      p.wardenSpent = true;
      const passes = s.passes, acted = s.standoff?.acted;
      g.push({ ...src, targets: a.targets ?? [], ...(a.domain ? { domain: a.domain } : {}) });
      // Resource-adding abilities finalize immediately and cannot be reacted to.
      if (ability.adds === 'spellPower') {
        g.resolveTop();
        s.passes = passes;
        if (s.standoff) s.standoff.acted = acted ?? false;
      }
      return;
    }
    case 'fit': {
      const at = findTool(s, a.tool), f = findUnit(s, a.unit), fit = at && CARD[at.tool.def].fit;
      ok(timing(s, seat, 'plain'));
      if (!at || at.seat !== seat) return fail('That is not your tool.');
      if (!f || f.unit.owner !== seat) return fail('That is not your unit.');
      if (!fit) return fail(FX[at.tool.def]?.spend ? 'That tool stays at camp.' : 'That tool cannot be fitted.');
      if (at.unit === f.unit) fail('It carries that tool already.');
      const price: Price = { embers: fit.cost, marks: fit.marks, order: markOrder(at.tool.def), orders: CARD[at.tool.def].domains, any: 0 };
      if (!canPay(p, price)) fail(NO_EMBERS);
      g.pay(seat, price);
      return g.push({ seat, kind: 'fit', def: at.tool.def, source: at.tool.uid, targets: [{ kind: 'unit', uid: f.unit.uid }] });
    }
    case 'stir': {
      ok(timing(s, seat, 'plain'));
      const f = findUnit(s, a.unit);
      if (!f || f.unit.owner !== seat) return fail('That is not your unit.');
      const activation = FX[f.unit.def]?.activate, price = stirPrice(f.unit);
      if (!price) return fail(f.unit.stirred ? 'It is Empowered already.' : 'It has no available ability.');
      if (activation?.exhaust && f.unit.spent) return fail('That unit is exhausted.');
      if (!canPay(p, price)) fail(NO_EMBERS);
      g.pay(seat, price);
      if (activation?.exhaust) { f.unit.spent = true; g.events.push({ t: 'spend', uid: f.unit.uid }); }
      return g.push({ seat, kind: 'stir', def: f.unit.def, source: f.unit.uid });
    }
    case 'play': return play(g, seat, a);
  }
}
function stirPrice(u: UnitInst): Price | null {
  const activation = FX[u.def]?.activate;
  if (activation && !u.spent) return { embers: activation.cost?.cost ?? 0, marks: activation.cost?.marks ?? 0, order: markOrder(u.def), orders: CARD[u.def].domains, any: 0 };
  const fee = CARD[u.def].stir;
  return fee && !u.stirred ? { embers: fee.cost, marks: fee.marks, order: markOrder(u.def), orders: CARD[u.def].domains, any: 0 } : null;
}
function removeCard(g: Game, seat: Seat, f: Found): void {
  const p = g.s.players[seat];
  if (f.from === 'hand') p.hand = p.hand.filter((c) => c !== f.card);
  else if (f.from === 'companion') p.companion = null;
  else if (f.from === 'discard') p.discard = p.discard.filter((c) => c !== f.card);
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
  if (a.again && !def.echo) fail('It has no echo.');
  const src = riteSource(seat, f), runs: Picks[] = [{ mode: a.mode, targets: a.targets }, ...(a.again ? [a.again] : [])];
  if (rite) for (const run of runs) checkPicks(s, src, def, run);
  else if (a.targets?.length || a.mode !== undefined) fail('This needs no target.');
  const price = priceOf(f, { eager: a.eager, echo: !!a.again, wary: runs.reduce((n, x) => n + waryCost(s, seat, x.targets ?? []), 0) });
  if (!canPay(p, price)) fail(NO_EMBERS);
  g.pay(seat, price);
  removeCard(g, seat, f);
  g.events.push({ t: 'play', seat, def: def.id, uid: f.card.uid, from: f.from, ...(place === undefined ? {} : { place }) });
  const chorus = p.played++ > 0;
  if (rite) return g.push({ ...src, targets: a.targets ?? [], ...(a.mode === undefined ? {} : { mode: a.mode }), ...(a.again ? { again: a.again } : {}), ...(f.from === 'discard' ? { ebbed: true } : {}) });
  s.passes = 0; // an earlier pass did not take this card into account
  if (s.standoff && !s.stack.length) s.standoff.acted = true;
  if (def.type === 'tool') {
    const t = { uid: f.card.uid, def: def.id, spent: false };
    p.tools.push(t);
    g.events.push({ t: 'tool', seat, tool: { ...t }, unit: null });
    g.toolArrived(seat, t);
  } else {
    const u = g.summon(seat, f.card, place!, a.eager === true);
    if (chorus) FX[def.id]?.chorus?.(g, u);
    g.arrived(u, place!, f.from === 'buried' ? f.site : undefined);
  }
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
    ...rest, ...(rest.pending?.kind === 'omen' && rest.pending.seat === seat ? { pending: { ...rest.pending, card: cards(m.deck.slice(0, 1))[0] } } : {}), seat, me: { ...open(m), hand: cards(m.hand) }, foe: { ...open(f), handCount: f.hand.length },
    sites: sites.map((x) => ({ ...x, buried: x.buried && { ...x.buried, card: x.buried.seat === seat ? x.buried.card : null } })) as PlayerView['sites'],
  };
}
/** Draws are secret, and so is which card was buried: its uid may be known from earlier. The rest of the log is seen by both sides. */
export const eventsFor = (events: GameEvent[], seat: Seat): GameEvent[] =>
  events.map((e) => (e.t === 'draw' && e.seat !== seat ? { ...e, card: null } : e.t === 'bury' && e.seat !== seat ? { ...e, uid: 0 } : e));

/** Stand-in for cards the viewer cannot see. Its def is unknown on purpose, so it can never be played. */
const HIDDEN: CardInst = { uid: 0, def: '?' };
/** A full state holding exactly what the viewer knows; lets legality and the bot reuse the real rules. */
export function stateFromView(v: PlayerView): GameState {
  const { seat, me, foe, sites, ...rest } = v;
  const hidden = (n: number): CardInst[] => new Array<CardInst>(n).fill(HIDDEN);
  const full = (x: PlayerView['me'] | PlayerView['foe'], hand: CardInst[]): PlayerState => ({
    name: x.name, warden: x.warden, wardenSpent: x.wardenSpent, companion: x.companion, discard: x.discard, lost: x.lost, lore: x.lore, wicks: x.wicks, camp: x.camp, tools: x.tools,
    embers: x.embers, glints: x.glints, spellPower: x.spellPower, light: x.light, mulliganed: x.mulliganed, played: x.played, once: x.once, hand, deck: hidden(x.deckCount),
    wickDeck: Array.from({ length: x.wickDeckCount }, () => ({ uid: 0, order: WARDEN[x.warden].orders[0], spent: false })),
  });
  const mine = full(me, me.hand);
  if (v.pending?.kind === 'omen' && v.pending.card) mine.deck[0] = v.pending.card;
  const theirs = full(foe, hidden(foe.handCount));
  return cloneState({
    ...rest, players: seat === 0 ? [mine, theirs] : [theirs, mine], rng: 0, nextUid: 1_000_000,
    sites: sites.map((x) => copySite({ ...x, buried: x.buried && { ...x.buried, card: x.buried.card ?? HIDDEN } })) as GameState['sites'],
  });
}

/** Every set of choices for one run of a rite; each set of targets is listed in one order only. */
function allPicks(s: GameState, src: Source, d: CardDef): Picks[] {
  if (d.modes) return d.modes.flatMap((m, mode) => (m.target === 'none' ? [{ mode }] : targetsFor(s, src, m.target).map((t) => ({ mode, targets: [t] }))));
  if (d.repeatTargets) {
    // The client builds these choices interactively. Returning N^6 complete actions
    // can freeze a match, so bots and playability checks get one valid plan per unit.
    return targetsFor(s, src, d.target).map(t => ({ targets: Array.from({ length: slotsOf(d).length }, () => t) }));
  }
  if (d.variableTargets) {
    const out: Picks[] = [], all = targetsFor(s, src, 'unit');
    const groupOk = (targets: Target[]): boolean => {
      const units = targets.flatMap(t => t.kind === 'unit' ? [findUnit(s, t.uid)!.unit] : []);
      return (FX[d.id]?.allowGroup?.(s, src, units) ?? true) && (!FX[d.id]?.moveThenDuel || validMoveDuel(s, { targets }));
    };
    const walk = (k: number, targets: Target[]): void => {
      if (!groupOk(targets)) return;
      if (targets.length || d.upTo) out.push({ targets });
      for (let i = k; i < all.length; i++) walk(i + 1, [...targets, all[i]]);
    };
    walk(0, []);
    return out;
  }
  const slots = slotsOf(d), out: Picks[] = [];
  if (!slots.length) return [{}];
  const groupOk = (targets: Target[]): boolean => {
    const units = targets.flatMap(t => t.kind === 'unit' ? [findUnit(s, t.uid)!.unit] : []);
    return (FX[d.id]?.allowGroup?.(s, src, units) ?? true) && (!FX[d.id]?.moveThenDuel || validMoveDuel(s, { targets }));
  };
  const walk = (k: number, targets: Target[], from: number): void => {
    if ((k === slots.length || (d.upTo && k > 0)) && groupOk(targets)) out.push({ targets });
    if (k === slots.length) return;
    const l = targetsFor(s, src, slots[k]), alike = slots[k] === slots[k - 1];
    for (let i = alike ? from : 0; i < l.length; i++) if (d.repeatTargets || !targets.some((t) => sameTarget(t, l[i]))) walk(k + 1, [...targets, l[i]], i + 1);
  };
  walk(0, [], 0);
  return out;
}
/** All orders of a few effects; for many, just the given one and its reverse. */
function orders(l: number[]): number[][] {
  if (l.length > 4) return [l, l.slice().reverse()];
  return l.length < 2 ? [l] : l.flatMap((x, i) => orders([...l.slice(0, i), ...l.slice(i + 1)]).map((rest) => [x, ...rest]));
}
const splits = (total: number, n: number): number[][] =>
  n === 1 ? [[total]] : Array.from({ length: total - n + 1 }, (_, i) => i + 1).flatMap((x) => splits(total - x, n - 1).map((rest) => [x, ...rest]));

/** Legal actions, except concede, mulligan and manual wicks. Moves list single units and "everyone who can" per place; other groups: moveProblem. */
export function legalActions(view: PlayerView): Action[] {
  const s = stateFromView(view), seat = view.seat, p = s.players[seat], out: Action[] = [];
  if (s.phase !== 'day' || s.active !== seat) return out;
  const q = s.pending;
  if (q?.kind === 'target') {
    const item = s.stack.find((i) => i.id === q.item)!;
    for (const target of choicesFor(s, item)) out.push({ type: 'choose', target });
    if (declinable(s, item)) out.push({ type: 'choose', target: null });
    return out;
  }
  if (q?.kind === 'assign') return [{ type: 'assign', order: defaultOrder(s, other(seat), q.site) }];
  if (q?.kind === 'may') return [{ type: 'answer', yes: true }, { type: 'answer', yes: false }];
  if (q?.kind === 'omen') return [{ type: 'answer', yes: false }, { type: 'answer', yes: true }];
  if (q?.kind === 'order') return orders(q.items).map((items) => ({ type: 'order', items }));
  if (q?.kind === 'discard') return p.hand.map((c) => ({ type: 'discard', card: c.uid }));
  if (q?.kind === 'split') return splits(q.total, q.targets.length).map((amounts) => ({ type: 'split', amounts }));
  const hold = [...p.hand, ...(p.companion ? [p.companion] : []), ...SITES2.flatMap((i) => (s.sites[i].buried?.seat === seat ? [s.sites[i].buried!.card] : [])), ...p.discard.filter((c) => CARD[c.def]?.ebb)];
  for (const card of hold) {
    const f = CARD[card.def] && findCard(s, seat, card.uid);
    if (!f || startProblem(s, seat, f)) continue;
    const def = CARD[card.def];
    if (def.type === 'rite') {
      const src = riteSource(seat, f), once = allPicks(s, src, def), wary = (x: Picks): number => waryCost(s, seat, x.targets ?? []);
      for (const run of once) {
        if (canPay(p, priceOf(f, { wary: wary(run) }))) out.push({ type: 'play', card: card.uid, ...run });
        if (def.echo && canPay(p, priceOf(f, { echo: true }))) for (const again of once) if (canPay(p, priceOf(f, { echo: true, wary: wary(run) + wary(again) }))) out.push({ type: 'play', card: card.uid, ...run, again });
      }
    } else for (const place of placesFor(s, seat, f)) for (const eager of def.keywords?.eager ? [false, true] : [false]) {
      if (canPay(p, priceOf(f, { eager }))) out.push({ type: 'play', card: card.uid, place, ...(eager ? { eager } : {}) });
    }
  }
  const w = WARDEN[p.warden], ability = w.power;
  if (ability && !p.wardenSpent && !timing(s, seat, ability.speed)) {
    const price = (t: Target[]): Price => ({ embers: ability.cost, marks: ability.marks, order: w.orders[0], orders: w.orders, any: waryCost(s, seat, t) });
    if (ability.target === 'none') {
      if (canPay(p, price([]))) for (const domain of ability.chooseDomain ? w.orders : [undefined]) out.push({ type: 'power', ...(domain ? { domain } : {}) });
    } else for (const t of targetsFor(s, powerSource(s, seat), ability.target)) if (canPay(p, price([t]))) out.push({ type: 'power', targets: [t] });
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
  for (const t of p.tools) if (FX[t.def]?.spend && !t.spent) out.push({ type: 'play', card: t.uid });
  const units = PLACES.flatMap((x) => unitsAt(s, seat, x));
  for (const { t, on } of [...p.tools.map((t) => ({ t, on: null as UnitInst | null })), ...units.flatMap((on) => on.tools.map((t) => ({ t, on })))]) {
    const fit = CARD[t.def].fit;
    if (fit && canPay(p, { embers: fit.cost, marks: fit.marks, order: markOrder(t.def), any: 0 })) for (const u of units) if (u !== on) out.push({ type: 'fit', tool: t.uid, unit: u.uid });
  }
  for (const u of units) { const price = stirPrice(u); if (price && canPay(p, price)) out.push({ type: 'stir', unit: u.uid }); }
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
