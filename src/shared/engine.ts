/** Public rules engine API (see api.md). Pure and deterministic: input states are never mutated. */
import { CARD } from './cards.ts';
import { cloneState, copySite, effectivePower, findUnit, Game, lightValue, other, SITES3 } from './core.ts';
import { validateDeck } from './decks.ts';
import { FX, SITE_FX, WARDEN_FX, type Picked } from './effects.ts';
import { RULES } from './rules.ts';
import { SITES } from './sites.ts';
import type { Action, CardInst, Deck, GameEvent, GameState, PlayerState, PlayerView, Seat, SiteIndex, Target, TargetSpec, UnitInst } from './types.ts';
import { WARDEN } from './wardens.ts';

export { effectivePower, lightValue };

export class GameError extends Error {
  constructor(message: string) { super(message); this.name = 'GameError'; }
}
const fail = (message: string): never => { throw new GameError(message); };
type Result = { state: GameState; events: GameEvent[] };

// ---------------------------------------------------------------- setup
export function createGame(o: { seed: number; first?: Seat; players: [{ name: string; deck: Deck }, { name: string; deck: Deck }] }): Result {
  let nextUid = 1;
  const player = (p: { name: string; deck: Deck }): PlayerState => {
    const v = validateDeck(p.deck);
    if (!v.ok) throw new GameError(v.error);
    return {
      name: String(p.name).slice(0, RULES.maxPlayerName), warden: v.deck.warden,
      deck: v.deck.cards.map((def) => ({ uid: nextUid++, def })), hand: [], discard: [],
      embers: 0, light: 0, powerUsed: false, mulliganed: false,
    };
  };
  const players: [PlayerState, PlayerState] = [player(o.players[0]), player(o.players[1])];
  const g = new Game({
    phase: 'mulligan', round: 0, active: 0, first: 0, passes: 0, players,
    sites: [{ def: '', units: [[], []] }, { def: '', units: [[], []] }, { def: '', units: [[], []] }],
    winner: null, endReason: null, rng: (Number.isFinite(o.seed) ? Math.floor(o.seed) : 0) >>> 0, nextUid,
  });
  const coin: Seat = g.random() < 0.5 ? 0 : 1;
  g.s.first = g.s.active = o.first === 0 || o.first === 1 ? o.first : coin;
  const pool = SITES.map((x) => x.id);
  g.shuffle(pool);
  for (const i of SITES3) g.s.sites[i].def = pool[i];
  for (const p of players) g.shuffle(p.deck);
  g.draw(0, RULES.openingHand);
  g.draw(1, RULES.openingHand);
  return { state: g.s, events: g.events };
}

// ---------------------------------------------------------------- validation
const isSite = (v: unknown): v is SiteIndex => v === 0 || v === 1 || v === 2;
const isUid = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v > 0;

/** Rebuilds an untrusted value as a clean Action, reading own properties only. */
function parseAction(raw: unknown): Action {
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return fail('Malformed action.');
  const own = (o: object, k: string): unknown => (Object.hasOwn(o, k) ? (o as Record<string, unknown>)[k] : undefined);
  const parseTarget = (): Target | undefined => {
    const t = own(raw, 'target');
    if (t === undefined) return undefined;
    if (typeof t !== 'object' || t === null) return fail('Malformed target.');
    const kind = own(t, 'kind'), uid = own(t, 'uid'), site = own(t, 'site');
    if (kind === 'unit' && isUid(uid)) return { kind, uid };
    if (kind === 'site' && isSite(site)) return { kind, site };
    return fail('Malformed target.');
  };
  switch (own(raw, 'type')) {
    case 'pass': return { type: 'pass' };
    case 'concede': return { type: 'concede' };
    case 'power': {
      const target = parseTarget();
      return target ? { type: 'power', target } : { type: 'power' };
    }
    case 'move': {
      const unit = own(raw, 'unit'), to = own(raw, 'to');
      return isUid(unit) && isSite(to) ? { type: 'move', unit, to } : fail('Malformed move.');
    }
    case 'play': {
      const card = own(raw, 'card'), site = own(raw, 'site'), target = parseTarget();
      if (!isUid(card) || (site !== undefined && !isSite(site))) return fail('Malformed play.');
      return { type: 'play', card, ...(site === undefined ? {} : { site }), ...(target ? { target } : {}) };
    }
    case 'mulligan': {
      const cards = own(raw, 'cards');
      if (!Array.isArray(cards) || cards.length > RULES.openingHand) return fail('Malformed mulligan.');
      const list: number[] = [];
      for (let i = 0; i < cards.length; i++) {
        const c: unknown = cards[i];
        if (!isUid(c) || list.includes(c)) return fail('Malformed mulligan.');
        list.push(c);
      }
      return { type: 'mulligan', cards: list };
    }
    default: return fail('Unknown action.');
  }
}

/** Every target that is legal right now. `rite`: the source is a rite, which Quiet Acre keeps out. */
function targetsFor(s: GameState, seat: Seat, spec: TargetSpec, source: { rite: boolean; id?: string }): Target[] {
  if (spec === 'none') return [];
  const fx = source.id ? FX[source.id] : undefined;
  const out: Target[] = [];
  for (const site of SITES3) {
    if (source.rite && SITE_FX[s.sites[site].def]?.noRites) continue;
    if (spec === 'site') {
      if (fx?.allowSite?.(s, seat, site) ?? true) out.push({ kind: 'site', site });
      continue;
    }
    for (const owner of [0, 1] as const) {
      if ((spec === 'ally' && owner !== seat) || (spec === 'enemy' && owner === seat)) continue;
      for (const u of s.sites[site].units[owner]) if (fx?.allowUnit?.(u) ?? true) out.push({ kind: 'unit', uid: u.uid });
    }
  }
  return out;
}
const sameTarget = (a: Target, b: Target): boolean => (a.kind === 'unit' ? b.kind === 'unit' && a.uid === b.uid : b.kind === 'site' && a.site === b.site);

function moveCost(s: GameState, u: UnitInst, from: SiteIndex, to: SiteIndex): number {
  if (u.keywords.includes('swift') || SITE_FX[s.sites[from].def]?.freeMoves || SITE_FX[s.sites[to].def]?.freeMoves) return 0;
  return RULES.moveCost;
}
function moveProblem(s: GameState, seat: Seat, uid: number, to: SiteIndex): string | null {
  const f = findUnit(s, uid);
  if (!f || f.unit.owner !== seat) return 'That is not your unit.';
  if (f.site === to) return 'It is already there.';
  if (f.unit.moved) return 'It has already moved this round.';
  if (f.unit.arrived && !f.unit.keywords.includes('swift')) return 'It arrived this round and cannot move yet.';
  if (s.sites[to].units[seat].length >= RULES.siteSlots) return 'That site is full.';
  if (s.players[seat].embers < moveCost(s, f.unit, f.site, to)) return 'Not enough embers.';
  return null;
}
/** Problem with paying for and starting a card, before looking at sites and targets. */
function cardProblem(s: GameState, seat: Seat, card: CardInst | undefined): string | null {
  const def = card && CARD[card.def];
  if (!def) return 'That card is not in your hand.';
  return s.players[seat].embers < def.cost ? 'Not enough embers.' : null;
}
function powerProblem(s: GameState, seat: Seat): string | null {
  const p = s.players[seat];
  if (p.powerUsed) return 'Your power is spent for this round.';
  return p.embers < WARDEN[p.warden].power.cost ? 'Not enough embers.' : null;
}
/** A needed target must be one of the legal ones; only units may go without, and only when there are none. */
function checkTarget(legal: Target[], given: Target | undefined, spec: TargetSpec, optional: boolean): void {
  if (given) {
    if (!legal.some((t) => sameTarget(t, given))) fail(spec === 'none' ? 'This needs no target.' : 'That is not a legal target.');
  } else if (spec !== 'none' && (legal.length || !optional)) fail(legal.length ? 'Choose a target.' : 'There is no legal target.');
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
    if (state.phase !== 'action') fail('Finish the opening hands first.');
    if (state.active !== seat) fail('It is not your turn.');
    doAction(g, seat, a, opts?.auto === true);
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
  if (back.length) {
    p.deck.push(...back);
    g.shuffle(p.deck);
  }
  p.mulliganed = true;
  if (g.s.players[0].mulliganed && g.s.players[1].mulliganed) g.dawn();
}

/** Everything but the hand-over of the turn. Throws on illegal actions, before changing anything. */
function perform(g: Game, seat: Seat, a: Exclude<Action, { type: 'mulligan' | 'concede' | 'pass' }>): void {
  const s = g.s, p = s.players[seat];
  const pick = (t?: Target): Picked => (!t ? {} : t.kind === 'site' ? { site: t.site } : { unit: findUnit(s, t.uid)?.unit });
  if (a.type === 'move') {
    const bad = moveProblem(s, seat, a.unit, a.to);
    if (bad) fail(bad);
    const { unit, site } = findUnit(s, a.unit)!;
    p.embers -= moveCost(s, unit, site, a.to);
    unit.moved = true;
    g.move(unit, a.to);
  } else if (a.type === 'power') {
    const bad = powerProblem(s, seat), spec = WARDEN[p.warden].power.target;
    if (bad) fail(bad);
    checkTarget(targetsFor(s, seat, spec, { rite: false }), a.target, spec, false);
    p.embers -= WARDEN[p.warden].power.cost;
    p.powerUsed = true;
    g.events.push({ t: 'power', seat, warden: p.warden, ...(a.target ? { target: a.target } : {}) });
    WARDEN_FX[p.warden]!.power(g, seat, pick(a.target));
  } else {
    const card = p.hand.find((c) => c.uid === a.card), bad = cardProblem(s, seat, card);
    if (bad || !card) return fail(bad ?? 'That card is not in your hand.');
    const def = CARD[card.def], isUnit = def.type === 'unit';
    if (isUnit && a.site === undefined) fail('Choose a site.');
    if (!isUnit && a.site !== undefined) fail('A rite is not placed at a site.');
    if (isUnit && !g.hasRoom(a.site!, seat)) fail('That site is full.');
    checkTarget(targetsFor(s, seat, def.target, { rite: !isUnit, id: def.id }), a.target, def.target, isUnit);
    const picked = pick(a.target);
    p.embers -= def.cost;
    p.hand = p.hand.filter((c) => c !== card);
    g.events.push({ t: 'play', seat, def: def.id, uid: card.uid, ...(isUnit ? { site: a.site } : {}), ...(a.target ? { target: a.target } : {}) });
    if (isUnit) {
      const site = a.site!, u = g.place(seat, card, site)!;
      SITE_FX[s.sites[site].def]?.arrive?.(g, u, site);
      FX[def.id]?.play?.(g, seat, picked, u, site);
    } else {
      p.discard.push(card);
      FX[def.id]?.play?.(g, seat, picked, null, 0);
    }
  }
  g.settle();
}

function doAction(g: Game, seat: Seat, a: Exclude<Action, { type: 'mulligan' | 'concede' }>, auto: boolean): void {
  if (a.type === 'pass') {
    g.events.push({ t: 'pass', seat, ...(auto ? { auto: true } : {}) });
    if (++g.s.passes >= 2) return g.endDay();
  } else {
    perform(g, seat, a);
    g.s.passes = 0;
  }
  g.s.active = other(seat);
}

export function forfeit(state: GameState, seat: Seat, reason: 'concede' | 'timeout'): Result {
  if (seat !== 0 && seat !== 1) fail('No such seat.');
  if (state.phase === 'over') fail('The game is over.');
  const g = new Game(cloneState(state));
  g.end(other(seat), reason);
  return { state: g.s, events: g.events };
}

// ---------------------------------------------------------------- views
export function viewFor(state: GameState, seat: Seat): PlayerView {
  const m = state.players[seat], f = state.players[other(seat)];
  const cards = (l: CardInst[]): CardInst[] => l.map((c) => ({ uid: c.uid, def: c.def }));
  const { phase, round, active, first, passes, winner, endReason } = state;
  const sites = state.sites.map((x) => {
    const c = copySite(x);
    for (const r of c.units) for (const u of r) u.keywords = [...u.keywords];
    return c;
  }) as PlayerView['sites'];
  return {
    seat, phase, round, active, first, passes, winner, endReason, sites,
    me: {
      name: m.name, warden: m.warden, hand: cards(m.hand), deckCount: m.deck.length, discard: cards(m.discard),
      embers: m.embers, light: m.light, powerUsed: m.powerUsed, mulliganed: m.mulliganed,
    },
    foe: {
      name: f.name, warden: f.warden, handCount: f.hand.length, deckCount: f.deck.length, discard: cards(f.discard),
      embers: f.embers, light: f.light, powerUsed: f.powerUsed, mulliganed: f.mulliganed,
    },
  };
}
/** Only draws are secret: burned, bounced and played cards are seen by both sides. */
export const eventsFor = (events: GameEvent[], seat: Seat): GameEvent[] =>
  events.map((e) => (e.t === 'draw' && e.seat !== seat ? { ...e, card: null } : e));

/** Stand-in for cards the viewer cannot see. Its def is unknown on purpose, so it can never be played. */
const HIDDEN: CardInst = { uid: 0, def: '?' };
const hidden = (n: number): CardInst[] => new Array<CardInst>(n).fill(HIDDEN);
/** A full state holding exactly what the viewer knows; lets forecasts, legality and the bot reuse the real rules. */
export function stateFromView(v: PlayerView): GameState {
  const me: PlayerState = {
    name: v.me.name, warden: v.me.warden, deck: hidden(v.me.deckCount), hand: v.me.hand.slice(), discard: v.me.discard.slice(),
    embers: v.me.embers, light: v.me.light, powerUsed: v.me.powerUsed, mulliganed: v.me.mulliganed,
  };
  const foe: PlayerState = {
    name: v.foe.name, warden: v.foe.warden, deck: hidden(v.foe.deckCount), hand: hidden(v.foe.handCount), discard: v.foe.discard.slice(),
    embers: v.foe.embers, light: v.foe.light, powerUsed: v.foe.powerUsed, mulliganed: v.foe.mulliganed,
  };
  return {
    phase: v.phase, round: v.round, active: v.active, first: v.first, passes: v.passes, winner: v.winner, endReason: v.endReason,
    players: v.seat === 0 ? [me, foe] : [foe, me],
    sites: [copySite(v.sites[0]), copySite(v.sites[1]), copySite(v.sites[2])],
    rng: 0, nextUid: 1_000_000,
  };
}

export function legalActions(view: PlayerView): Action[] {
  if (view.phase !== 'action' || view.active !== view.seat) return [];
  const s = stateFromView(view), seat = view.seat, p = s.players[seat];
  const out: Action[] = [];
  for (const card of p.hand) {
    if (cardProblem(s, seat, card)) continue;
    const def = CARD[card.def], isUnit = def.type === 'unit';
    const targets = targetsFor(s, seat, def.target, { rite: !isUnit, id: def.id });
    const open = isUnit ? SITES3.filter((i) => s.sites[i].units[seat].length < RULES.siteSlots) : [undefined];
    for (const site of open) {
      const base: Action = { type: 'play', card: card.uid, ...(site === undefined ? {} : { site }) };
      if (targets.length) for (const target of targets) out.push({ ...base, target });
      else if (isUnit || def.target === 'none') out.push(base);
    }
  }
  for (const site of SITES3) for (const u of s.sites[site].units[seat]) for (const to of SITES3) {
    if (!moveProblem(s, seat, u.uid, to)) out.push({ type: 'move', unit: u.uid, to });
  }
  if (!powerProblem(s, seat)) {
    const spec = WARDEN[p.warden].power.target;
    if (spec === 'none') out.push({ type: 'power' });
    else for (const target of targetsFor(s, seat, spec, { rite: false })) out.push({ type: 'power', target });
  }
  out.push({ type: 'pass' });
  return out;
}

export const siteUnits = (view: Pick<PlayerView, 'sites'>, site: SiteIndex, seat: Seat): UnitInst[] => view.sites[site].units[seat];

/** Plays out dusk as if the day ended now, including Dusk effects and earlier sites, and reports one site. */
export function forecastSite(view: PlayerView, site: SiteIndex): { mineLeft: number[]; foeLeft: number[]; holder: Seat | null } {
  const g = new Game(stateFromView(view));
  g.dusk();
  const left = (seat: Seat): number[] => g.row(site, seat).map((u) => u.uid);
  return { mineLeft: left(view.seat), foeLeft: left(other(view.seat)), holder: g.holder(site) };
}

/** For the bot: the known state after `a`, without ending the day. `a` must be legal. */
export function imagine(s: GameState, seat: Seat, a: Action): GameState {
  const g = new Game(cloneState(s));
  if (a.type !== 'pass' && a.type !== 'mulligan' && a.type !== 'concede') perform(g, seat, a);
  return g.s;
}
/** For the bot: the known state after dusk and light, before the next dawn. */
export function imagineDusk(s: GameState): GameState {
  const g = new Game(cloneState(s));
  g.dusk();
  g.holdSites();
  return g.s;
}
