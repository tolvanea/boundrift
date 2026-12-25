/** What cards, cairns and wardens do. Keys match ids in cards.ts, sites.ts, wardens.ts; keep the text there in step. */
import { CARD } from './cards.ts';
import { findUnit, other, powerOf, type Game, type Source } from './core.ts';
import type { CardInst, GameState, Keywords, Place, Seat, SiteIndex, StackItem, TriggerName, UnitInst } from './types.ts';

/** Handed to an effect as it resolves. Picked things are undefined when they have become illegal. */
export interface Ctx { item: StackItem; seat: Seat; self?: UnitInst; unit?: UnitInst; site?: SiteIndex; stop?: number }
type Effect = (g: Game, c: Ctx) => void;
type Triggers = Partial<Record<TriggerName, Effect>>;
export interface CardFx {
  rite?: Effect;
  on?: Triggers;                                             // goes on the stack
  hurt?(g: Game, self: UnitInst): void;                      // survived damage outside a clash
  seeDeath?(g: Game, self: UnitInst, dead: UnitInst): void;
  chorus?(g: Game, self: UnitInst): void;                    // as it arrives, if another card was played this turn
  spend?(g: Game, seat: Seat): void;                         // tools: spend for an effect
  allowUnit?(s: GameState, src: Source, u: UnitInst, place: Place): boolean;
  allowItem?(i: StackItem): boolean;
}
const record = <T>(o: Record<string, T>): Record<string, T | undefined> => Object.assign(Object.create(null), o);
const isUnit = (c: CardInst): boolean => CARD[c.def]?.type === 'unit';
/** Takes the most recent matching unit card out of a discard pile. */
function fromDiscard(g: Game, seat: Seat, ok: (c: CardInst) => boolean): CardInst | undefined {
  const p = g.s.players[seat], card = p.discard.filter((c) => isUnit(c) && ok(c)).pop();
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
  'brindle-the-kiln-cat': { hurt: (g, u) => g.temp(u, 2) },
  'old-burdock': { on: { arrive: (g, c) => g.notch(c.unit) } },
  'pilchard-and-oar': { on: { take: (g, c) => g.draw(c.seat, 1) } },
  'the-sexton-crow': { on: { lastLight: (g, c) => toHand(g, c.seat, fromDiscard(g, c.seat, (x) => x.uid !== c.item.source && CARD[x.def].cost <= 3)) } },
  // kiln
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
  'tallow-moth': { on: { lastLight: (g, c) => g.draw(c.seat, 1) } },
  'wick-trimmer': { seeDeath: (g, self, dead) => { if (dead.owner === self.owner) g.notch(self); } },
  'marrow-leech': { on: { take: (g, c) => g.discardOldest(other(c.seat)) } },
  'masked-mourner': { on: { arrive: (g, c) => g.temp(c.unit, -2) } },
  'fen-bellringer': { chorus: (g, self) => g.notch(self) },
  'bier-crow': { on: { arrive: (g, c) => toHand(g, c.seat, fromDiscard(g, c.seat, () => true)) } },
  'fog-shepherd': { allowUnit: here, on: { attack: (g, c) => g.daze(c.unit) } },
  'the-uncounted': { on: { arrive: (g, c) => g.lasting(c.self, Math.min(5, g.s.players[c.seat].discard.filter(isUnit).length)) } },
  'pinch-the-wick': { rite: (g, c) => { if (c.unit) { g.kill(c.unit); g.draw(c.seat, 2); } } },
  'crows-due': { rite: (g, c) => g.temp(c.unit, -3) },
  'hold-your-breath': { rite: (g, c) => g.daze(c.unit) },
  'call-them-home': { rite: (g, c) => { const card = fromDiscard(g, c.seat, () => true); if (card) g.summon(c.seat, card, 'camp'); } },
  'the-long-quiet': { rite: (g, c) => g.kill(c.unit) },
  // wayfarer
  'map-mender': { on: { arrive: (g, c) => g.draw(c.seat, 1) } },
  'storm-lantern': { spend: (g, seat) => { g.s.players[seat].embers++; } },
});

export interface SiteFx { on?: Triggers; gives?: Keywords; death?(g: Game, owner: Seat): void; ash?: boolean; freeBury?: boolean }
export const SITE_FX = record<SiteFx>({
  'peat-hollow': { on: { hold: (g, c) => g.notch(at(g, c.seat, c.item.place).find((u) => !u.notch)) } },
  'whistling-arch': { gives: { charge: 1 } },
  'drowned-causeway': { gives: { roam: 1 } },
  'crooked-beacon': { on: { take: (g, c) => { g.s.players[c.seat].embers++; } } },
  'ash-pit': { ash: true },
  'gossip-well': { on: { take: (g, c) => { g.draw(c.seat, 1); g.discardOldest(c.seat); } } },
  'shearers-fold': { gives: { brace: 1 } },
  'tumbled-cairn': { death: (g, owner) => g.kindle(owner, 1, true) },
  'moth-gate': { freeBury: true },
  'quiet-acre': { gives: { wary: 1 } },
});

export interface WardenFx {
  power: Effect;
  atCairnOnly?: boolean;
  gives?(u: UnitInst): Keywords | undefined;
  allyHurt?(g: Game, u: UnitInst): void;
  allyMove?(g: Game, u: UnitInst): void;
  allyDeath?(g: Game, seat: Seat): void;
}
export const WARDEN_FX = record<WardenFx>({
  'marl-osterby': {
    power: (g, c) => { g.damage(c.unit, 1); if (c.unit && findUnit(g.s, c.unit.uid)) g.temp(c.unit, 2); },
    allyHurt: (g, u) => { if (g.once(u.owner, 'well-fired')) g.draw(u.owner, 1); },
  },
  'wenna-loambridge': { power: (g, c) => g.notch(c.unit), gives: (u) => (u.notch ? { brace: 1 } : undefined) },
  'tamsin-eelwright': {
    atCairnOnly: true,
    power: (g, c) => { if (c.unit) { g.recall([c.unit]); g.ready(c.unit); } },
    allyMove: (g, u) => { if (g.once(u.owner, 'following-wind')) g.temp(u, 1); },
  },
  'ivo-duskwell': { power: (g, c) => g.temp(c.unit, -2), allyDeath: (g, seat) => { if (g.once(seat, 'answering-toll')) g.s.players[seat].embers++; } },
});
