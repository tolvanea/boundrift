/** What cards, sites and wardens do. Keys match ids in cards.ts, sites.ts, wardens.ts; keep the text there in step. */
import { CARD } from './cards.ts';
import { RULES } from './rules.ts';
import type { Game } from './core.ts';
import type { CardInst, GameState, Seat, SiteIndex, UnitInst } from './types.ts';

export type Picked = { unit?: UnitInst; site?: SiteIndex };
export interface CardFx {
  /** Rite effect, or a unit's Arrive. For Arrive, `self` is the unit and `site` where it stands. */
  play?(g: Game, seat: Seat, t: Picked, self: UnitInst | null, site: SiteIndex): void;
  /** Extra restriction on a picked unit / site, on top of the target kind. */
  allowUnit?(u: UnitInst): boolean;
  allowSite?(s: GameState, seat: Seat, site: SiteIndex): boolean;
  lastLight?(g: Game, u: UnitInst, site: SiteIndex): void;
  dawn?(g: Game, u: UnitInst, site: SiteIndex): void;
  dusk?(g: Game, u: UnitInst, site: SiteIndex): void;
  hold?(g: Game, u: UnitInst, site: SiteIndex): void;
  hurt?(g: Game, u: UnitInst, site: SiteIndex): void;
  moved?(g: Game, u: UnitInst, from: SiteIndex, to: SiteIndex): void;
  allyMovesHere?(g: Game, self: UnitInst, mover: UnitInst): void;
  seeDeath?(g: Game, self: UnitInst, dead: UnitInst, site: SiteIndex): void;
}
const foe = (s: Seat): Seat => (s === 0 ? 1 : 0);
const record = <T>(o: Record<string, T>): Record<string, T | undefined> => Object.assign(Object.create(null), o);

export function lastUnitInDiscard(discard: CardInst[], maxCost = Infinity): CardInst | undefined {
  for (let i = discard.length - 1; i >= 0; i--) {
    const d = CARD[discard[i].def];
    if (d?.type === 'unit' && d.cost <= maxCost) return discard[i];
  }
  return undefined;
}
function revive(g: Game, seat: Seat, site: SiteIndex, maxCost?: number): void {
  const p = g.s.players[seat], card = lastUnitInDiscard(p.discard, maxCost);
  if (!card || !g.hasRoom(site, seat)) return;
  p.discard = p.discard.filter((c) => c !== card);
  g.place(seat, card, site);
}
const row = (g: Game, seat: Seat, site: SiteIndex): UnitInst[] => g.row(site, seat).slice();
const mineAt = (s: GameState, seat: Seat, site: SiteIndex): boolean => s.sites[site].units[seat].length > 0;
const foesAt = (s: GameState, seat: Seat, site: SiteIndex): boolean => mineAt(s, foe(seat), site);
const burnFront = (n: number) => (g: Game, u: UnitInst, site: SiteIndex): void => g.damage(g.front(site, foe(u.owner)), n);

export const FX = record<CardFx>({
  // kiln
  'kindling-wren': { lastLight: burnFront(1) },
  'bellows-hand': { play: (g, _s, t) => g.temp(t.unit, 2) },
  'crackle-hound': { hurt: burnFront(2) },
  'twice-fired-urn': { dusk: (g, u) => g.temp(u, u.maxHealth - u.health) },
  'anvil-sister': { dusk: (g, u, site) => g.temp(g.front(site, u.owner), 2) },
  'slag-boar': { lastLight: burnFront(3) },
  'chimney-giant': { play: (g, seat, _t, _u, site) => { for (const u of row(g, foe(seat), site)) g.damage(u, 2); } },
  'stray-ember': { play: (g, _s, t) => g.damage(t.unit, 2) },
  'last-coal': { play: (g, seat, t) => { if (t.unit) g.buff(t.unit, 2, g.behind(seat) ? 3 : 0); } },
  'hammer-chorus': { allowSite: mineAt, play: (g, seat, t) => { for (const u of row(g, seat, t.site!)) { g.damage(u, 1); g.temp(u, 2); } } },
  'smoke-them-out': { allowSite: (s, seat, site) => mineAt(s, seat, site) || foesAt(s, seat, site), play: (g, seat, t) => { for (const u of [...row(g, seat, t.site!), ...row(g, foe(seat), t.site!)]) g.damage(u, 2); } },
  'open-the-kiln': { play: (g, _s, t) => g.damage(t.unit, 5) },
  // moss
  'hedge-sapling': { dawn: (g, u) => g.buff(u, 1) },
  'nut-hoarder': { dawn: (g, u) => g.embers(u.owner, 1) },
  'spore-gatherer': { play: (g, seat, _t, _u, site) => g.summonToken(seat, 'capling', site) },
  'thorn-hedge': { dusk: burnFront(1) },
  'bracken-ram': { play: (g, seat, _t, self, site) => { for (const u of row(g, seat, site)) if (u !== self) g.buff(u, 1, 1); } },
  'late-bloomer': { play: (g, seat, _t, self) => { if (self && g.behind(seat)) g.buff(self, 2, 2); } },
  'stag-of-seven-winters': {
    play: (g, seat, _t, _u, site) => { for (const i of [0, 1, 2] as const) if (i !== site) for (const u of row(g, seat, i)) g.buff(u, 1, 1); },
  },
  'bark-poultice': { play: (g, _s, t) => { if (t.unit) { g.heal(t.unit, t.unit.maxHealth); g.buff(t.unit, 0, 2); } } },
  'taproot': { allowUnit: (u) => u.health > u.power, play: (g, _s, t) => { if (t.unit) g.buff(t.unit, Math.max(0, t.unit.health - t.unit.power)); } },
  'a-wet-spring': { allowSite: mineAt, play: (g, seat, t) => { for (const u of row(g, seat, t.site!)) g.buff(u, 1, 2); } },
  // tide
  'reed-raft': { moved: (g, u, from, to) => { const f = g.front(from, u.owner); if (f) g.move(f, to); } },
  'one-legged-heron': { moved: (g, u) => g.draw(u.owner, 1) },
  'shell-pedlar': { play: (g, seat) => g.draw(seat, g.behind(seat) ? 2 : 1) },
  'squall-gull': { moved: (g, u, _from, to) => g.damage(g.front(to, foe(u.owner)), 1) },
  'lock-keeper': { allyMovesHere: (g, self, mover) => { g.buff(self, 1); g.buff(mover, 1); } },
  'undertow-eel': { allowUnit: (u) => CARD[u.def].cost <= 3, play: (g, _s, t) => { if (t.unit) g.bounce(t.unit); } },
  'sleepwalking-whale': {
    play: (g, seat, _t, _u, site) => { for (const u of row(g, foe(seat), site)) if (Math.max(0, u.power + u.tempPower) <= 3) g.bounce(u); },
  },
  'slip-the-mooring': { play: (g, seat, t) => { if (t.unit) g.bounce(t.unit); g.draw(seat, 1); } },
  'fair-crossing': { play: (g, seat, t) => { if (t.unit) { g.buff(t.unit, 1); g.keyword(t.unit, 'swift'); } g.draw(seat, 1); } },
  'rain-all-week': { allowSite: foesAt, play: (g, seat, t) => { for (const u of row(g, foe(seat), t.site!)) g.temp(u, -2); } },
  'back-to-the-sea': { play: (g, _s, t) => { if (t.unit) g.bounce(t.unit); } },
  // hush
  'tallow-moth': { lastLight: (g, u) => g.draw(u.owner, 1) },
  'wick-trimmer': { seeDeath: (g, self, dead) => { if (dead.owner === self.owner) g.buff(self, 1, 1); } },
  'marrow-leech': { dusk: (g, u, site) => { g.damage(g.front(site, foe(u.owner)), 1); g.buff(u, 0, 1); } },
  'masked-mourner': { play: (g, _s, t) => { if (t.unit) g.buff(t.unit, -2); } },
  'bier-crow': { play: (g, seat, _t, _u, site) => revive(g, seat, site, 3) },
  'fen-bellringer': { seeDeath: (g, self, _dead, site) => { if (g.siteOf(self) === site) g.damage(g.front(site, foe(self.owner)), 1); } },
  'fog-shepherd': { dusk: (g, u, site) => { for (const e of row(g, foe(u.owner), site)) g.temp(e, -1); } },
  'the-uncounted': {
    play: (g, seat, _t, self) => { if (self) g.buff(self, g.s.players[seat].discard.filter((c) => CARD[c.def]?.type === 'unit').length); },
  },
  'pinch-the-wick': { play: (g, seat, t) => { if (t.unit) g.destroy(t.unit); g.draw(seat, 2); } },
  'crows-due': { play: (g, seat, t) => g.damage(t.unit, g.behind(seat) ? 4 : 2) },
  'call-them-home': {
    allowSite: (s, seat, site) => s.sites[site].units[seat].length < RULES.siteSlots && !!lastUnitInDiscard(s.players[seat].discard),
    play: (g, seat, t) => revive(g, seat, t.site!),
  },
  'the-long-quiet': { play: (g, _s, t) => { if (t.unit) g.destroy(t.unit); } },
  // wayfarer
  'map-mender': { play: (g, seat) => g.draw(seat, 1) },
  'night-surveyor': { play: (g, _s, t) => { if (t.unit) g.keyword(t.unit, 'ward'); } },
  'cairn-mason': { hold: (g, u, site) => g.light(u.owner, 1, site) },
  'good-thick-coat': { play: (g, _s, t) => { if (t.unit) { g.buff(t.unit, 1); g.keyword(t.unit, 'ward'); } } },
});

export interface SiteFx {
  dawn?(g: Game, site: SiteIndex): void;
  dusk?(g: Game, site: SiteIndex): void;
  hold?(g: Game, seat: Seat, site: SiteIndex): void;
  arrive?(g: Game, u: UnitInst, site: SiteIndex): void; // played from hand
  moveIn?(g: Game, u: UnitInst, site: SiteIndex): void;
  death?(g: Game, u: UnitInst, site: SiteIndex): void;
  freeMoves?: boolean;
  noRites?: boolean;
}
const everyone = (g: Game, site: SiteIndex): UnitInst[] => [...row(g, g.s.first, site), ...row(g, foe(g.s.first), site)];
export const SITE_FX = record<SiteFx>({
  'peat-hollow': { dawn: (g, site) => { for (const u of everyone(g, site)) g.heal(u, 2); } },
  'whistling-arch': { dusk: (g, site) => { g.temp(g.front(site, 0), 2); g.temp(g.front(site, 1), 2); } },
  'drowned-causeway': { moveIn: (g, u) => g.buff(u, 1) },
  'crooked-beacon': { hold: (g, seat, site) => g.light(seat, 1, site) },
  'ash-pit': { dusk: (g, site) => { for (const u of everyone(g, site)) g.damage(u, 1); } },
  'gossip-well': { hold: (g, seat) => g.draw(seat, 1) },
  'shearers-fold': { arrive: (g, u) => g.buff(u, 0, 2) },
  'tumbled-cairn': { death: (g, u) => g.embers(u.owner, 1) },
  'moth-gate': { freeMoves: true },
  'quiet-acre': { noRites: true },
});

export interface WardenFx {
  power(g: Game, seat: Seat, t: Picked): void;
  dawn?(g: Game, seat: Seat): void;
  allyHurt?(g: Game, u: UnitInst, site: SiteIndex): void;
  allyMove?(g: Game, u: UnitInst, to: SiteIndex): void;
  allyDeath?(g: Game, u: UnitInst, site: SiteIndex): void;
}
export const WARDEN_FX = record<WardenFx>({
  'marl-osterby': {
    power: (g, _s, t) => { g.damage(t.unit, 1); g.temp(t.unit, 2); },
    allyHurt: (g, u) => g.buff(u, 1),
  },
  'wenna-loambridge': {
    power: (g, _s, t) => { if (t.unit) g.buff(t.unit, 1, 1); },
    dawn: (g, seat) => { for (const u of g.allies(seat)) g.heal(u, 1); },
  },
  'tamsin-eelwright': {
    power: (g, _s, t) => { if (t.unit) { g.keyword(t.unit, 'swift'); t.unit.moved = false; } },
    allyMove: (g, u) => g.temp(u, 1),
  },
  'ivo-duskwell': {
    power: (g, _s, t) => g.temp(t.unit, -2),
    allyDeath: (g, u, site) => g.damage(g.front(site, foe(u.owner)), 1),
  },
});
