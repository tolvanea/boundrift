/** Mutable working copy of a game: the turn machine plus the primitives card effects are built from. Internal to the engine. */
import { CARD } from './cards.ts';
import { FX, SITE_FX, WARDEN_FX } from './effects.ts';
import { RULES } from './rules.ts';
import type {
  CardDef, CardInst, GameEvent, GameState, Keyword, Keywords, Place, PlayerState, Seat, SiteIndex, SiteState, StackItem, Target, TargetSpec, ToolInst, TriggerName, UnitInst, WickOrder,
} from './types.ts';
import { WARDEN } from './wardens.ts';

export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
export const SITES2: readonly SiteIndex[] = [0, 1];
export const PLACES: readonly Place[] = ['camp', 0, 1];

const copyUnit = (u: UnitInst): UnitInst => ({ ...u, keywords: { ...u.keywords }, tempKeywords: { ...u.tempKeywords }, tools: u.tools.map((t) => ({ ...t })) });
const copyPlayer = (p: PlayerState): PlayerState => ({
  ...p, deck: p.deck.slice(), hand: p.hand.slice(), discard: p.discard.slice(), lost: p.lost.slice(), wickDeck: p.wickDeck.slice(), wicks: p.wicks.map((w) => ({ ...w })),
  camp: p.camp.map(copyUnit), tools: p.tools.map((t) => ({ ...t })), glints: { ...p.glints }, spellPower: { ...p.spellPower }, once: p.once.slice(),
});
export const copySite = (s: SiteState): SiteState => ({ ...s, units: [s.units[0].map(copyUnit), s.units[1].map(copyUnit)], scored: [...s.scored], buried: s.buried && { ...s.buried } });
const copyItem = (i: StackItem): StackItem => ({ ...i, targets: i.targets.slice(), ...(i.again ? { again: { ...i.again } } : {}) });
export const cloneState = (s: GameState): GameState => ({
  ...s, stack: s.stack.map(copyItem), arriving: s.arriving.map(copyItem), pending: s.pending && { ...s.pending }, standoff: s.standoff && { ...s.standoff, met: s.standoff.met.slice() },
  standoffs: s.standoffs.slice(), assigned: [...s.assigned], players: [copyPlayer(s.players[0]), copyPlayer(s.players[1])], sites: [copySite(s.sites[0]), copySite(s.sites[1])],
});

type Board = Pick<GameState, 'players' | 'sites' | 'standoff'>;
export const unitsAt = (s: Pick<GameState, 'players' | 'sites'>, seat: Seat, place: Place): UnitInst[] => (place === 'camp' ? s.players[seat].camp : s.sites[place].units[seat]);
export function findUnit(s: Pick<GameState, 'players' | 'sites'>, uid: number): { unit: UnitInst; place: Place } | null {
  for (const place of PLACES) for (const seat of [0, 1] as const) for (const unit of unitsAt(s, seat, place)) if (unit.uid === uid) return { unit, place };
  return null;
}
/** A tool in play, at camp or fitted. */
export function findTool(s: Pick<GameState, 'players' | 'sites'>, uid: number): { tool: ToolInst; seat: Seat; unit: UnitInst | null } | null {
  for (const seat of [0, 1] as const) {
    const tool = s.players[seat].tools.find((t) => t.uid === uid);
    if (tool) return { tool, seat, unit: null };
    for (const place of PLACES) for (const unit of unitsAt(s, seat, place)) { const t = unit.tools.find((x) => x.uid === uid); if (t) return { tool: t, seat, unit }; }
  }
  return null;
}
const auraOf = (s: Pick<GameState, 'players'>, u: UnitInst): { power?: number; keywords?: Keywords } | undefined => FX[u.def]?.aura?.(u, s.players[u.owner].lore);
/** Value of a keyword right now: printed, lasting, this turn, from tools, from the cairn and from the warden. */
export function keywordOf(s: Board, u: UnitInst, place: Place, k: Keyword): number {
  let n = (u.keywords[k] ?? 0) + (u.tempKeywords[k] ?? 0) + (auraOf(s, u)?.keywords?.[k] ?? 0);
  for (const t of u.tools) n += CARD[t.def]?.keywords?.[k] ?? 0;
  for (const seat of [0, 1] as const) for (const at of PLACES) for (const source of unitsAt(s, seat, at)) n += FX[source.def]?.auraFor?.(s, source, u, place)?.keywords?.[k] ?? 0;
  if (place !== 'camp') n += SITE_FX[s.sites[place].def]?.gives?.[k] ?? 0;
  return n + (WARDEN_FX[s.players[u.owner].warden]?.gives?.(u)?.[k] ?? 0);
}
/** Damage it deals and damage that fells it, with charge or brace while it takes part in a clash. */
export function powerOf(s: Board, u: UnitInst, place: Place): number {
  let n = u.power + u.tempPower + u.notch + (auraOf(s, u)?.power ?? 0);
  for (const t of u.tools) n += CARD[t.def]?.power ?? 0;
  for (const seat of [0, 1] as const) for (const at of PLACES) for (const source of unitsAt(s, seat, at)) n += FX[source.def]?.auraFor?.(s, source, u, place)?.power ?? 0;
  if (place !== 'camp') n += SITE_FX[s.sites[place].def]?.power ?? 0;
  if (s.standoff?.clash && s.standoff.site === place) n += keywordOf(s, u, place, u.owner === s.standoff.mover ? 'charge' : 'brace');
  return Math.max(u.tempFloor, n);
}
/** Damage still needed to fell it; never less than 1. */
export const toFell = (s: Board, u: UnitInst, place: Place): number => Math.max(1, powerOf(s, u, place) - u.damage);
const tier = (s: Board, u: UnitInst, site: SiteIndex): number => (keywordOf(s, u, site, 'guard') ? 0 : keywordOf(s, u, site, 'lag') ? 2 : 1);
/** Is this a legal order to divide clash damage in: everyone once, guard first, lag last? */
export function assignable(s: Board, seat: Seat, site: SiteIndex, order: number[]): boolean {
  const row = s.sites[site].units[seat], us = order.map((id) => row.find((u) => u.uid === id));
  return order.length === row.length && new Set(order).size === row.length && us.every((u, i) => !!u && (i === 0 || tier(s, us[i - 1]!, site) <= tier(s, u, site)));
}
/** A sensible order: guard, others, lag; cheapest to fell first inside each group. */
export const defaultOrder = (s: Board, seat: Seat, site: SiteIndex): number[] =>
  s.sites[site].units[seat].slice().sort((a, b) => tier(s, a, site) - tier(s, b, site) || toFell(s, a, site) - toFell(s, b, site)).map((u) => u.uid);
export const strikeTotal = (s: Board, seat: Seat, site: SiteIndex): number => s.sites[site].units[seat].reduce((n, u) => n + (u.dazed ? 0 : powerOf(s, u, site)), 0);

/** The targets a card wants, one entry each. */
export const slotsOf = (d: CardDef, mode?: number): TargetSpec[] => (d.modes ? [d.modes[mode ?? 0]?.target ?? 'none'] : [d.target, ...(d.also ?? [])]).filter((x) => x !== 'none');
/** What a stack item picks. */
export function itemSlots(i: Pick<StackItem, 'kind' | 'def' | 'trigger'>, mode?: number): TargetSpec[] {
  if (i.kind === 'power') return [WARDEN[i.def].power!.target].filter((x) => x !== 'none');
  if (i.kind === 'fit' || i.trigger === 'snatch') return ['ally'];
  if (i.trigger === 'deft') return ['mytool'];
  if (i.kind === 'stir' || i.trigger === 'omen' || i.trigger === 'forage' || i.trigger === 'fade') return [];
  const targeted = i.trigger && FX[i.def]?.targetOn?.[i.trigger];
  if (targeted) return [targeted];
  const siteTarget = SITE_FX[i.def]?.target;
  if (siteTarget) return [siteTarget];
  return CARD[i.def] ? slotsOf(CARD[i.def], mode) : [];
}
export const sameTarget = (a: Target, b: Target): boolean => JSON.stringify(a) === JSON.stringify(b);
export type Source = Pick<StackItem, 'seat' | 'kind' | 'def' | 'source' | 'place' | 'onlyAt' | 'id'>;
/** Every target allowed by the text, ignoring what wary would cost. */
export function targetsFor(s: GameState, src: Source, spec: TargetSpec): Target[] {
  const fx = src.kind === 'power' ? undefined : FX[src.def], out: Target[] = [];
  if (spec === 'site') return SITES2.filter((i) => src.onlyAt === undefined || i === src.onlyAt).map((site) => ({ kind: 'site', site }));
  if (spec === 'location') return [{ kind: 'base', seat: other(src.seat) } as Target, ...SITES2.map((site) => ({ kind: 'site', site } as Target))];
  if (spec === 'rite') return s.stack.filter((i) => i.kind === 'rite' && i.id !== src.id && (fx?.allowItem?.(i) ?? true)).map((i) => ({ kind: 'item', id: i.id }));
  if (spec === 'none') return out;
  if (spec === 'fallen') return s.players[src.seat].discard.filter((c) => CARD[c.def]?.type === 'unit' && c.uid !== src.source && (fx?.allowCard?.(c) ?? true)).map((c) => ({ kind: 'card', uid: c.uid }));
  if (spec === 'tool' || spec === 'mytool') {
    for (const seat of [0, 1] as const) {
      if (spec === 'mytool' && seat !== src.seat) continue;
      const units = PLACES.flatMap((p) => unitsAt(s, seat, p).filter(() => src.onlyAt === undefined || p === src.onlyAt));
      for (const t of [...(src.onlyAt === undefined ? s.players[seat].tools : []), ...units.filter((u) => spec === 'tool' || u.uid !== src.source).flatMap((u) => u.tools)]) if (spec === 'tool' || CARD[t.def].fit) out.push({ kind: 'tool', uid: t.uid });
    }
    return out;
  }
  for (const place of PLACES) for (const owner of [0, 1] as const) {
    if ((spec === 'ally' && owner !== src.seat) || (spec === 'enemy' && owner === src.seat) || (src.onlyAt !== undefined && place !== src.onlyAt)) continue;
    if (src.kind === 'power' && WARDEN_FX[src.def]?.atCairnOnly && place === 'camp') continue;
    for (const u of unitsAt(s, owner, place)) if ((fx?.allowUnit ?? SITE_FX[src.def]?.allowUnit)?.(s, src, u, place) ?? true) out.push({ kind: 'unit', uid: u.uid });
  }
  return out;
}
/** Extra glints of any order for the enemy units picked. */
export const waryCost = (s: GameState, seat: Seat, targets: readonly Target[]): number => targets.reduce((n, t) => {
  const f = t.kind === 'unit' ? findUnit(s, t.uid) : null;
  return n + (f && f.unit.owner !== seat ? keywordOf(s, f.unit, f.place, 'wary') : 0);
}, 0);

// ---------------------------------------------------------------- paying
export interface Price { embers: number; marks: number; order: WickOrder | null; orders?: readonly WickOrder[]; any: number; purpose?: 'spell' | 'other' }
const ORDERS: readonly WickOrder[] = ['kiln', 'moss', 'tide', 'hush', 'body', 'order'];
/** What answering a trigger with this target costs: wary, or a deft unit's cheaper fitting. */
export function choiceCost(s: GameState, i: StackItem, t: Target): Price {
  const fit = i.trigger === 'deft' && t.kind === 'tool' ? CARD[findTool(s, t.uid)?.tool.def ?? ''] : undefined;
  return fit?.fit ? { embers: fit.fit.cost, marks: Math.max(0, fit.fit.marks - 1), order: fit.order === 'wayfarer' ? null : fit.order, orders: fit.domains, any: 0 } : { embers: 0, marks: 0, order: null, any: waryCost(s, i.seat, [t]) };
}
export const choicesFor = (s: GameState, i: StackItem): Target[] => targetsFor(s, i, i.needs!).filter((t) => canPay(s.players[i.seat], choiceCost(s, i, t)));
/** May this trigger be turned down? Yes if its text says so, or if every target costs extra. */
export const declinable = (s: GameState, i: StackItem): boolean => !!i.may || choicesFor(s, i).every((t) => choiceCost(s, i, t).any > 0);
const priceOrders = (c: Price): readonly WickOrder[] => c.orders ?? (c.order ? [c.order] : ORDERS);
const loosePower = (p: PlayerState, o: WickOrder, purpose: Price['purpose']): number => p.glints[o] + (purpose === 'spell' ? p.spellPower[o] : 0);
export function canPay(p: PlayerState, c: Price): boolean {
  if (p.embers + p.wicks.filter((w) => !w.spent).length < c.embers) return false;
  const allowed = priceOrders(c);
  const own = allowed.reduce((n, o) => n + loosePower(p, o, c.purpose) + p.wicks.filter((w) => w.order === o).length, 0);
  const all = ORDERS.reduce((n, o) => n + loosePower(p, o, c.purpose), 0) + p.wicks.length;
  return own >= c.marks && all >= c.marks + c.any;
}

export class Game {
  s: GameState;
  events: GameEvent[] = [];
  private fired = 0;
  /** `s` is owned and mutated by this object: pass a clone. */
  constructor(s: GameState) { this.s = s; }

  // ---- rng and cards
  random(): number {
    this.s.rng = (this.s.rng + 0x6d2b79f5) >>> 0;
    let t = this.s.rng;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  shuffle<T>(a: T[]): void {
    for (let i = a.length - 1; i > 0; i--) {
      const j = Math.floor(this.random() * (i + 1));
      [a[i], a[j]] = [a[j], a[i]];
    }
  }
  draw(seat: Seat, n: number): void {
    const p = this.s.players[seat];
    for (let i = 0; i < n; i++) {
      if (!p.deck.length) {
        p.deck = p.discard; p.discard = [];
        this.shuffle(p.deck);
        this.events.push({ t: 'reshuffle', seat });
        this.light(other(seat), 1, 'reshuffle');
        if (this.checkWin()) return;
      }
      const card = p.deck.shift();
      if (!card) continue;
      p.hand.push(card);
      this.events.push({ t: 'draw', seat, card });
    }
  }
  /** Put cards from the Main Deck into Trash, processing Burn Out whenever it runs out. */
  burn(seat: Seat, n: number): void {
    const p = this.s.players[seat];
    for (let i = 0; i < n; i++) {
      if (!p.deck.length) {
        p.deck = p.discard; p.discard = [];
        this.shuffle(p.deck);
        this.events.push({ t: 'reshuffle', seat });
        this.light(other(seat), 1, 'reshuffle');
        if (this.checkWin()) return;
      }
      const card = p.deck.shift();
      if (card) p.discard.push(card);
    }
  }
  /** Choose up to count cards, then finish one discard event. Must be the last thing an effect does. */
  askDiscard(seat: Seat, count = 1, returnCard?: CardInst): void {
    const h = this.s.players[seat].hand;
    if (!h.length) return;
    const remaining = Math.min(count, h.length);
    if (h.length === 1) this.discard(seat, h[0].uid, true, returnCard);
    else this.s.pending = { kind: 'discard', seat, remaining, ...(returnCard ? { returnCard } : {}) };
  }
  discard(seat: Seat, uid: number, finish = true, returnCard?: CardInst): void {
    const p = this.s.players[seat], card = p.hand.find((c) => c.uid === uid);
    if (!card) return;
    p.hand = p.hand.filter((c) => c !== card);
    p.discard.push(card);
    this.events.push({ t: 'discard', seat, uid, def: card.def });
    if (finish) this.completeDiscard(seat, returnCard);
  }
  private completeDiscard(seat: Seat, returnCard?: CardInst): void {
    const p = this.s.players[seat];
    if (returnCard) {
      const index = p.discard.findIndex(c => c.uid === returnCard.uid && c.def === returnCard.def);
      if (index >= 0) {
        const [back] = p.discard.splice(index, 1);
        p.hand.push(back);
        this.events.push({ t: 'bounce', uid: back.uid, def: back.def, seat });
      }
    }
    for (const place of PLACES) for (const u of this.row(place, seat).slice()) if (FX[u.def]?.wakes === 'controllerDiscard') this.trigger('other', u, place);
  }
  /** Damage divided among the targets that are still there. Must be the last thing an effect does. */
  askSplit(seat: Seat, total: number, units: UnitInst[]): void {
    const targets = units.slice(0, total).map((u) => u.uid);
    if (targets.length === 1) this.damage(units[0], total);
    else if (targets.length) this.s.pending = { kind: 'split', seat, total, targets };
  }
  kindle(seat: Seat, n: number, spent = false): void {
    const p = this.s.players[seat], wicks = p.wickDeck.splice(0, n).map((w) => ({ ...w, spent }));
    if (!wicks.length) return;
    p.wicks.push(...wicks);
    this.events.push({ t: 'kindle', seat, wicks: wicks.map((w) => ({ ...w })) });
  }
  light(seat: Seat, amount: number, why: 'take' | 'hold' | 'card' | 'reshuffle', site?: SiteIndex): void {
    const p = this.s.players[seat];
    p.light += amount;
    this.events.push({ t: 'light', seat, amount, why, ...(site === undefined ? {} : { site }), total: p.light });
  }
  behind(seat: Seat): boolean { return this.s.players[seat].light < this.s.players[other(seat)].light; }
  /** True the first time it is asked with this key in a turn. */
  once(seat: Seat, key: string): boolean {
    const l = this.s.players[seat].once;
    return l.includes(key) ? false : (l.push(key), true);
  }

  // ---- paying
  useWick(seat: Seat, uid: number, give: 'ember' | 'glint'): void {
    const p = this.s.players[seat], w = p.wicks.find((x) => x.uid === uid)!;
    if (give === 'ember') { w.spent = true; p.embers++; }
    else {
      p.wicks = p.wicks.filter((x) => x !== w);
      p.wickDeck.push({ ...w, spent: false });
      p.glints[w.order]++;
    }
    this.events.push({ t: 'wick', seat, uid, give, order: w.order });
  }
  /** Loose resources first, then runes. Energy is always produced before a rune is recycled for Power. */
  pay(seat: Seat, c: Price): void {
    const p = this.s.players[seat], allowed = priceOrders(c);
    const count = (o: WickOrder): number => p.wicks.filter((w) => w.order === o).length;
    let domainLeft = c.marks, anyLeft = c.any;
    const takeLoose = (o: WickOrder, amount: number): void => {
      let left = amount;
      if (c.purpose === 'spell') {
        const restricted = Math.min(left, p.spellPower[o]);
        p.spellPower[o] -= restricted; left -= restricted;
      }
      p.glints[o] -= left;
    };
    // Spend loose Power of an accepted domain before considering runes. Spell-only
    // Power is deliberately unavailable when c.purpose is not 'spell'.
    for (const o of ORDERS) {
      const own = Math.min(domainLeft, allowed.includes(o) ? loosePower(p, o, c.purpose) : 0);
      takeLoose(o, own); domainLeft -= own;
      const universal = Math.min(anyLeft, loosePower(p, o, c.purpose));
      takeLoose(o, universal); anyLeft -= universal;
    }
    const forDomain = p.wicks.filter(w => allowed.includes(w.order)).sort((a, b) => Number(b.spent) - Number(a.spent) || count(b.order) - count(a.order)).slice(0, domainLeft);
    const used = new Set(forDomain.map(w => w.uid));
    const forAny = p.wicks.filter(w => !used.has(w.uid)).sort((a, b) => Number(b.spent) - Number(a.spent) || count(b.order) - count(a.order)).slice(0, anyLeft);
    for (const w of [...forDomain, ...forAny]) used.add(w.uid);
    const energy = p.wicks.filter(w => !w.spent).sort((a, b) => Number(used.has(b.uid)) - Number(used.has(a.uid)) || count(b.order) - count(a.order)).slice(0, Math.max(0, c.embers - p.embers));
    for (const w of energy) this.useWick(seat, w.uid, 'ember');
    p.embers -= c.embers;
    for (const w of [...forDomain, ...forAny]) this.useWick(seat, w.uid, 'glint');
    // useWick adds Power; remove precisely what this price consumed.
    for (const o of ORDERS) {
      const produced = [...forDomain, ...forAny].filter(w => w.order === o).length;
      p.glints[o] -= produced;
    }
    if (domainLeft !== forDomain.length || anyLeft !== forAny.length || p.embers < 0) throw new Error('Internal error: unpayable cost.');
  }
  private dropLoose(): void {
    for (const p of this.s.players) { p.embers = 0; p.glints = { kiln: 0, moss: 0, tide: 0, hush: 0, body: 0, order: 0 }; p.spellPower = { kiln: 0, moss: 0, tide: 0, hush: 0, body: 0, order: 0 }; }
  }

  // ---- reading the board
  row(place: Place, seat: Seat): UnitInst[] { return unitsAt(this.s, seat, place); }
  placeOf(u: UnitInst): Place | null { return findUnit(this.s, u.uid)?.place ?? null; }
  power(u: UnitInst): number { return powerOf(this.s, u, this.placeOf(u) ?? 'camp'); }
  allies(seat: Seat): UnitInst[] { return PLACES.flatMap((p) => this.row(p, seat)); }

  // ---- the stack
  push(item: Omit<StackItem, 'id' | 'targets'> & { targets?: Target[] }): void {
    if (this.s.standoff && !this.s.stack.length) this.s.standoff.acted = true;
    this.place({ targets: [], ...item, id: this.s.nextUid++ });
  }
  private place(it: StackItem): void {
    this.s.stack.push(it);
    this.s.passes = 0; this.s.active = it.seat;
    this.events.push({ t: 'stack', item: copyItem(it) });
  }
  /** A trigger waits in `arriving` until everything that happens at the same moment is known. */
  private fire(item: Omit<StackItem, 'id' | 'targets' | 'kind'>): void {
    if (++this.fired > RULES.triggerCap) return;
    this.s.arriving.push({ targets: [], ...item, kind: 'trigger', id: this.s.nextUid++ });
  }
  trigger(name: TriggerName, u: UnitInst, place: Place, onlyAt?: SiteIndex, value?: number): void {
    if (!FX[u.def]?.on?.[name]) return;
    const d = CARD[u.def], spec = name === 'other' ? 'none' : FX[u.def]?.targetOn?.[name] ?? d.target;
    this.fire({ seat: u.owner, def: u.def, source: u.uid, trigger: name, place, ...(onlyAt === undefined ? {} : { onlyAt }), ...(spec === 'none' ? {} : { needs: spec }), ...(d.may ? { may: true } : {}), ...(value === undefined ? {} : { value }) });
  }
  /** Triggers that come from keywords. */
  private keyTrigger(name: 'omen' | 'fade' | 'deft' | 'snatch' | 'forage', seat: Seat, card: CardInst, place: Place, value?: number, onlyAt?: SiteIndex): void {
    this.fire({ seat, def: card.def, source: card.uid, trigger: name, place, ...(value === undefined ? {} : { value }), ...(name === 'deft' ? { needs: 'mytool' as const, may: true } : name === 'snatch' ? { needs: 'ally' as const } : {}), ...(onlyAt === undefined ? {} : { onlyAt }) });
  }
  arrived(u: UnitInst, place: Place, onlyAt?: SiteIndex): void {
    this.trigger('arrive', u, place, onlyAt);
    if (u.keywords.omen) this.keyTrigger('omen', u.owner, u, place);
    if (u.keywords.deft) this.keyTrigger('deft', u.owner, u, place, undefined, onlyAt);
  }
  toolArrived(seat: Seat, t: ToolInst): void {
    const k = CARD[t.def].keywords;
    if (k?.snatch) this.keyTrigger('snatch', seat, t, 'camp');
    if (k?.omen) this.keyTrigger('omen', seat, t, 'camp');
  }
  siteTrigger(name: TriggerName, seat: Seat, site: SiteIndex): void {
    const def = this.s.sites[site].def;
    if (SITE_FX[def]?.on?.[name]) this.fire({ seat, def, source: null, trigger: name, place: site, ...(SITE_FX[def]?.target ? { needs: SITE_FX[def].target! } : {}) });
  }
  wardenTrigger(seat: Seat, source: number | null = null): void {
    this.fire({ seat, def: this.s.players[seat].warden, source, trigger: 'other' });
  }
  /** Puts waiting triggers on the stack: the turn player's first, each player's in the order they choose. */
  private settleTriggers(): void {
    const s = this.s;
    for (const seat of [s.turnSeat, other(s.turnSeat)]) {
      const mine = s.arriving.filter((i) => i.seat === seat);
      if (!mine.length) continue;
      const kinds = new Set(mine.filter((i) => i.trigger !== 'forage').map((i) => `${i.def} ${i.trigger} ${i.place}`));
      if (kinds.size > 1) { s.pending = { kind: 'order', seat, items: mine.map((i) => i.id) }; return; }
      this.putTriggers(mine.map((i) => i.id));
    }
  }
  /** First in the list happens first, so it goes on top. */
  putTriggers(ids: number[]): void {
    const list = ids.map((id) => this.s.arriving.find((i) => i.id === id)!);
    this.s.arriving = this.s.arriving.filter((i) => !ids.includes(i.id));
    for (const it of list.reverse()) this.place(it);
  }
  /** Takes a trigger off the stack that was turned down or has nothing to pick. */
  drop(it: StackItem, declined: boolean): void {
    const s = this.s;
    s.stack = s.stack.filter((i) => i !== it);
    s.passes = 0;
    if (s.stack.length) s.active = s.stack[s.stack.length - 1].seat;
    this.events.push({ t: 'resolve', id: it.id, def: it.def, ...(declined ? { declined } : { fizzled: true }) });
  }
  resolveTop(): void {
    const s = this.s, it = s.stack.pop()!;
    const runs = [{ mode: it.mode, targets: it.targets }, ...(it.again ? [{ mode: it.again.mode, targets: it.again.targets ?? [] }] : [])];
    const plan = runs.map((run) => {
      const slots = CARD[it.def]?.variableTargets ? run.targets.map(() => 'unit' as const) : itemSlots(it, run.mode);
      return { mode: run.mode, targets: run.targets, any: run.targets.length > 0, live: run.targets.filter((t, k) => targetsFor(s, it, slots[k] ?? 'none').some((l) => sameTarget(l, t))) };
    });
    this.events.push({ t: 'resolve', id: it.id, def: it.def, ...(plan.every((p) => p.any && !p.live.length) ? { fizzled: true } : {}) });
    const src = it.source === null ? null : findUnit(s, it.source);
    for (const [k, run] of plan.entries()) {
      // the second run looks again: the first may have removed its targets
      const live = k ? run.live.filter((t) => itemSlots(it, run.mode).some((x) => targetsFor(s, it, x).some((l) => sameTarget(l, t)))) : run.live, t = live[0];
      const units = live.flatMap((x) => (x.kind === 'unit' ? [findUnit(s, x.uid)!.unit] : []));
      const ctx = {
        item: it, seat: it.seat, mode: run.mode ?? 0, units, unit: units[0], site: t?.kind === 'site' ? t.site : undefined, stop: t?.kind === 'item' ? t.id : undefined,
        tool: t?.kind === 'tool' ? t.uid : undefined, card: t?.kind === 'card' ? t.uid : undefined, self: src?.unit,
      };
      if (it.kind === 'power') WARDEN_FX[it.def]!.power!(this, ctx);
      else if (it.kind === 'rite') FX[it.def]?.rite?.(this, ctx);
      else if (it.kind === 'stir') {
        const activation = FX[it.def]?.activate;
        if (activation && src) activation.effect(this, ctx);
        else if (src && !src.unit.stirred) { src.unit.stirred = true; this.events.push({ t: 'stir', uid: src.unit.uid }); }
      }
      else if (it.kind === 'fit' || it.trigger === 'snatch') this.fit(it.seat, it.source!, units[0]);
      else if (it.trigger === 'deft') { if (ctx.tool !== undefined) this.fit(it.seat, ctx.tool, src?.unit); }
      else if (it.trigger === 'take' && FX[it.def]?.trashOnTake) {
        const card = s.players[it.seat].discard.find(c => c.uid === it.source && c.def === it.def);
        const recursion = FX[it.def]?.trashOnTake;
        if (card && recursion) this.askDiscard(it.seat, recursion.discardCost, card);
      }
      else if (it.trigger === 'fade') this.kill(src?.unit);
      else if (it.trigger === 'forage') this.learn(it.seat, it.value ?? 1);
      else if (it.trigger === 'omen') { if (s.players[it.seat].deck.length) s.pending = { kind: 'omen', seat: it.seat }; }
      else (FX[it.def] ?? SITE_FX[it.def] ?? WARDEN_FX[it.def])?.on?.[it.trigger!]?.(this, ctx);
    }
    if (it.kind === 'rite') this.shelve(it);
    s.passes = 0;
    if (s.stack.length) s.active = s.stack[s.stack.length - 1].seat;
  }
  /** A rite that is done goes to the discard, or out of the game if it was played from there. */
  private shelve(it: StackItem): void {
    const p = this.s.players[it.seat];
    (it.ebbed ? p.lost : p.discard).push({ uid: it.source!, def: it.def });
  }
  learn(seat: Seat, amount: number): void {
    const p = this.s.players[seat];
    p.lore += amount;
    this.events.push({ t: 'lore', seat, amount, total: p.lore });
  }
  omen(seat: Seat, under: boolean): void {
    const p = this.s.players[seat], card = under ? p.deck.shift() : undefined;
    if (card) p.deck.push(card);
    this.events.push({ t: 'omen', seat, under });
  }
  /** In a standoff the other player acts next. */
  handOver(): void {
    const f = this.s.standoff;
    if (f) { f.focus = other(f.focus); f.passes = 0; }
  }
  stopItem(id: number): void {
    const s = this.s, it = s.stack.find((i) => i.id === id);
    if (!it) return;
    s.stack = s.stack.filter((i) => i !== it);
    this.shelve(it);
    this.events.push({ t: 'resolve', id, def: it.def, fizzled: true });
  }

  // ---- changing units
  damage(u: UnitInst | undefined, n: number, clash = false): void {
    const place = u && this.placeOf(u);
    if (!u || n <= 0 || place === null || place === undefined) return;
    u.damage += n;
    this.events.push({ t: 'damage', uid: u.uid, amount: n });
    if (clash || u.damage >= powerOf(this.s, u, place)) return;
    if (FX[u.def]?.wakes === 'hurt') this.trigger('other', u, place);
    WARDEN_FX[this.s.players[u.owner].warden]?.allyHurt?.(this, u);
  }
  heal(u: UnitInst): void { u.damage = 0; }
  private healAll(): void {
    for (const seat of [0, 1] as const) for (const u of this.allies(seat)) u.damage = 0;
    this.events.push({ t: 'heal' });
  }
  notch(u: UnitInst | undefined): void {
    if (!u || (u.notch > 0 && !FX[u.def]?.multiBuff)) return;
    u.notch++;
    this.events.push({ t: 'buff', uid: u.uid, power: 1, notch: true });
  }
  lasting(u: UnitInst | undefined, power: number): void {
    if (!u || !power) return;
    u.power += power;
    this.events.push({ t: 'buff', uid: u.uid, power });
  }
  temp(u: UnitInst | undefined, power: number, floor = 0): void {
    if (!u || !power) return;
    u.tempPower += power;
    u.tempFloor = Math.max(u.tempFloor, floor);
    this.events.push({ t: 'buff', uid: u.uid, power, temp: true });
  }
  tempFloor(u: UnitInst | undefined, floor: number): void {
    if (u) u.tempFloor = Math.max(u.tempFloor, floor);
  }
  tempKeyword(u: UnitInst, k: Keyword, value = 1): void {
    u.tempKeywords[k] = (u.tempKeywords[k] ?? 0) + value;
    this.events.push({ t: 'keyword', uid: u.uid, keyword: k, value });
  }
  daze(u: UnitInst | undefined): void {
    if (!u || u.dazed) return;
    u.dazed = true;
    this.events.push({ t: 'daze', uid: u.uid });
  }
  ready(u: UnitInst | undefined): void {
    if (!u?.spent) return;
    u.spent = false;
    this.events.push({ t: 'ready', uid: u.uid });
  }
  /** Takes a unit off its place; its tools go back to camp. */
  private lift(u: UnitInst): Place | null {
    const place = this.placeOf(u);
    if (place === null) return null;
    const row = this.row(place, u.owner);
    row.splice(row.indexOf(u), 1);
    return place;
  }
  private dropTools(u: UnitInst): void {
    for (const tool of u.tools) {
      this.s.players[u.owner].tools.push(tool);
      this.events.push({ t: 'tool', seat: u.owner, tool: { ...tool }, unit: null });
    }
    u.tools = [];
  }
  /** Destroys a tool wherever it is. */
  breakTool(uid: number | undefined): void {
    const f = uid === undefined ? null : findTool(this.s, uid);
    if (!f) return;
    const p = this.s.players[f.seat];
    if (f.unit) f.unit.tools = f.unit.tools.filter((t) => t !== f.tool); else p.tools = p.tools.filter((t) => t !== f.tool);
    p.discard.push({ uid: f.tool.uid, def: f.tool.def });
    this.events.push({ t: 'toolLost', seat: f.seat, uid: f.tool.uid, def: f.tool.def });
  }
  /** Out of the game. This is not dying. */
  lose(u: UnitInst | undefined): void {
    if (!u || this.lift(u) === null) return;
    this.dropTools(u);
    if (!CARD[u.def].token) this.s.players[u.owner].lost.push({ uid: u.uid, def: u.def });
    this.events.push({ t: 'lost', uid: u.uid, def: u.def, seat: u.owner });
  }
  /** `along`: units dying at the same moment, which cannot see each other die. */
  kill(u: UnitInst | undefined, along: readonly UnitInst[] = []): void {
    const place = u ? this.lift(u) : null;
    if (!u || place === null) return;
    this.dropTools(u);
    if (!CARD[u.def].token) this.s.players[u.owner].discard.push({ uid: u.uid, def: u.def });
    this.events.push({ t: 'death', uid: u.uid, def: u.def, seat: u.owner, place });
    this.trigger('lastLight', u, place);
    if (place !== 'camp') this.siteTrigger('lastLight', u.owner, place);
    WARDEN_FX[this.s.players[u.owner].warden]?.allyDeath?.(this, u.owner);
    for (const seat of [0, 1] as const) for (const w of this.allies(seat)) if (w.owner === u.owner && FX[w.def]?.wakes === 'allyDeath' && !along.includes(w)) this.trigger('other', w, this.placeOf(w)!, undefined, u.uid);
  }
  bounce(u: UnitInst | undefined): void {
    if (!u || this.lift(u) === null) return;
    this.dropTools(u);
    this.events.push({ t: 'bounce', uid: u.uid, def: u.def, seat: u.owner });
    if (!CARD[u.def].token) this.s.players[u.owner].hand.push({ uid: u.uid, def: u.def });
  }
  /** Back to camp without it counting as a move. */
  recall(units: UnitInst[]): void {
    const list = units.filter((u) => this.placeOf(u) !== null && this.placeOf(u) !== 'camp');
    for (const u of list) { this.lift(u); this.s.players[u.owner].camp.push(u); }
    if (list.length) this.events.push({ t: 'move', seat: list[0].owner, uids: list.map((u) => u.uid), to: 'camp', recall: true });
  }
  summon(seat: Seat, card: CardInst, place: Place, ready = false): UnitInst {
    const def = CARD[card.def];
    const u: UnitInst = {
      uid: card.uid, def: def.id, owner: seat, power: def.power ?? 0, notch: 0, tempPower: 0, tempFloor: 0, damage: 0,
      keywords: { ...def.keywords }, tempKeywords: {}, tools: [], spent: !ready, stirred: false, dazed: false,
    };
    this.row(place, seat).push(u);
    this.events.push({ t: 'summon', seat, unit: copyUnit(u), place });
    return u;
  }
  /** Attaches a tool of `seat`, taking it from another unit if need be. */
  fit(seat: Seat, uid: number, u: UnitInst | undefined): void {
    const f = findTool(this.s, uid);
    if (!f || !u || f.seat !== seat || f.unit === u) return;
    const p = this.s.players[seat];
    if (f.unit) f.unit.tools = f.unit.tools.filter((t) => t !== f.tool); else p.tools = p.tools.filter((t) => t !== f.tool);
    u.tools.push(f.tool);
    this.events.push({ t: 'tool', seat, tool: { ...f.tool }, unit: u.uid });
  }
  move(units: UnitInst[], to: Place, standard = false): void {
    const seat = units[0].owner;
    for (const u of units) { this.lift(u); if (standard) u.spent = true; this.row(to, seat).push(u); }
    this.events.push({ t: 'move', seat, uids: units.map((u) => u.uid), to });
    WARDEN_FX[this.s.players[seat].warden]?.allyMove?.(this, units[0]);
    if (to !== 'camp' && this.s.sites[to].holder !== seat) this.s.standoffs.push(to);
  }

  // ---- cairns
  private setHolder(site: SiteIndex, seat: Seat | null): void {
    const x = this.s.sites[site];
    if (x.holder === seat) return;
    x.holder = seat;
    this.events.push({ t: 'holder', site, seat });
  }
  private take(site: SiteIndex, seat: Seat): void {
    const x = this.s.sites[site], p = this.s.players[seat];
    this.setHolder(site, seat);
    if (x.scored[seat]) return;
    x.scored[seat] = true;
    if (p.light + RULES.takeLight >= RULES.lightToWin && !this.s.sites.every((y) => y.scored[seat])) {
      this.events.push({ t: 'lightDenied', seat, site });
      this.draw(seat, 1);
    } else this.light(seat, RULES.takeLight, 'take', site);
    this.scored('take', seat, site);
    for (const card of p.discard.slice()) if (FX[card.def]?.trashOnTake) this.fire({ seat, def: card.def, source: card.uid, trigger: 'take', place: site, may: true });
  }
  private scored(name: 'take' | 'hold', seat: Seat, site: SiteIndex): void {
    for (const u of this.row(site, seat).slice()) {
      this.trigger(name, u, site);
      const n = keywordOf(this.s, u, site, 'forage');
      if (n) this.keyTrigger('forage', seat, u, site, n);
    }
    this.siteTrigger(name, seat, site);
  }
  private startStandoff(site: SiteIndex): void {
    const mover = this.s.turnSeat;
    if (!this.row(site, mover).length || this.s.sites[site].holder === mover) return;
    this.s.standoff = { site, mover, focus: mover, passes: 0, clash: false, dividing: false, struck: false, acted: false, met: [] };
    this.s.assigned = [null, null];
    this.events.push({ t: 'standoff', site, mover });
    this.siteTrigger('other', mover, site);
    this.meet();
  }
  /** Sets attackers and defenders once both sides stand here, and again for units that come later. True if something triggered. */
  private meet(): boolean {
    const f = this.s.standoff!, foe = other(f.mover);
    if (!f.clash && (!this.row(f.site, f.mover).length || !this.row(f.site, foe).length)) return false;
    f.clash = true;
    for (const seat of [f.mover, foe]) for (const u of this.row(f.site, seat).slice()) if (!f.met.includes(u.uid)) {
      f.met.push(u.uid);
      this.trigger(seat === f.mover ? 'attack' : 'defend', u, f.site);
      if (seat === f.mover && this.s.sites[f.site].holder === foe && WARDEN_FX[this.s.players[foe].warden]?.onEnemyAttack) this.wardenTrigger(foe, u.uid);
    }
    return this.s.arriving.length > 0;
  }
  /** After both have passed: ask for damage orders where they matter, then strike. True while someone must choose. */
  private divide(): boolean {
    const s = this.s, f = s.standoff!;
    f.dividing = true;
    for (const seat of [f.mover, other(f.mover)]) {
      if (s.assigned[seat]) continue;
      const foes = this.row(f.site, other(seat)), total = strikeTotal(s, seat, f.site);
      const all = foes.reduce((n, u) => n + toFell(s, u, f.site), 0);
      if (foes.length < 2 || total === 0 || total >= all) { s.assigned[seat] = defaultOrder(s, other(seat), f.site); continue; }
      s.pending = { kind: 'assign', seat, site: f.site, total };
      s.active = seat;
      return true;
    }
    return false;
  }
  private strike(): void {
    const s = this.s, f = s.standoff!, foe = other(f.mover), hits: [UnitInst, number][] = [];
    const totals = [strikeTotal(s, 0, f.site), strikeTotal(s, 1, f.site)];
    this.events.push({ t: 'clash', site: f.site, attack: totals[f.mover], defend: totals[foe] });
    for (const seat of [f.mover, foe]) {
      let left = totals[seat];
      const row = this.row(f.site, other(seat)), order = s.assigned[seat]!.map((id) => row.find((u) => u.uid === id)!);
      order.forEach((u, i) => {
        const n = i === order.length - 1 ? left : Math.min(left, toFell(s, u, f.site));
        if (n > 0) hits.push([u, n]);
        left -= n;
      });
    }
    for (const [u, n] of hits) this.damage(u, n, true);
    this.bury();
  }
  private endStandoff(): void {
    const s = this.s, f = s.standoff!, foe = other(f.mover);
    s.standoff = null; s.assigned = [null, null];
    const mine = this.row(f.site, f.mover).length > 0, theirs = this.row(f.site, foe).length > 0;
    if (mine && theirs) s.standoffs.unshift(f.site); // someone joined after the blows: it starts again
    else if (mine) this.take(f.site, f.mover);
    else if (!theirs) this.setHolder(f.site, null);
    else if (s.sites[f.site].holder !== foe) this.take(f.site, foe);
  }

  // ---- housekeeping
  private bury(): void {
    const dead: UnitInst[] = [];
    for (const place of PLACES) for (const seat of [this.s.turnSeat, other(this.s.turnSeat)]) for (const u of this.row(place, seat)) if (u.damage >= 1 && u.damage >= powerOf(this.s, u, place)) dead.push(u);
    for (const u of dead) this.kill(u, dead);
  }
  private checkWin(): boolean {
    const s = this.s, [a, b] = [s.players[0].light, s.players[1].light];
    if (s.phase !== 'over' && Math.max(a, b) >= RULES.lightToWin && a !== b) this.end(a > b ? 0 : 1, 'light');
    return s.phase === 'over';
  }
  private tidy(): void {
    const s = this.s;
    this.bury();
    for (const i of SITES2) {
      const x = s.sites[i];
      if (x.holder !== null && !x.units[x.holder].length && !s.stack.length && !s.arriving.length && s.standoff?.site !== i && !s.standoffs.includes(i)) this.setHolder(i, null);
      if (x.buried && x.holder !== x.buried.seat && s.standoff?.site !== i) {
        const { seat, card } = x.buried;
        x.buried = null;
        s.players[seat].discard.push(card);
        this.events.push({ t: 'unearth', seat, def: card.def, site: i });
      }
    }
  }
  end(winner: Seat, reason: NonNullable<GameState['endReason']>): void {
    this.s.phase = 'over'; this.s.winner = winner; this.s.endReason = reason; this.s.pending = null;
    this.events.push({ t: 'gameOver', winner, reason });
  }

  // ---- the turn machine
  startTurn(seat: Seat): void {
    const s = this.s, p = s.players[seat];
    s.phase = 'day'; s.step = 'dawn'; s.turn++; s.turnSeat = s.active = seat; s.passes = 0;
    this.events.push({ t: 'turnStart', turn: s.turn, seat });
    for (const x of s.sites) x.scored = [false, false];
    for (const q of s.players) { q.once = []; q.played = 0; }
    p.wardenSpent = false;
    for (const w of p.wicks) w.spent = false;
    for (const t of p.tools) t.spent = false;
    for (const u of this.allies(seat)) { u.spent = false; for (const t of u.tools) t.spent = false; }
    for (const u of this.allies(seat)) if (keywordOf(s, u, this.placeOf(u)!, 'fleeting')) this.keyTrigger('fade', seat, u, this.placeOf(u)!);
    if (WARDEN_FX[p.warden]?.onBeginning) this.wardenTrigger(seat);
    for (const place of PLACES) for (const u of this.row(place, seat).slice()) this.trigger('dawn', u, place);
    for (const site of SITES2) this.siteTrigger('dawn', seat, site);
  }
  /** Runs everything that needs no decision and stops at the next one, with `active` set to whoever must make it. */
  advance(): void {
    const s = this.s;
    for (let guard = 0; guard < 10_000; guard++) {
      if (s.phase !== 'day') return;
      if (s.pending?.kind === 'discard' && !s.players[s.pending.seat].hand.length) {
        const q = s.pending;
        s.pending = null;
        this.completeDiscard(q.seat, q.returnCard);
      }
      this.tidy();
      if (this.checkWin()) return;
      if (s.pending) { s.active = s.pending.seat; return; }
      if (s.arriving.length) { this.settleTriggers(); continue; }
      const asks = s.stack.find((i) => i.needs || i.may);
      if (asks) {
        if (!asks.needs) s.pending = { kind: 'may', seat: asks.seat, item: asks.id };
        else if (choicesFor(s, asks).length) s.pending = { kind: 'target', seat: asks.seat, item: asks.id };
        else this.drop(asks, false);
        continue;
      }
      if (s.stack.length) return;
      if (s.standoff) {
        const f = s.standoff;
        if (f.struck) { this.endStandoff(); continue; }
        if (f.acted) { f.acted = false; this.handOver(); }
        if (!f.dividing && this.meet()) continue;
        s.active = f.focus;
        if (f.passes < 2) return;
        if (f.clash && this.row(f.site, 0).length && this.row(f.site, 1).length) {
          if (this.divide()) return;
          this.strike();
          this.healAll();
          if (this.row(f.site, other(f.mover)).length) this.recall(this.row(f.site, f.mover).slice());
          f.struck = true;
          continue;
        }
        this.endStandoff();
        continue;
      }
      if (s.standoffs.length) { this.startStandoff(s.standoffs.shift()!); continue; }
      const seat = s.turnSeat;
      s.active = seat;
      if (s.step === 'day') return;
      if (s.step === 'dawn') {
        s.step = 'score';
        for (const i of SITES2) {
          if (s.sites[i].holder !== seat || s.sites[i].scored[seat]) continue;
          s.sites[i].scored[seat] = true;
          this.light(seat, RULES.holdLight, 'hold', i);
          this.scored('hold', seat, i);
        }
      } else if (s.step === 'score') {
        s.step = 'kindle';
        this.kindle(seat, RULES.kindlePerTurn + (s.turn === 2 ? RULES.secondPlayerWicks : 0));
        this.draw(seat, RULES.drawPerTurn);
      } else if (s.step === 'kindle') {
        s.step = 'day';
        this.dropLoose();
      } else if (s.step === 'dusk') {
        s.step = 'end';
        for (const place of PLACES) for (const u of this.row(place, seat).slice()) this.trigger('dusk', u, place);
      } else {
        this.healAll();
        for (const x of [0, 1] as const) for (const u of this.allies(x)) { u.tempPower = 0; u.tempFloor = 0; u.tempKeywords = {}; u.dazed = false; }
        this.dropLoose();
        this.startTurn(other(seat));
      }
    }
    throw new Error('the turn machine does not settle');
  }
}
export type { Keywords };
