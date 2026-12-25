/** What cards, cairns and wardens do. Keys match ids in cards.ts, sites.ts, wardens.ts; keep the text there in step. */
import { findUnit, other, powerOf, type Game, type Source } from './core.ts';
import type { CardInst, Fee, GameState, Keywords, Place, Seat, SiteIndex, StackItem, TargetSpec, TriggerName, UnitInst } from './types.ts';

/** Handed to an effect as it resolves. Picked things are undefined when they have become illegal. */
export interface Ctx {
  item: StackItem; seat: Seat; mode: number; self?: UnitInst; units: UnitInst[]; unit?: UnitInst; site?: SiteIndex;
  stop?: number; tool?: number; card?: number;
}
export type Effect = (g: Game, c: Ctx) => void;
type Triggers = Partial<Record<TriggerName, Effect>>;
export interface Aura { power?: number; keywords?: Keywords }
export interface CardFx {
  rite?: Effect;
  on?: Triggers;                                             // goes on the stack
  wakes?: 'hurt' | 'allyDeath' | 'controllerDiscard';        // fires on.other; discard wakes once per event, not per card
  aura?(self: UnitInst, lore: number): Aura | undefined;     // while a condition holds
  auraFor?(s: Pick<GameState, 'players' | 'sites'>, self: UnitInst, target: UnitInst, place: Place): Aura | undefined; // source grants a local/global aura
  chorus?(g: Game, self: UnitInst): void;                    // as it arrives, if another card was played this turn
  spend?(g: Game, seat: Seat): void;                         // tools: spend for an effect
  activate?: { cost?: Fee; exhaust?: boolean; effect: Effect };
  multiBuff?: boolean;
  targetOn?: Partial<Record<TriggerName, TargetSpec>>;       // overrides the card's default target for this trigger
  allowGroup?(s: GameState, src: Source, units: UnitInst[]): boolean; // validates the complete multi-unit selection
  moveThenDuel?: true;                                       // enemy, legal destination, then another enemy there
  trashOnTake?: { discardCost: number; returnToHand: true }; // triggers while this exact card is in its owner's trash
  allowUnit?(s: GameState, src: Source, u: UnitInst, place: Place): boolean;
  allowItem?(i: StackItem): boolean;
  allowCard?(c: CardInst): boolean;
}

const record = <T>(o: Record<string, T>): Record<string, T | undefined> => Object.assign(Object.create(null), o);
/** Takes the chosen unit card out of a discard pile. */
function fromDiscard(g: Game, seat: Seat, uid: number | undefined): CardInst | undefined {
  const p = g.s.players[seat], card = p.discard.find((c) => c.uid === uid);
  if (card) p.discard = p.discard.filter((c) => c !== card);
  return card;
}
const toHand = (g: Game, seat: Seat, card: CardInst | undefined): void => {
  if (!card) return;
  g.s.players[seat].hand.push(card);
  g.events.push({ t: 'bounce', uid: card.uid, def: card.def, seat });
};
const at = (g: Game, seat: Seat, place: Place | undefined): UnitInst[] => (place === undefined ? [] : g.row(place, seat).slice());
const here = (_s: GameState, src: Source, _u: UnitInst, place: Place): boolean => place === src.place;
const battlefieldHere = (_s: GameState, src: Source, _u: UnitInst, place: Place): boolean => place !== 'camp' && place === src.place;
const onBattlefield = (_s: GameState, _src: Source, _u: UnitInst, place: Place): boolean => place !== 'camp';
const otherUnit = (_s: GameState, src: Source, u: UnitInst): boolean => u.uid !== src.source;
const attackingEnemy = (s: GameState, src: Source, u: UnitInst, place: Place): boolean =>
  u.owner !== src.seat && s.standoff?.clash === true && s.standoff.site === place && s.standoff.mover === u.owner;
const foxFireGroup = (s: GameState, units: UnitInst[]): boolean => {
  if (!units.length) return true;
  if (new Set(units.map((u) => u.uid)).size !== units.length) return false;
  const found = units.map((u) => findUnit(s, u.uid)), place = found[0]?.place;
  if (place === undefined || place === 'camp' || found.some((f) => f?.place !== place)) return false;
  return units.reduce((n, u) => n + powerOf(s, u, place), 0) <= 4;
};
const burn = (g: Game, seat: Seat, count: number): void => g.burn(seat, count);
const moveToBase = (g: Game, c: Ctx): void => { if (c.unit) g.move([c.unit], 'camp'); };

export const FX = record<CardFx>({
  // companions / chosen champions
  'brindle-the-kiln-cat': { on: { take: (g, c) => g.draw(c.seat, 1) } },
  'old-burdock': { multiBuff: true, activate: { exhaust: true, effect: (g, c) => g.notch(c.self) } },
  'pilchard-and-oar': {
    allowUnit: here, targetOn: { attack: 'enemy', defend: 'enemy' },
    on: { attack: (g, c) => g.temp(c.unit, -2, 1), defend: (g, c) => g.temp(c.unit, -2, 1) },
  },
  'the-sexton-crow': { on: { arrive: (g, c) => g.askDiscard(c.seat, 2) } },
  'moss-grandmother': {
    auraFor: (s, self, target, place) => place !== 'camp' && self.uid !== target.uid && self.owner === target.owner
      && findUnit(s, self.uid)?.place === place && target.notch > 0 ? { power: 2 } : undefined,
  },
  'the-tide-clerk': { on: { hold: (g, c) => g.light(c.seat, 1, 'card') } },
  'the-hollow-piper': { wakes: 'controllerDiscard', on: { other: (g, c) => { g.ready(c.self); g.temp(c.self, 1); } } },

  // keepsakes / signature spells
  'the-long-spoon': { rite: (g, c) => { for (const u of c.units) g.damage(u, 2); } },
  'graft-upon-graft': {
    moveThenDuel: true,
    rite: (g, c) => {
      const first = c.unit, second = c.units[1], d = c.item.targets.find((t) => t.kind === 'site' || t.kind === 'base');
      const destination = d?.kind === 'site' ? d.site : d?.kind === 'base' ? 'camp' : undefined;
      if (!first || !second || first === second || first.owner === c.seat || second.owner === c.seat || destination === undefined
        || g.placeOf(first) === null || g.placeOf(first) === destination || g.placeOf(second) !== destination) return;
      g.move([first], destination);
      const firstMight = g.power(first), secondMight = g.power(second);
      g.damage(first, secondMight);
      g.damage(second, firstMight);
    },
  },
  'last-ferry': {
    allowUnit: onBattlefield, allowGroup: (s, _src, units) => foxFireGroup(s, units),
    rite: (g, c) => {
      const units = c.units.slice();
      if (!foxFireGroup(g.s, units)) return;
      for (const u of units) g.kill(u, units);
    },
  },
  'ninth-toll': { trashOnTake: { discardCost: 1, returnToHand: true }, rite: (g, c) => g.damage(c.unit, 5) },

  // kiln / Fury
  'clinker-imp': { aura: (u) => (u.stirred ? { keywords: { charge: 3 } } : undefined) },
  'sparrow-bomb': { rite: (g, c) => { if (c.unit) { g.tempKeyword(c.unit, 'charge', 2); g.tempKeyword(c.unit, 'roam'); } } },
  'break-the-handle': { allowUnit: onBattlefield, rite: (g, c) => { if (c.mode === 0) g.damage(c.unit, 4); else g.breakTool(c.tool); } },
  'bank-the-fire': { rite: (g, c) => { if (c.unit) { g.ready(c.unit); g.tempKeyword(c.unit, 'charge', 3); } } },
  'kindling-wren': { allowUnit: battlefieldHere, on: { arrive: (g, c) => g.damage(c.unit, 2) } },
  'bellows-hand': { on: { arrive: (g, c) => g.temp(c.unit, 2) } },
  'anvil-sister': { on: { arrive: (g, c) => { for (const u of at(g, c.seat, c.item.place)) if (u !== c.self) g.tempKeyword(u, 'charge'); } } },
  'chimney-giant': {
    on: {
      attack: (g, c) => {
        if (g.s.players[c.seat].wicks.length <= 4) for (const u of at(g, other(c.seat), c.item.place)) g.damage(u, 2);
      },
    },
  },
  'stray-ember': { allowUnit: onBattlefield, rite: (g, c) => g.damage(c.unit, 3) },
  'last-coal': { rite: (g, c) => { if (c.unit) g.tempKeyword(c.unit, 'charge', 2); } },
  'hammer-chorus': {
    allowUnit: onBattlefield,
    rite: (g, c) => {
      if (!c.unit) return;
      const place = g.placeOf(c.unit);
      if (place !== null && place !== 'camp') g.temp(c.unit, 2 * at(g, other(c.seat), place).length);
    },
  },
  'smoke-them-out': {
    rite: (g) => {
      const tools = [0, 1] as const;
      const ids = tools.flatMap((seat) => [
        ...g.s.players[seat].tools.map((t) => t.uid),
        ...g.allies(seat).flatMap((u) => u.tools.map((t) => t.uid)),
      ]);
      for (const uid of ids) g.breakTool(uid);
    },
  },
  'open-the-kiln': { allowUnit: onBattlefield, rite: (g, c) => { g.damage(c.unit, 4); g.draw(c.seat, 1); } },

  // moss / Calm
  'ring-oak': { aura: (_u, lore) => (lore >= 3 ? { power: 1, keywords: { wary: 1 } } : undefined) },
  'second-spring': { rite: (g, c) => g.temp(c.unit, g.s.players[c.seat].lore >= 6 ? 3 : 1) },
  'hedge-sapling': { on: { arrive: (g, c) => g.learn(c.seat, 2) } },
  'berry-scout': { on: { arrive: (g, c) => g.daze(c.unit) } },
  'nut-hoarder': { on: { arrive: (g, c) => g.temp(c.unit, 3) } },
  'spore-gatherer': {
    on: {
      arrive: (g, c) => {
        if (c.item.place !== undefined) g.summon(c.seat, { uid: g.s.nextUid++, def: 'capling' }, c.item.place);
      },
    },
  },
  'bracken-ram': {
    on: {
      hold: (g, c) => {
        for (const seat of [c.seat, other(c.seat)]) for (const u of at(g, seat, c.item.place)) g.notch(u);
      },
    },
  },
  'hollow-oak-bear': { on: { lastLight: (g, c) => { g.kindle(c.seat, 2, true); g.draw(c.seat, 1); } } },
  'stag-of-seven-winters': { on: { arrive: (g, c) => g.temp(c.unit, 8) } },
  'bark-poultice': { rite: (g, c) => g.temp(c.unit, 2) },
  'taproot': { rite: (g, c) => { g.temp(c.unit, 2); g.draw(c.seat, 1); } },
  'a-wet-spring': { rite: (g, c) => { if (c.unit) { g.tempKeyword(c.unit, 'brace', 3); g.tempKeyword(c.unit, 'guard'); } } },

  // tide / Mind
  'reed-otter': { aura: (_u, lore) => (lore >= 3 ? { power: 1, keywords: { roam: 1 } } : undefined) },
  'two-currents': { rite: (g, c) => { if (c.mode === 0) g.bounce(c.unit); else g.temp(c.unit, -2); } },
  'reed-raft': { on: { arrive: (g, c) => g.draw(c.seat, 1) } },
  'one-legged-heron': { on: { lastLight: (g, c) => g.draw(c.seat, 1) } },
  'shell-pedlar': { on: { arrive: (g, c) => g.draw(c.seat, 1) } },
  'squall-gull': { on: { arrive: (g, c) => g.temp(c.unit, -3) } },
  'marsh-pike': { on: { arrive: (g, c) => { for (const u of at(g, c.seat, c.item.place)) if (u !== c.self) g.tempKeyword(u, 'brace'); } } },
  'lock-keeper': { allowUnit: onBattlefield, on: { arrive: (g, c) => g.damage(c.unit, 6) } },
  'undertow-eel': { on: { lastLight: (g, c) => g.damage(c.unit, 4) } },
  'slip-the-mooring': {
    rite: (g, c) => {
      if (!c.unit) return;
      const owner = c.unit.owner;
      g.bounce(c.unit);
      g.kindle(owner, 1, true);
    },
  },
  'fair-crossing': { rite: (g, c) => g.draw(c.seat, 2) },
  'turn-the-tide': { rite: (g, c) => g.draw(c.seat, 1) },
  'rain-all-week': { rite: (g, c) => g.temp(c.unit, -2) },
  'back-to-the-sea': {
    allowUnit: onBattlefield,
    rite: (g, c) => {
      if (!c.unit) return;
      const place = g.placeOf(c.unit);
      if (place === null || place === 'camp') return;
      g.damage(c.unit, 4);
      for (const u of at(g, other(c.seat), place)) if (u !== c.unit) g.damage(u, 1);
    },
  },

  // hush / Chaos
  'pall-bearer': { allowUnit: onBattlefield, on: { arrive: moveToBase } },
  'night-porter': { aura: (u) => (u.stirred ? { power: 1, keywords: { roam: 1 } } : undefined) },
  'strike-from-the-roll': {
    allowUnit: onBattlefield,
    rite: (g, c) => { if (c.unit) { if (g.power(c.unit) <= 3) g.lose(c.unit); else g.bounce(c.unit); } },
  },
  'tallow-moth': {
    on: {
      lastLight: (g, c) => {
        const place = c.item.place;
        if (place === undefined || place === 'camp') return;
        for (const seat of [c.seat, other(c.seat)]) for (const u of at(g, seat, place)) g.damage(u, 4);
      },
    },
  },
  'wick-trimmer': { wakes: 'allyDeath', on: { other: (g, c) => g.learn(c.seat, 1) } },
  'masked-mourner': { on: { arrive: (g, c) => g.temp(c.self, 3) } },
  'bier-crow': { on: { arrive: (g, c) => toHand(g, c.seat, fromDiscard(g, c.seat, c.card)) } },
  'fog-shepherd': {
    allowUnit: here, targetOn: { attack: 'enemy', hold: 'none' },
    on: {
      attack: (g, c) => g.temp(c.unit, -1),
      hold: (g, c) => {
        const place = c.item.place;
        if (place !== undefined && place !== 'camp' && g.s.sites[place].buried?.seat === c.seat) g.light(c.seat, 1, 'card');
      },
    },
  },
  'pinch-the-wick': {
    allowUnit: onBattlefield,
    rite: (g, c) => {
      if (!c.unit) return;
      const place = g.placeOf(c.unit);
      if (place === null || place === 'camp') return;
      g.move([c.unit], 'camp');
      // "Alone" means no other friendly units; opposing units do not stop an enemy being alone.
      if (at(g, other(c.seat), place).length === 1) g.draw(c.seat, 1);
    },
  },
  'crows-due': {
    allowUnit: (s, _src, u, place) => place !== 'camp' && powerOf(s, u, place) <= 3,
    rite: (g, c) => g.bounce(c.unit),
  },
  'hold-your-breath': { allowUnit: onBattlefield, rite: moveToBase },
  'moth-eaten-psalm': { rite: (g, c) => toHand(g, c.seat, fromDiscard(g, c.seat, c.card)) },
  'call-them-home': { allowUnit: onBattlefield, rite: (g, c) => g.bounce(c.unit) },
  'the-long-quiet': {
    allowUnit: attackingEnemy,
    rite: (g, c) => { if (c.unit) { if (c.unit.dazed) g.bounce(c.unit); else g.daze(c.unit); } },
  },

  // Herald of the Arcane package
  'viktor-leader': {
    wakes: 'allyDeath',
    on: {
      other: (g, c) => {
        const fallen = [...g.s.players[0].discard, ...g.s.players[1].discard].find(card => card.uid === c.item.value);
        if (fallen && fallen.def !== 'recruit-token') g.summon(c.seat, { uid: g.s.nextUid++, def: 'recruit-token' }, 'camp');
      },
    },
  },
  'siphon-power': {
    rite: (g, c) => {
      if (c.site === undefined) return;
      for (const u of at(g, c.seat, c.site)) g.temp(u, 1);
      for (const u of at(g, other(c.seat), c.site)) g.temp(u, -1, 1);
    },
  },

  // Wayfarer internal group (official Body and Order cards)
  'lamp-oil-seller': { allowUnit: otherUnit, on: { arrive: (g, c) => g.notch(c.unit) } },
  'map-mender': { on: { lastLight: (g, c) => g.kindle(c.seat, 1, true) } },
  'tollgate-twins': { on: { arrive: (g, c) => g.kindle(c.seat, 1, true) } },
  'long-stick-drover': {
    on: {
      attack: (g, c) => {
        if (at(g, other(c.seat), c.item.place).some((u) => !u.spent)) g.temp(c.self, 2);
      },
    },
  },
});

export interface SiteFx {
  on?: Triggers;
  gives?: Keywords;
  power?: number;                       // static Might granted to every unit here
  target?: TargetSpec;                  // battlefield trigger targeting
  freeBury?: boolean;                   // legacy engine field; no official battlefield uses it
  allowUnit?(s: GameState, src: Source, u: UnitInst, place: Place): boolean;
}
export const SITE_FX = record<SiteFx>({
  'peat-hollow': { target: 'unit', allowUnit: here, on: { hold: (g, c) => g.notch(c.unit) } },
  'whistling-arch': { on: { hold: (g, c) => g.draw(c.seat, 1) } },
  'drowned-causeway': { gives: { roam: 1 } },
  'crooked-beacon': { on: { hold: (g, c) => { for (const seat of [c.seat, other(c.seat)]) g.kindle(seat, 1, true); } } },
  'ash-pit': { on: { take: (g, c) => burn(g, c.seat, 2) } },
  'gossip-well': {
    on: {
      take: (g, c) => {
        const count = g.s.sites.filter((site, index) => index !== c.item.place && site.holder === c.seat).length;
        g.draw(c.seat, count);
      },
    },
  },
  'shearers-fold': { on: { hold: (g, c) => { if (!g.s.players[c.seat].wickDeck.length) g.light(c.seat, 1, 'card'); } } },
  'tumbled-cairn': { on: { hold: (g, c) => burn(g, c.seat, 3) } },
  'moth-gate': { on: { dawn: (g, c) => { if (g.s.turn <= 2) g.light(c.seat, 1, 'card'); } } },
  'quiet-acre': { power: 1 },
});

export interface WardenFx {
  power?: Effect;
  on?: Triggers;                                             // other: official passive waiting on the stack
  atCairnOnly?: boolean;
  gives?(u: UnitInst): Keywords | undefined;
  allyHurt?(g: Game, u: UnitInst): void;
  allyMove?(g: Game, u: UnitInst): void;
  allyDeath?(g: Game, seat: Seat): void;
  onEnemyAttack?: boolean;                                   // enemy attacks a battlefield controlled by this legend's seat
  onBeginning?: boolean;                                     // start of this legend controller's Beginning Phase
}
export const WARDEN_FX = record<WardenFx>({
  'marl-osterby': {
    power: (g, c) => {
      const domain = c.item.domain;
      if (domain) g.s.players[c.seat].spellPower[domain]++;
    },
  },
  'wenna-loambridge': { power: (g, c) => g.notch(c.unit) },
  'tamsin-eelwright': { onEnemyAttack: true, on: { other: (g, c) => g.temp(c.self, -1, 1) } },
  'ivo-duskwell': {
    onBeginning: true,
    on: { other: (g, c) => { if (g.s.players[c.seat].hand.length <= 1) g.draw(c.seat, 1); } },
  },
  'herald-arcane': { power: (g, c) => { g.summon(c.seat, { uid: g.s.nextUid++, def: 'recruit-token' }, 'camp'); } },
});
