/** What cards, cairns and wardens do. Keys match ids in cards.ts, sites.ts, wardens.ts; keep the text there in step. */
import { CARD } from './cards.ts';
import { findUnit, other, powerOf, type Game, type Source } from './core.ts';
import type { CardInst, GameState, Keywords, Place, Seat, SiteIndex, StackItem, TriggerName, UnitInst } from './types.ts';

/** Handed to an effect as it resolves. Picked things are undefined when they have become illegal. */
export interface Ctx { item: StackItem; seat: Seat; mode: number; self?: UnitInst; units: UnitInst[]; unit?: UnitInst; site?: SiteIndex; stop?: number; tool?: number; card?: number }
type Effect = (g: Game, c: Ctx) => void;
type Triggers = Partial<Record<TriggerName, Effect>>;
export interface CardFx {
  rite?: Effect;
  on?: Triggers;                                             // goes on the stack
  wakes?: 'hurt' | 'allyDeath';                              // fires on.other: survived damage outside a clash / another ally died
  aura?(self: UnitInst, lore: number): { power?: number; keywords?: Keywords } | undefined; // while a condition holds
  chorus?(g: Game, self: UnitInst): void;                    // as it arrives, if another card was played this turn
  spend?(g: Game, seat: Seat): void;                         // tools: spend for an effect
  allowUnit?(s: GameState, src: Source, u: UnitInst, place: Place): boolean;
  allowItem?(i: StackItem): boolean;
  allowCard?(c: CardInst): boolean;
}
const record = <T>(o: Record<string, T>): Record<string, T | undefined> => Object.assign(Object.create(null), o);
const isUnit = (c: CardInst): boolean => CARD[c.def]?.type === 'unit';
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

export const FX = record<CardFx>({
  // companions
  'brindle-the-kiln-cat': { wakes: 'hurt', on: { other: (g, c) => g.temp(c.self, 2) } },
  'old-burdock': { on: { arrive: (g, c) => g.notch(c.unit) } },
  'pilchard-and-oar': { on: { take: (g, c) => g.draw(c.seat, 1) } },
  'the-sexton-crow': { allowCard: (c) => CARD[c.def].cost <= 3, on: { lastLight: (g, c) => toHand(g, c.seat, fromDiscard(g, c.seat, c.card)) } },
  'cinder-aunt': { allowUnit: here, on: { attack: (g, c) => g.damage(c.unit, 2) } },
  'moss-grandmother': { aura: (_u, lore) => (lore >= 4 ? { power: 2, keywords: { guard: 1 } } : undefined) },
  'the-tide-clerk': { on: { hold: (g, c) => g.draw(c.seat, 1) } },
  'the-hollow-piper': { on: { arrive: (g, c) => g.temp(c.unit, -2) } },
  // keepsakes
  'graft-upon-graft': { rite: (g, c) => { g.notch(c.unit); g.temp(c.unit, 1); } },
  'last-ferry': { rite: (g, c) => { g.recall(c.units); for (const u of c.units) g.ready(u); } },
  'ninth-toll': { allowUnit: (s, _src, u, place) => powerOf(s, u, place) <= 3, rite: (g, c) => g.kill(c.unit) },
  // kiln
  'clinker-imp': { aura: (u) => (u.stirred ? { power: 2 } : undefined) },
  'sparrow-bomb': { rite: (g, c) => g.askSplit(c.seat, 3, c.units) },
  'break-the-handle': { rite: (g, c) => { if (c.mode === 0) g.breakTool(c.tool); else g.damage(c.unit, 2); } },
  'bank-the-fire': { rite: (g, c) => g.temp(c.unit, 2) },
  'kindling-wren': { on: { lastLight: (g, c) => g.damage(c.unit, 1) } },
  'bellows-hand': { on: { arrive: (g, c) => g.temp(c.unit, 2) } },
  'anvil-sister': { on: { attack: (g, c) => { for (const u of at(g, c.seat, c.item.place)) if (u !== c.self) g.temp(u, 1); } } },
  'slag-boar': { on: { lastLight: (g, c) => g.damage(c.unit, 3) } },
  'chimney-giant': { on: { arrive: (g, c) => { for (const u of at(g, other(c.seat), c.site)) g.damage(u, 2); } } },
  'stray-ember': { rite: (g, c) => g.damage(c.unit, 2) },
  'last-coal': { rite: (g, c) => g.temp(c.unit, g.behind(c.seat) ? 4 : 2) },
  'hammer-chorus': { rite: (g, c) => { for (const u of at(g, c.seat, c.site)) g.temp(u, 2); } },
  'smoke-them-out': { rite: (g, c) => { for (const seat of [c.seat, other(c.seat)]) for (const u of at(g, seat, c.site)) g.damage(u, 2); } },
  'open-the-kiln': { rite: (g, c) => g.damage(c.unit, 5) },
  // moss
  'ring-oak': { aura: (_u, lore) => (lore >= 3 ? { power: 2 } : undefined) },
  'the-old-growth': { aura: (_u, lore) => (lore >= 6 ? { power: 3, keywords: { guard: 1 } } : undefined) },
  'second-spring': { rite: (g, c) => g.kindle(c.seat, 1, true) },
  'hedge-sapling': { on: { dawn: (g, c) => g.notch(c.self) } },
  'nut-hoarder': { on: { arrive: (g, c) => g.kindle(c.seat, 1, true) } },
  'spore-gatherer': { on: { arrive: (g, c) => { g.summon(c.seat, { uid: g.s.nextUid++, def: 'capling' }, 'camp'); } } },
  'thorn-hedge': { on: { defend: (g, c) => { for (const u of at(g, other(c.seat), c.item.place)) g.damage(u, 1); } } },
  'bracken-ram': { on: { arrive: (g, c) => { for (const u of at(g, c.seat, c.item.place)) if (u !== c.self) g.notch(u); } } },
  'late-bloomer': { on: { arrive: (g, c) => { if (g.behind(c.seat)) g.lasting(c.self, 2); } } },
  'stag-of-seven-winters': { on: { arrive: (g, c) => { for (const u of g.allies(c.seat)) if (u !== c.self) g.notch(u); } } },
  'bark-poultice': { rite: (g, c) => { if (c.unit) { g.heal(c.unit); g.temp(c.unit, 2); } } },
  'taproot': { rite: (g, c) => { g.kindle(c.seat, 1, true); g.draw(c.seat, 1); } },
  'a-wet-spring': { rite: (g, c) => { for (const u of at(g, c.seat, c.site)) g.notch(u); } },
  // tide
  'two-currents': { rite: (g, c) => { if (c.mode === 0) g.draw(c.seat, 1); else if (c.unit) g.recall([c.unit]); } },
  'reed-raft': { on: { take: (g, c) => g.ready(g.row('camp', c.seat).find((u) => u.spent)) } },
  'one-legged-heron': { on: { hold: (g, c) => g.draw(c.seat, 1) } },
  'shell-pedlar': { on: { arrive: (g, c) => g.draw(c.seat, 1) } },
  'lock-keeper': { allowUnit: here, on: { defend: (g, c) => g.temp(c.unit, -2) } },
  'undertow-eel': { allowUnit: (s, _src, u, place) => powerOf(s, u, place) <= 3, on: { arrive: (g, c) => g.bounce(c.unit) } },
  'sleepwalking-whale': { on: { arrive: (g, c) => g.recall(at(g, other(c.seat), c.site)) } },
  'slip-the-mooring': { rite: (g, c) => { g.bounce(c.unit); g.draw(c.seat, 1); } },
  'fair-crossing': { rite: (g, c) => { if (c.unit) { g.ready(c.unit); g.tempKeyword(c.unit, 'roam'); } } },
  'turn-the-tide': { allowItem: (i) => CARD[i.def].cost <= 4, rite: (g, c) => { if (c.stop !== undefined) g.stopItem(c.stop); } },
  'rain-all-week': { rite: (g, c) => { for (const u of at(g, other(c.seat), c.site)) g.temp(u, -1); } },
  'back-to-the-sea': { rite: (g, c) => g.bounce(c.unit) },
  // hush
  'pall-bearer': { allowUnit: (_s, src, u) => u.uid !== src.source, on: { arrive: (g, c) => { if (c.unit) { g.kill(c.unit); g.draw(c.seat, 2); } } } },
  'night-porter': { aura: (u) => (u.stirred ? { power: 1, keywords: { wary: 1 } } : undefined) },
  'moth-eaten-psalm': { rite: (g, c) => g.temp(c.unit, -2) },
  'strike-from-the-roll': { rite: (g, c) => g.lose(c.unit) },
  'tallow-moth': { on: { lastLight: (g, c) => g.draw(c.seat, 1) } },
  'wick-trimmer': { wakes: 'allyDeath', on: { other: (g, c) => g.notch(c.self) } },
  'marrow-leech': { on: { take: (g, c) => g.askDiscard(other(c.seat)) } },
  'masked-mourner': { on: { arrive: (g, c) => g.temp(c.unit, -2) } },
  'fen-bellringer': { chorus: (g, self) => g.notch(self) },
  'bier-crow': { on: { arrive: (g, c) => toHand(g, c.seat, fromDiscard(g, c.seat, c.card)) } },
  'fog-shepherd': { allowUnit: here, on: { attack: (g, c) => g.daze(c.unit) } },
  'the-uncounted': { on: { arrive: (g, c) => g.lasting(c.self, Math.min(5, g.s.players[c.seat].discard.filter(isUnit).length)) } },
  'pinch-the-wick': { rite: (g, c) => { if (c.unit) { g.kill(c.unit); g.draw(c.seat, 2); } } },
  'crows-due': { rite: (g, c) => g.temp(c.unit, -3) },
  'hold-your-breath': { rite: (g, c) => g.daze(c.unit) },
  'call-them-home': { rite: (g, c) => { const card = fromDiscard(g, c.seat, c.card); if (card) g.summon(c.seat, card, 'camp'); } },
  'the-long-quiet': { rite: (g, c) => g.kill(c.unit) },
  // wayfarer
  'map-mender': { on: { arrive: (g, c) => g.draw(c.seat, 1) } },
  'storm-lantern': { spend: (g, seat) => { g.s.players[seat].embers++; } },
});

export interface SiteFx { on?: Triggers; gives?: Keywords; freeBury?: boolean }
export const SITE_FX = record<SiteFx>({
  'peat-hollow': { on: { hold: (g, c) => g.notch(at(g, c.seat, c.item.place).find((u) => !u.notch)) } },
  'whistling-arch': { gives: { charge: 1 } },
  'drowned-causeway': { gives: { roam: 1 } },
  'crooked-beacon': { on: { take: (g, c) => { g.s.players[c.seat].embers++; } } },
  'ash-pit': { on: { other: (g, c) => { for (const seat of [c.seat, other(c.seat)]) for (const u of at(g, seat, c.item.place)) g.damage(u, 1); } } },
  'gossip-well': { on: { take: (g, c) => { g.draw(c.seat, 1); g.askDiscard(c.seat); } } },
  'shearers-fold': { gives: { brace: 1 } },
  'tumbled-cairn': { on: { lastLight: (g, c) => g.kindle(c.seat, 1, true) } },
  'moth-gate': { freeBury: true },
  'quiet-acre': { gives: { wary: 1 } },
});

export interface WardenFx {
  power: Effect;
  on?: Triggers;                                             // other: what the passive does, when it waits on the stack
  atCairnOnly?: boolean;
  gives?(u: UnitInst): Keywords | undefined;
  allyHurt?(g: Game, u: UnitInst): void;
  allyMove?(g: Game, u: UnitInst): void;
  allyDeath?(g: Game, seat: Seat): void;
}
export const WARDEN_FX = record<WardenFx>({
  'marl-osterby': {
    power: (g, c) => { g.damage(c.unit, 1); if (c.unit && findUnit(g.s, c.unit.uid)) g.temp(c.unit, 2); },
    allyHurt: (g, u) => { if (g.once(u.owner, 'well-fired')) g.wardenTrigger(u.owner); },
    on: { other: (g, c) => g.draw(c.seat, 1) },
  },
  'wenna-loambridge': { power: (g, c) => g.notch(c.unit), gives: (u) => (u.notch ? { brace: 1 } : undefined) },
  'tamsin-eelwright': {
    atCairnOnly: true,
    power: (g, c) => { if (c.unit) { g.recall([c.unit]); g.ready(c.unit); } },
    allyMove: (g, u) => { if (g.once(u.owner, 'following-wind')) g.wardenTrigger(u.owner, u.uid); },
    on: { other: (g, c) => g.temp(c.self, 1) },
  },
  'ivo-duskwell': { power: (g, c) => g.temp(c.unit, -2), allyDeath: (g, seat) => { if (g.once(seat, 'answering-toll')) g.s.players[seat].embers++; } },
});
