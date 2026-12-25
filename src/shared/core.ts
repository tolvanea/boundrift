/** Mutable working copy of a game: the turn machine plus the primitives card effects are built from. Internal to the engine. */
import { CARD } from './cards.ts';
import { FX, SITE_FX, WARDEN_FX } from './effects.ts';
import { RULES } from './rules.ts';
import type {
  CardInst, GameEvent, GameState, Keyword, Keywords, Place, PlayerState, Seat, SiteIndex, SiteState, StackItem, Target, TargetSpec, ToolInst, TriggerName, UnitInst, WickOrder,
} from './types.ts';
import { WARDEN } from './wardens.ts';

export const other = (s: Seat): Seat => (s === 0 ? 1 : 0);
export const SITES2: readonly SiteIndex[] = [0, 1];
export const PLACES: readonly Place[] = ['camp', 0, 1];

const copyUnit = (u: UnitInst): UnitInst => ({ ...u, keywords: { ...u.keywords }, tempKeywords: { ...u.tempKeywords }, tools: u.tools.map((t) => ({ ...t })) });
const copyPlayer = (p: PlayerState): PlayerState => ({
  ...p, deck: p.deck.slice(), hand: p.hand.slice(), discard: p.discard.slice(), wickDeck: p.wickDeck.slice(), wicks: p.wicks.map((w) => ({ ...w })),
  camp: p.camp.map(copyUnit), tools: p.tools.map((t) => ({ ...t })), glints: { ...p.glints }, once: p.once.slice(),
});
export const copySite = (s: SiteState): SiteState => ({ ...s, units: [s.units[0].map(copyUnit), s.units[1].map(copyUnit)], scored: [...s.scored], buried: s.buried && { ...s.buried } });
export const cloneState = (s: GameState): GameState => ({
  ...s, stack: s.stack.map((i) => ({ ...i, targets: i.targets.slice() })), pending: s.pending && { ...s.pending }, standoff: s.standoff && { ...s.standoff },
  standoffs: s.standoffs.slice(), assigned: [...s.assigned], players: [copyPlayer(s.players[0]), copyPlayer(s.players[1])], sites: [copySite(s.sites[0]), copySite(s.sites[1])],
});

type Board = Pick<GameState, 'players' | 'sites' | 'standoff'>;
export const unitsAt = (s: Pick<GameState, 'players' | 'sites'>, seat: Seat, place: Place): UnitInst[] => (place === 'camp' ? s.players[seat].camp : s.sites[place].units[seat]);
export function findUnit(s: Pick<GameState, 'players' | 'sites'>, uid: number): { unit: UnitInst; place: Place } | null {
  for (const place of PLACES) for (const seat of [0, 1] as const) for (const unit of unitsAt(s, seat, place)) if (unit.uid === uid) return { unit, place };
  return null;
}
/** Value of a keyword right now: printed, lasting, this turn, from tools, from the cairn and from the warden. */
export function keywordOf(s: Board, u: UnitInst, place: Place, k: Keyword): number {
  let n = (u.keywords[k] ?? 0) + (u.tempKeywords[k] ?? 0);
  for (const t of u.tools) n += CARD[t.def]?.keywords?.[k] ?? 0;
  if (place !== 'camp') n += SITE_FX[s.sites[place].def]?.gives?.[k] ?? 0;
  return n + (WARDEN_FX[s.players[u.owner].warden]?.gives?.(u)?.[k] ?? 0);
}
/** Damage it deals and damage that fells it, with charge or brace while it takes part in a clash. */
export function powerOf(s: Board, u: UnitInst, place: Place): number {
  let n = u.power + u.tempPower + (u.notch ? 1 : 0);
  for (const t of u.tools) n += CARD[t.def]?.power ?? 0;
  if (s.standoff?.clash && s.standoff.site === place) n += keywordOf(s, u, place, u.owner === s.standoff.mover ? 'charge' : 'brace');
  return Math.max(0, n);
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

/** What a stack item may pick. */
export const specOf = (i: Pick<StackItem, 'kind' | 'def'>): TargetSpec => (i.kind === 'power' ? WARDEN[i.def].power.target : CARD[i.def]?.target ?? 'none');
export type Source = Pick<StackItem, 'seat' | 'kind' | 'def' | 'source' | 'place' | 'onlyAt' | 'id'>;
/** Every target allowed by the text, ignoring what wary would cost. */
export function targetsFor(s: GameState, src: Source, spec: TargetSpec): Target[] {
  const fx = src.kind === 'power' ? undefined : FX[src.def], out: Target[] = [];
  if (spec === 'site') return SITES2.filter((i) => src.onlyAt === undefined || i === src.onlyAt).map((site) => ({ kind: 'site', site }));
  if (spec === 'rite') return s.stack.filter((i) => i.kind === 'rite' && i.id !== src.id && (fx?.allowItem?.(i) ?? true)).map((i) => ({ kind: 'item', id: i.id }));
  if (spec === 'none') return out;
  for (const place of PLACES) for (const owner of [0, 1] as const) {
    if ((spec === 'ally' && owner !== src.seat) || (spec === 'enemy' && owner === src.seat) || (src.onlyAt !== undefined && place !== src.onlyAt)) continue;
    if (src.kind === 'power' && WARDEN_FX[src.def]?.atCairnOnly && place === 'camp') continue;
    for (const u of unitsAt(s, owner, place)) if (fx?.allowUnit?.(s, src, u, place) ?? true) out.push({ kind: 'unit', uid: u.uid });
  }
  return out;
}
/** Extra glints of any order for the enemy units picked. */
export const waryCost = (s: GameState, seat: Seat, targets: readonly Target[]): number => targets.reduce((n, t) => {
  const f = t.kind === 'unit' ? findUnit(s, t.uid) : null;
  return n + (f && f.unit.owner !== seat ? keywordOf(s, f.unit, f.place, 'wary') : 0);
}, 0);

// ---------------------------------------------------------------- paying
export interface Price { embers: number; marks: number; order: WickOrder | null; any: number }
const ORDERS: readonly WickOrder[] = ['kiln', 'moss', 'tide', 'hush'];
export function canPay(p: PlayerState, c: Price): boolean {
  if (p.embers + p.wicks.filter((w) => !w.spent).length < c.embers) return false;
  const own = c.order ? p.glints[c.order] + p.wicks.filter((w) => w.order === c.order).length : 0;
  const all = ORDERS.reduce((n, o) => n + p.glints[o], 0) + p.wicks.length;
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
  discardOldest(seat: Seat): void {
    const p = this.s.players[seat], card = p.hand.shift();
    if (card) p.discard.push(card);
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
  /** Pays from what is loose first, then from wicks, keeping as many ready wicks as possible. The price must be payable. */
  pay(seat: Seat, c: Price): void {
    const p = this.s.players[seat], short = Math.max(0, c.order ? c.marks - p.glints[c.order] : 0);
    const count = (o: WickOrder): number => p.wicks.filter((w) => w.order === o).length;
    while (p.embers < c.embers) {
      const ready = p.wicks.filter((w) => !w.spent), spentOwn = p.wicks.filter((w) => w.spent && w.order === c.order).length;
      const own = spentOwn < short ? ready.find((w) => w.order === c.order) : undefined;
      this.useWick(seat, (own ?? ready.sort((a, b) => count(b.order) - count(a.order))[0]).uid, 'ember');
    }
    p.embers -= c.embers;
    const give = (o: WickOrder | null): WickOrder => {
      const l = p.wicks.filter((w) => !o || w.order === o).sort((a, b) => Number(b.spent) - Number(a.spent) || count(b.order) - count(a.order));
      this.useWick(seat, l[0].uid, 'glint');
      return l[0].order;
    };
    if (c.order) {
      while (p.glints[c.order] < c.marks) give(c.order);
      p.glints[c.order] -= c.marks;
    }
    for (let i = 0; i < c.any; i++) p.glints[ORDERS.find((o) => p.glints[o] > 0) ?? give(null)]--;
  }
  private dropLoose(): void {
    for (const p of this.s.players) { p.embers = 0; p.glints = { kiln: 0, moss: 0, tide: 0, hush: 0 }; }
  }

  // ---- reading the board
  row(place: Place, seat: Seat): UnitInst[] { return unitsAt(this.s, seat, place); }
  placeOf(u: UnitInst): Place | null { return findUnit(this.s, u.uid)?.place ?? null; }
  power(u: UnitInst): number { return powerOf(this.s, u, this.placeOf(u) ?? 'camp'); }
  allies(seat: Seat): UnitInst[] { return PLACES.flatMap((p) => this.row(p, seat)); }

  // ---- the stack
  push(item: Omit<StackItem, 'id' | 'targets'> & { targets?: Target[] }): void {
    if (++this.fired > RULES.triggerCap) return;
    const it: StackItem = { targets: [], ...item, id: this.s.nextUid++ };
    this.s.stack.push(it);
    this.s.passes = 0; this.s.active = it.seat;
    this.events.push({ t: 'stack', item: { ...it, targets: it.targets.slice() } });
  }
  trigger(name: TriggerName, u: UnitInst, place: Place, onlyAt?: SiteIndex): void {
    if (!FX[u.def]?.on?.[name]) return;
    const spec = CARD[u.def].target;
    this.push({ seat: u.owner, kind: 'trigger', def: u.def, source: u.uid, trigger: name, place, ...(onlyAt === undefined ? {} : { onlyAt }), ...(spec === 'none' ? {} : { needs: spec }) });
  }
  private siteTrigger(name: TriggerName, seat: Seat, site: SiteIndex): void {
    const def = this.s.sites[site].def;
    if (SITE_FX[def]?.on?.[name]) this.push({ seat, kind: 'trigger', def, source: null, trigger: name, place: site });
  }
  resolveTop(): void {
    const s = this.s, it = s.stack.pop()!;
    const src = { ...it }, spec = it.kind === 'trigger' && !CARD[it.def] ? 'none' : specOf(it);
    const legal = targetsFor(s, src, spec), picked = it.targets.filter((t) => legal.some((l) => JSON.stringify(l) === JSON.stringify(t)));
    const lost = spec !== 'none' && !picked.length;
    this.events.push({ t: 'resolve', id: it.id, def: it.def, ...(lost ? { fizzled: true } : {}) });
    const t = picked[0], ctx = {
      item: it, seat: it.seat, unit: t?.kind === 'unit' ? findUnit(s, t.uid)!.unit : undefined, site: t?.kind === 'site' ? t.site : undefined, stop: t?.kind === 'item' ? t.id : undefined,
      self: it.source === null ? undefined : findUnit(s, it.source)?.unit,
    };
    if (it.kind === 'power') WARDEN_FX[it.def]!.power(this, ctx);
    else if (it.kind === 'rite') {
      FX[it.def]?.rite?.(this, ctx);
      s.players[it.seat].discard.push({ uid: it.source!, def: it.def });
    } else (FX[it.def] ?? SITE_FX[it.def])?.on?.[it.trigger!]?.(this, ctx);
    s.passes = 0;
    if (s.stack.length) s.active = s.stack[s.stack.length - 1].seat;
    else if (s.standoff && it.kind !== 'trigger') this.handOver();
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
    s.players[it.seat].discard.push({ uid: it.source!, def: it.def });
    this.events.push({ t: 'resolve', id, def: it.def, fizzled: true });
  }

  // ---- changing units
  damage(u: UnitInst | undefined, n: number, clash = false): void {
    const place = u && this.placeOf(u);
    if (!u || n <= 0 || place === null || place === undefined) return;
    u.damage += n;
    this.events.push({ t: 'damage', uid: u.uid, amount: n });
    if (clash || u.damage >= powerOf(this.s, u, place)) return;
    FX[u.def]?.hurt?.(this, u);
    WARDEN_FX[this.s.players[u.owner].warden]?.allyHurt?.(this, u);
  }
  heal(u: UnitInst): void { u.damage = 0; }
  private healAll(): void {
    for (const seat of [0, 1] as const) for (const u of this.allies(seat)) u.damage = 0;
    this.events.push({ t: 'heal' });
  }
  notch(u: UnitInst | undefined): void {
    if (!u || u.notch) return;
    u.notch = true;
    this.events.push({ t: 'buff', uid: u.uid, power: 1, notch: true });
  }
  lasting(u: UnitInst | undefined, power: number): void {
    if (!u || !power) return;
    u.power += power;
    this.events.push({ t: 'buff', uid: u.uid, power });
  }
  temp(u: UnitInst | undefined, power: number): void {
    if (!u || !power) return;
    u.tempPower += power;
    this.events.push({ t: 'buff', uid: u.uid, power, temp: true });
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
  kill(u: UnitInst | undefined): void {
    const place = u ? this.lift(u) : null;
    if (!u || place === null) return;
    this.dropTools(u);
    if (!CARD[u.def].token) this.s.players[u.owner].discard.push({ uid: u.uid, def: u.def });
    this.events.push({ t: 'death', uid: u.uid, def: u.def, seat: u.owner, place });
    this.trigger('lastLight', u, place);
    if (place !== 'camp') SITE_FX[this.s.sites[place].def]?.death?.(this, u.owner);
    WARDEN_FX[this.s.players[u.owner].warden]?.allyDeath?.(this, u.owner);
    for (const seat of [0, 1] as const) for (const w of this.allies(seat)) FX[w.def]?.seeDeath?.(this, w, u);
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
      uid: card.uid, def: def.id, owner: seat, power: def.power ?? 0, notch: false, tempPower: 0, damage: 0,
      keywords: { ...def.keywords }, tempKeywords: {}, tools: [], spent: !ready, dazed: false,
    };
    this.row(place, seat).push(u);
    this.events.push({ t: 'summon', seat, unit: copyUnit(u), place });
    return u;
  }
  fit(seat: Seat, tool: ToolInst, u: UnitInst): void {
    const p = this.s.players[seat];
    p.tools = p.tools.filter((t) => t !== tool);
    u.tools.push(tool);
    this.events.push({ t: 'tool', seat, tool: { ...tool }, unit: u.uid });
  }
  move(units: UnitInst[], to: Place): void {
    const seat = units[0].owner;
    for (const u of units) { this.lift(u); u.spent = true; this.row(to, seat).push(u); }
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
    for (const u of this.row(site, seat).slice()) this.trigger('take', u, site);
    this.siteTrigger('take', seat, site);
  }
  private startStandoff(site: SiteIndex): void {
    const mover = this.s.turnSeat;
    if (!this.row(site, mover).length || this.s.sites[site].holder === mover) return;
    this.s.standoff = { site, mover, focus: mover, passes: 0, clash: false, dividing: false };
    this.s.assigned = [null, null];
    this.events.push({ t: 'standoff', site, mover });
    if (SITE_FX[this.s.sites[site].def]?.ash) for (const seat of [mover, other(mover)]) for (const u of this.row(site, seat).slice()) this.damage(u, 1);
  }
  /** Sets attackers and defenders as soon as both sides stand here. */
  private meet(): boolean {
    const f = this.s.standoff!, foe = other(f.mover);
    if (f.clash || !this.row(f.site, f.mover).length || !this.row(f.site, foe).length) return false;
    f.clash = true;
    // the attacker's triggers go on the stack first, so the defender's resolve first
    for (const u of this.row(f.site, f.mover).slice()) this.trigger('attack', u, f.site);
    for (const u of this.row(f.site, foe).slice()) this.trigger('defend', u, f.site);
    return true;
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
    if (f.clash) {
      this.healAll();
      if (this.row(f.site, foe).length) this.recall(this.row(f.site, f.mover).slice());
    }
    s.standoff = null; s.assigned = [null, null];
    const mine = this.row(f.site, f.mover).length > 0, theirs = this.row(f.site, foe).length > 0;
    if (mine) this.take(f.site, f.mover);
    else if (!theirs) this.setHolder(f.site, null);
    else if (s.sites[f.site].holder !== foe) this.take(f.site, foe);
  }

  // ---- housekeeping
  private bury(): void {
    const dead: UnitInst[] = [];
    for (const place of PLACES) for (const seat of [this.s.turnSeat, other(this.s.turnSeat)]) for (const u of this.row(place, seat)) if (u.damage >= 1 && u.damage >= powerOf(this.s, u, place)) dead.push(u);
    for (const u of dead) this.kill(u);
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
      if (x.holder !== null && !x.units[x.holder].length && !s.stack.length && s.standoff?.site !== i && !s.standoffs.includes(i)) this.setHolder(i, null);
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
    for (const u of this.allies(seat)) if (keywordOf(s, u, this.placeOf(u)!, 'fleeting')) this.kill(u);
    for (const place of PLACES) for (const u of this.row(place, seat).slice()) this.trigger('dawn', u, place);
  }
  /** Runs everything that needs no decision and stops at the next one, with `active` set to whoever must make it. */
  advance(): void {
    const s = this.s;
    for (let guard = 0; guard < 10_000; guard++) {
      if (s.phase !== 'day') return;
      this.tidy();
      if (this.checkWin()) return;
      if (s.pending) { s.active = s.pending.seat; return; }
      const asks = s.stack.find((i) => i.needs);
      if (asks) {
        if (targetsFor(s, asks, asks.needs!).some((t) => canPay(s.players[asks.seat], { embers: 0, marks: 0, order: null, any: waryCost(s, asks.seat, [t]) }))) {
          s.pending = { kind: 'target', seat: asks.seat, item: asks.id };
        } else delete asks.needs;
        if (!s.pending) s.active = s.stack[s.stack.length - 1].seat;
        continue;
      }
      if (s.stack.length) return;
      if (s.standoff) {
        const f = s.standoff;
        if (!f.dividing && this.meet()) continue;
        s.active = f.focus;
        if (f.passes < 2) return;
        if (f.clash && this.row(f.site, 0).length && this.row(f.site, 1).length) {
          if (this.divide()) return;
          this.strike();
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
          for (const u of this.row(i, seat).slice()) this.trigger('hold', u, i);
          this.siteTrigger('hold', seat, i);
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
        for (const x of [0, 1] as const) for (const u of this.allies(x)) { u.tempPower = 0; u.tempKeywords = {}; u.dazed = false; }
        this.dropLoose();
        this.startTurn(other(seat));
      }
    }
    throw new Error('the turn machine does not settle');
  }
}
export type { Keywords };
