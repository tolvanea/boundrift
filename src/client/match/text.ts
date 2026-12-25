import type { Action, GameEvent, PlayerView, Seat, SiteIndex, UnitInst } from '../../shared/types.ts';
import { CARD } from '../../shared/cards.ts';
import { SITE } from '../../shared/sites.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { RULES } from '../../shared/rules.ts';

export const KEYWORD_TEXT: Record<string, string> = {
  guard: 'Struck first in a clash.',
  swift: 'Moves for free, even in the round it arrives.',
  ward: 'The first damage it takes is prevented.',
  pierce: 'Strikes the back of the enemy line first and ignores guard.',
  regrow: 'Fully heals at dawn.',
};
export const TRIGGER_TEXT: Record<string, string> = {
  Arrive: 'when played from hand',
  'Last Light': 'when it dies',
  Dawn: 'at the start of each round',
  Dusk: 'just before the clashes',
  Hold: 'when you gain light from its cairn',
};
export const siteName = (v: PlayerView, i: SiteIndex) => SITE[v.sites[i].def]?.name ?? 'the cairn';
export const findUnit = (v: PlayerView, uid: number): { unit: UnitInst; site: SiteIndex } | null => {
  for (const i of [0, 1, 2] as const) for (const row of v.sites[i].units) for (const unit of row) if (unit.uid === uid) return { unit, site: i };
  return null;
};

export interface LogLine { id: number; who: 'me' | 'foe' | null; text: string; round?: boolean }
/** One readable line per event, or null for noise. `v` is the display state just before the event. */
export function describe(e: GameEvent, v: PlayerView): Omit<LogLine, 'id'> | null {
  const who = (s: Seat): 'me' | 'foe' => (s === v.seat ? 'me' : 'foe');
  const nm = (s: Seat) => (s === v.seat ? 'You' : v.foe.name);
  const un = (uid: number) => { const f = findUnit(v, uid); return f ? CARD[f.unit.def]?.name ?? 'a unit' : 'a unit'; };
  const own = (uid: number) => { const f = findUnit(v, uid); return f ? who(f.unit.owner) : null; };
  const at = (t: { kind: string; uid?: number; site?: SiteIndex } | undefined) => (!t ? '' : t.kind === 'unit' ? ` on ${un(t.uid!)}` : ` on ${siteName(v, t.site!)}`);
  switch (e.t) {
    case 'roundStart': return { who: null, text: `Round ${e.round}. Each cairn gives ${e.lightValue} light.`, round: true };
    case 'draw': return e.card ? { who: who(e.seat), text: `You draw ${CARD[e.card.def]?.name}.` } : null;
    case 'burn': return { who: who(e.seat), text: `${nm(e.seat)}: hand full, ${CARD[e.def]?.name} is lost.` };
    case 'play': return { who: who(e.seat), text: `${nm(e.seat)} played ${CARD[e.def]?.name}${e.site !== undefined ? ` at ${siteName(v, e.site)}` : ''}${at(e.target)}.` };
    case 'move': return { who: who(e.seat), text: `${un(e.uid)} moved to ${siteName(v, e.to)}.` };
    case 'power': return { who: who(e.seat), text: `${nm(e.seat)} used ${WARDEN[e.warden]?.power.name}${at(e.target)}.` };
    case 'pass': return { who: who(e.seat), text: e.auto ? `${nm(e.seat)} ran out of time and passed.` : `${nm(e.seat)} passed.` };
    case 'clashStart': return { who: null, text: `Clash at ${siteName(v, e.site)}.` };
    case 'damage': return { who: own(e.uid), text: `${un(e.uid)} takes ${e.amount} damage.` };
    case 'wardBreak': return { who: own(e.uid), text: `The ward on ${un(e.uid)} breaks.` };
    case 'heal': return e.amount > 0 ? { who: own(e.uid), text: `${un(e.uid)} heals ${e.amount}.` } : null;
    case 'buff': return { who: own(e.uid), text: `${un(e.uid)} gets ${[e.power && `${signed(e.power)} power`, e.health && `${signed(e.health)} health`].filter(Boolean).join(' and ')}${e.temp ? ' this round' : ''}.` };
    case 'keyword': return { who: own(e.uid), text: `${un(e.uid)} gains ${e.keyword}.` };
    case 'death': return { who: who(e.seat), text: `${CARD[e.def]?.name} dies.` };
    case 'bounce': return { who: who(e.seat), text: `${CARD[e.def]?.name} returns to hand.` };
    case 'embers': return { who: who(e.seat), text: `${nm(e.seat)} gained ${e.amount} ember${e.amount === 1 ? '' : 's'}.` };
    case 'light': return { who: who(e.seat), text: `${nm(e.seat)} gained ${e.amount} light${e.site !== undefined ? ` from ${siteName(v, e.site)}` : ''}.` };
    default: return null;
  }
}
export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

export type Pick =
  | { kind: 'card'; uid: number; site?: SiteIndex } // site: already chosen, now needs a target
  | { kind: 'unit'; uid: number }
  | { kind: 'power' };

/** Legal actions that could still follow from what is picked. */
export function matching(legal: Action[], p: Pick): Action[] {
  return legal.filter(a =>
    p.kind === 'card' ? a.type === 'play' && a.card === p.uid && (p.site === undefined || a.site === p.site)
      : p.kind === 'unit' ? a.type === 'move' && a.unit === p.uid : a.type === 'power');
}
/** Why a card, unit or power cannot be used at all right now; null when it can. */
export function whyNot(v: PlayerView, p: Pick): string | null {
  if (v.phase !== 'action') return 'The round has not started yet.';
  if (v.active !== v.seat) return `Wait: ${v.foe.name} is acting.`;
  const short = (cost: number) => `Not enough embers: it costs ${cost}, you have ${v.me.embers}.`;
  if (p.kind === 'power') {
    const w = WARDEN[v.me.warden].power;
    if (v.me.powerUsed) return `${w.name} is already used this round.`;
    if (v.me.embers < w.cost) return short(w.cost);
    return `${w.name} has nothing to target.`;
  }
  if (p.kind === 'unit') {
    const f = findUnit(v, p.uid);
    if (!f || f.unit.owner !== v.seat) return 'That unit is not yours to move.';
    if (f.unit.moved) return 'It has already moved this round.';
    if (f.unit.arrived && !f.unit.keywords.includes('swift')) return 'It arrived this round. It can move next round.';
    if ([0, 1, 2].every(i => i === f.site || v.sites[i].units[v.seat].length >= RULES.siteSlots)) return 'Your other lines are full.';
    return `Moving costs ${RULES.moveCost} ember, and you have none.`;
  }
  const c = CARD[v.me.hand.find(h => h.uid === p.uid)?.def ?? ''];
  if (!c) return 'That card is no longer in your hand.';
  if (v.me.embers < c.cost) return short(c.cost);
  if (c.type === 'unit') return `All your lines are full (${RULES.siteSlots} units each).`;
  return { ally: 'You have no unit it can target.', enemy: 'There is no enemy it can target.', unit: 'There is no unit it can target.', site: 'There is no cairn it can target.', none: 'It cannot be played now.' }[c.target];
}
/** Why this particular site or unit does not fit what is picked. */
export function whyNotHere(v: PlayerView, p: Pick, at: { site?: SiteIndex; uid?: number }): string {
  const unit = at.uid !== undefined ? findUnit(v, at.uid) : null, site = unit ? unit.site : at.site;
  const quiet = site !== undefined && v.sites[site].def === 'quiet-acre';
  if (p.kind === 'unit') {
    if (site === findUnit(v, p.uid)?.site) return 'It is already here.';
    if (site !== undefined && v.sites[site].units[v.seat].length >= RULES.siteSlots) return 'Your line there is full.';
    return whyNot(v, p) ?? 'It cannot move there.';
  }
  const c = p.kind === 'card' ? CARD[v.me.hand.find(h => h.uid === p.uid)?.def ?? ''] : undefined;
  if (c?.type === 'unit' && p.kind === 'card' && p.site === undefined) return `Your line there is full (${RULES.siteSlots} units).`;
  if (c?.type === 'rite' && quiet) return 'Rites cannot target Quiet Acre or units there.';
  const spec = c ? c.target : WARDEN[v.me.warden].power.target;
  if (spec === 'site') return 'It has no use at that cairn.';
  if (!unit) return spec === 'ally' ? 'Choose one of your units.' : spec === 'enemy' ? 'Choose an enemy unit.' : 'Choose a unit.';
  if (spec === 'ally' && unit.unit.owner !== v.seat) return 'It needs one of your own units.';
  if (spec === 'enemy' && unit.unit.owner === v.seat) return 'It needs an enemy unit.';
  return 'It cannot target that unit.';
}
export function promptFor(v: PlayerView, p: Pick): string {
  if (p.kind === 'unit') return 'Choose a cairn to move to.';
  const c = p.kind === 'card' ? CARD[v.me.hand.find(h => h.uid === p.uid)?.def ?? ''] : undefined;
  if (c?.type === 'unit' && p.kind === 'card' && p.site === undefined) return 'Choose a cairn.';
  const spec = c ? c.target : WARDEN[v.me.warden].power.target;
  return { ally: 'Choose one of your units.', enemy: 'Choose an enemy unit.', unit: 'Choose a unit.', site: 'Choose a cairn.', none: 'Play it?' }[spec];
}
