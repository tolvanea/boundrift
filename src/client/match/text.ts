import type { Action, GameEvent, Place, PlayerView, Picks, Seat, SiteIndex, StackItem, Target, UnitInst, WickOrder } from '../../shared/types.ts';
import { CARD } from '../../shared/cards.ts';
import { findTool, sameTarget } from '../../shared/core.ts';
import { stateFromView } from '../../shared/engine.ts';
import { SITE } from '../../shared/sites.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { DOMAIN_NAME } from '../../shared/domains.ts';

export const KEYWORD_TEXT: Record<string, string> = {
  guard: 'Must be assigned combat damage before units without Tank.',
  lag: 'Must be assigned combat damage last.',
  roam: 'May use a standard move to move from battlefield to battlefield.',
  eager: 'You may pay 1 Energy and 1 Power more to have it enter ready.',
  fleeting: 'Kill it at the start of its controller’s next Beginning Phase, before scoring.',
  bury: 'Hide it for 1 Power at a battlefield you control. From the next turn, play it there for 0 with Reaction.',
  charge: 'Extra Might while attacking.',
  brace: 'Extra Might while defending.',
  wary: 'Opponents must pay this much additional Power to choose it with a spell or ability.',
  omen: 'When you play it, look at the top card of your Main Deck. You may recycle it.',
  forage: 'When it conquers or holds, gain this much XP.',
  snatch: 'Has Reaction. When you play this Equipment, attach it to a unit you control.',
  deft: 'When you play it, you may Equip one of your Equipment to it for 1 Power less, even if already attached.',
  pounce: 'You may play it with Reaction to a battlefield where you have units.',
  singular: 'Your deck can have only one card with this name.',
  stir: 'Pay its Empower cost once. It stays Empowered while in play.',
  echo: 'You may pay this additional cost to repeat the spell’s effect with new choices.',
  ebb: 'You may play this from your Trash for its Flow cost, then banish it.',
  quick: 'May also be played on your turn or in showdowns.',
  instant: 'Play any time, even before spells and abilities resolve.',
};
export const TRIGGER_TEXT: Record<string, string> = {
  Deathknell: 'when it dies', Arrive: 'when it comes into play', 'Last Light': 'when it dies', Dawn: 'at the start of your Beginning Phase', Dusk: 'at the end of your turn',
  Conquer: 'when it conquers a battlefield', Take: 'when it conquers a battlefield', Hold: 'when it holds a battlefield', Attack: 'when it attacks', Defend: 'when it defends', Legion: 'if you played another card this turn', Chorus: 'if you played another card this turn',
};
const KEYWORD_NAME: Record<string, string> = {
  guard: 'Tank', lag: 'Backline', roam: 'Ganking', eager: 'Accelerate', fleeting: 'Temporary', bury: 'Hidden', charge: 'Assault', brace: 'Shield', wary: 'Deflect',
  omen: 'Vision', forage: 'Hunt', snatch: 'Quick-Draw', deft: 'Weaponmaster', pounce: 'Ambush', singular: 'Unique', stir: 'Empower', echo: 'Repeat', ebb: 'Flow', quick: 'Action', instant: 'Reaction',
};
const NUMBERED = ['charge', 'brace', 'wary', 'forage'];
export const keywordLabel = (k: string, n: number) => `${KEYWORD_NAME[k] ?? k}${NUMBERED.includes(k) ? ` ${n}` : ''}`;

const PLACES = ['camp', 0, 1] as const;
export const viewUnits = (v: PlayerView, seat: Seat, place: Place): UnitInst[] => (place === 'camp' ? (seat === v.seat ? v.me : v.foe).camp : v.sites[place].units[seat]);
export const findUnit = (v: PlayerView, uid: number): { unit: UnitInst; place: Place } | null => {
  for (const place of ['camp', 0, 1] as const) for (const seat of [0, 1] as const) for (const unit of viewUnits(v, seat, place)) if (unit.uid === uid) return { unit, place };
  return null;
};
export const siteName = (v: PlayerView, i: SiteIndex) => SITE[v.sites[i].def]?.name ?? 'the battlefield';
export const defName = (def: string) => CARD[def]?.name ?? WARDEN[def]?.power?.name ?? SITE[def]?.name ?? 'a card';
export const targetName = (v: PlayerView, t: Target | undefined): string => {
  if (!t) return '';
  if (t.kind === 'site') return siteName(v, t.site);
  if (t.kind === 'base') return t.seat === v.seat ? 'your Base' : 'their Base';
  if (t.kind === 'item') { const i = v.stack.find(x => x.id === t.id); return i ? defName(i.def) : 'a spell'; }
  if (t.kind === 'tool') return defName(findTool(stateFromView(v), t.uid)?.tool.def ?? '');
  if (t.kind === 'card') return defName([...v.me.discard, ...v.foe.discard].find(c => c.uid === t.uid)?.def ?? '');
  const f = findUnit(v, t.uid); return f ? defName(f.unit.def) : 'a unit';
};
export const itemLabel = (i: StackItem) => (i.trigger ? { arrive: 'Play', lastLight: 'Deathknell', dawn: 'Beginning', dusk: 'End of turn', take: 'Conquer', hold: 'Hold', attack: 'Attack', defend: 'Defend', other: 'Effect', omen: 'Vision', forage: 'Hunt', fade: 'Temporary', snatch: 'Quick-Draw', deft: 'Weaponmaster' }[i.trigger] : { power: 'Legend', fit: 'Equip', stir: CARD[i.def]?.stir ? 'Empower' : 'Ability', rite: i.again ? 'Spell, repeated' : 'Spell', trigger: 'Effect' }[i.kind]);

export interface LogLine { id: number; who: 'me' | 'foe' | null; text: string; round?: boolean }
/** One readable line per event, or null for noise. `v` is the display state just before the event. */
export function describe(e: GameEvent, v: PlayerView): Omit<LogLine, 'id'> | null {
  const who = (s: Seat): 'me' | 'foe' => (s === v.seat ? 'me' : 'foe');
  const nm = (s: Seat) => (s === v.seat ? 'You' : v.foe.name);
  const un = (uid: number) => { const f = findUnit(v, uid); return f ? defName(f.unit.def) : 'A unit'; };
  const own = (uid: number) => { const f = findUnit(v, uid); return f ? who(f.unit.owner) : null; };
  const at = (p: Place) => (p === 'camp' ? 'Base' : siteName(v, p));
  switch (e.t) {
    case 'turnStart': return { who: null, text: e.seat === v.seat ? `Turn ${e.turn}: yours.` : `Turn ${e.turn}: ${v.foe.name}.`, round: true };
    case 'draw': return e.card ? { who: who(e.seat), text: `You draw ${defName(e.card.def)}.` } : null;
    case 'reshuffle': return { who: who(e.seat), text: `${nm(e.seat)}: the Main Deck is empty, so the Trash is recycled into it.` };
    case 'play': return { who: who(e.seat), text: `${nm(e.seat)} played ${defName(e.def)}${e.from === 'buried' ? ' from facedown' : e.from === 'discard' ? ' from the Trash' : ''}${e.place !== undefined && e.place !== 'camp' ? ` at ${at(e.place)}` : ''}.` };
    case 'bury': return { who: who(e.seat), text: `${nm(e.seat)} hid a card at ${siteName(v, e.site)}.` };
    case 'unearth': return { who: who(e.seat), text: `${defName(e.def)} leaves the facedown zone at ${siteName(v, e.site)}.` };
    case 'stack': return e.item.kind === 'power' ? { who: who(e.item.seat), text: `${nm(e.item.seat)} used ${defName(e.item.def)}.` } : null;
    case 'discard': return { who: who(e.seat), text: `${nm(e.seat)} discarded ${defName(e.def)}.` };
    case 'omen': return { who: who(e.seat), text: `${nm(e.seat)} ${e.under ? 'recycled the top card' : 'kept the top card'}.` };
    case 'lore': return { who: who(e.seat), text: `${nm(e.seat)} gained ${e.amount} XP, ${e.total} in all.` };
    case 'stir': return { who: own(e.uid), text: `${un(e.uid)} is Empowered.` };
    case 'toolLost': return { who: who(e.seat), text: `${defName(e.def)} is killed.` };
    case 'lost': return { who: who(e.seat), text: `${defName(e.def)} is banished.` };
    case 'resolve': return e.declined ? { who: null, text: `${defName(e.def)}: declined.` } : e.fizzled ? { who: null, text: `${defName(e.def)} has no effect.` } : null;
    case 'tool': return e.unit === null ? null : { who: who(e.seat), text: `${defName(e.tool.def)} is attached to ${un(e.unit)}.` };
    case 'move': return { who: who(e.seat), text: `${e.uids.map(un).join(', ')} ${e.recall ? 'returned to Base' : `moved to ${at(e.to)}`}.` };
    case 'pass': return e.auto ? { who: who(e.seat), text: `${nm(e.seat)} ran out of time.` } : null;
    case 'standoff': return { who: who(e.mover), text: `Showdown at ${siteName(v, e.site)}.` };
    case 'clash': return { who: null, text: `Combat at ${siteName(v, e.site)}: ${e.attack} against ${e.defend}.` };
    case 'damage': return { who: own(e.uid), text: `${un(e.uid)} takes ${e.amount} damage.` };
    case 'buff': return { who: own(e.uid), text: e.notch ? `${un(e.uid)} is buffed.` : `${un(e.uid)} gets ${signed(e.power)} Might${e.temp ? ' this turn' : ''}.` };
    case 'keyword': return { who: own(e.uid), text: `${un(e.uid)} gains ${keywordLabel(e.keyword, 1)}.` };
    case 'daze': return { who: own(e.uid), text: `${un(e.uid)} is stunned.` };
    case 'death': return { who: who(e.seat), text: `${defName(e.def)} dies.` };
    case 'bounce': return { who: who(e.seat), text: `${defName(e.def)} returns to hand.` };
    case 'light': return { who: who(e.seat), text: `${nm(e.seat)} scored ${e.amount} point${e.amount === 1 ? '' : 's'}${e.site !== undefined ? ` for ${e.why === 'take' ? 'conquering' : 'holding'} ${siteName(v, e.site)}` : ''}.` };
    case 'lightDenied': return { who: who(e.seat), text: `The winning point cannot come from one conquest: ${nm(e.seat) === 'You' ? 'you draw' : 'they draw'} a card instead.` };
    default: return null;
  }
}
export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/** What the player has picked up. */
export type Pick =
  | { kind: 'card'; uid: number; eager?: boolean; bury?: boolean; echo?: boolean; repeat?: number; mode?: number; got?: Target[]; first?: Picks } // from hand, companion, buried or discard; also a tool's own effect
  | { kind: 'units'; uids: number[]; from: Place }
  | { kind: 'tool'; uid: number }
  | { kind: 'power'; domain?: WickOrder };

/** Legal actions that could still follow from what is picked. */
const runOf = (a: Action, p: Pick): Picks => (a.type === 'play' ? (p.kind === 'card' && p.first ? a.again ?? {} : a) : {});
const plain = (x: Picks) => JSON.stringify([x.mode ?? null, x.targets ?? []]);
/** Targets this action would still need after what was picked. */
export const missing = (a: Action, p: Pick): Target[] => (a.type === 'power' ? a.targets ?? [] : (runOf(a, p).targets ?? []).filter(t => !(p.kind === 'card' && p.got?.some(g => sameTarget(g, t)))));
/** Where a rite stands: `ready` can be done now, `more` says that further targets may be added. */
export function progress(legal: Action[], p: Pick): { ready: Action | null; more: boolean; modes: number[] } {
  const none = { ready: null, more: false, modes: [] };
  if (p.kind !== 'card' || p.bury) return none;
  if (p.repeat) {
    const count = p.repeat, targets = p.got ?? [];
    return { ready: targets.length === count ? { type: 'play', card: p.uid, targets } : null, more: targets.length < count, modes: [] };
  }
  const l = matching(legal, p).filter(a => a.type === 'play' && a.place === undefined);
  const modes = p.mode === undefined ? [...new Set(l.flatMap(a => runOf(a, p).mode ?? []))] : [];
  return modes.length ? { ...none, modes } : { ready: l.find(a => !missing(a, p).length) ?? null, more: l.some(a => missing(a, p).length > 0), modes };
}
/** Finishes one run: the action to send, or the pick for the echo's second run. */
export function finish(a: Action, p: Pick): Action | Pick {
  if (p.kind !== 'card' || !p.echo || p.first || a.type !== 'play') return a;
  return { kind: 'card', uid: p.uid, echo: true, first: { ...(a.mode === undefined ? {} : { mode: a.mode }), ...(a.targets ? { targets: a.targets } : {}) } };
}
export function matching(legal: Action[], p: Pick): Action[] {
  return legal.filter(a => {
    if (p.kind === 'card') {
      if (p.repeat) return a.type === 'play' && a.card === p.uid;
      if (p.bury) return a.type === 'bury' && a.card === p.uid;
      if (a.type !== 'play' || a.card !== p.uid || !!a.eager !== !!p.eager || !!a.again !== !!p.echo || (p.first && plain(a) !== plain(p.first))) return false;
      const run = runOf(a, p);
      return (p.mode === undefined || run.mode === p.mode) && (p.got ?? []).every(g => run.targets?.some(t => sameTarget(t, g)));
    }
    if (p.kind === 'units') return a.type === 'stir' ? p.uids.length === 1 && a.unit === p.uids[0] : a.type === 'move' && a.units.length === 1 && p.uids.includes(a.units[0]);
    if (p.kind === 'tool') return a.type === 'fit' && a.tool === p.uid;
    return a.type === 'power' && (p.domain === undefined || a.domain === p.domain);
  });
}
/** Why a thing cannot be used at all right now. */
export function whyNot(v: PlayerView, p: Pick): string {
  if (v.phase !== 'day') return 'The game has not started yet.';
  if (v.active !== v.seat) return `Wait: ${v.foe.name} is acting.`;
  if (v.pending) return 'Make your choice first.';
  const plain = v.stack.length ? 'Only Reaction cards can answer the Chain.' : v.standoff ? 'Only Action and Reaction cards work in a showdown.' : null;
  if (p.kind === 'power') return v.me.wardenSpent ? 'Your legend is exhausted until your next turn.' : WARDEN[v.me.warden].power!.speed === 'plain' && plain ? plain : 'You cannot pay for that, or there is nothing to choose.';
  if (p.kind === 'units') { const f = findUnit(v, p.uids[0]); return plain ?? (f?.unit.spent ? 'It is exhausted. It readies on your next turn.' : 'It cannot move.'); }
  if (p.kind === 'tool') return plain ?? 'You cannot pay to Equip it, or you have no unit.';
  const c = CARD[cardOf(v, p.uid) ?? ''];
  if (!c) return 'That card cannot be played.';
  if (c.speed === 'plain' && plain) return plain;
  if (c.speed === 'quick' && v.stack.length) return plain!;
  const ready = v.me.wicks.filter(w => !w.spent).length + v.me.embers;
  if (ready < c.cost) return `It costs ${c.cost} Energy and you can make ${ready}.`;
  if (c.order !== 'wayfarer' && c.marks > v.me.glints[c.order] + v.me.wicks.filter(w => w.order === c.order).length) return `It needs ${c.marks} ${DOMAIN_NAME[c.order]} Power, and you have no such rune.`;
  return 'There is nothing it can target.';
}
export function cardOf(v: PlayerView, uid: number): string | undefined {
  return [...v.me.hand, ...v.me.discard, ...PLACES.flatMap(p => viewUnits(v, v.seat, p).flatMap(u => u.tools)), ...(v.me.companion ? [v.me.companion] : []), ...v.me.tools, ...v.sites.flatMap(x => (x.buried?.seat === v.seat && x.buried.card ? [x.buried.card] : []))].find(c => c.uid === uid)?.def;
}
const SPEC = { ally: 'Choose a friendly unit.', enemy: 'Choose an enemy unit.', unit: 'Choose a unit.', site: 'Choose a battlefield.', location: 'Choose a Base or battlefield.', rite: 'Choose a spell on the Chain.', tool: 'Choose a gear.', mytool: 'Choose one of your Equipment.', fallen: 'Choose a unit in your Trash.', none: 'Play it?' } as const;
export function promptFor(v: PlayerView, p: Pick): string {
  if (p.kind === 'units') return p.uids.length > 1 ? 'Choose where they go together.' : 'Choose where to move, or pick more units.';
  if (p.kind === 'tool') return 'Choose a unit to attach it to.';
  if (p.kind === 'power') return WARDEN[v.me.warden].power!.chooseDomain && !p.domain ? 'Choose which domain of Power to add.' : SPEC[WARDEN[v.me.warden].power!.target];
  if (p.bury) return 'Choose a battlefield you control.';
  const c = CARD[cardOf(v, p.uid) ?? ''];
  if (c?.modes && p.mode === undefined) return p.first ? 'And the repeated effect?' : 'Choose what it does.';
  const spec = c?.modes ? c.modes[p.mode!].target : c?.target;
  if (c?.type === 'rite' && spec && (p.first || p.got?.length)) return p.first && !p.got?.length ? `Repeated effect. ${SPEC[spec]}` : 'Add another, or play it.';
  return !c ? '' : c.type === 'unit' ? 'Choose your Base or a battlefield you control.' : SPEC[spec!];
}
/** What the game is waiting for, in a few words. */
export function situation(v: PlayerView): { title: string; pass: string } {
  const mine = v.active === v.seat;
  if (v.phase === 'over') return { title: 'Game over', pass: '' };
  if (v.phase === 'mulligan') return { title: 'Opening hands', pass: '' };
  if (!mine) return { title: v.stack.length ? 'They may react' : v.standoff ? 'Their showdown action' : 'Their turn', pass: 'Wait' };
  if (v.pending) return { title: { assign: 'Assign the damage', split: 'Divide the damage', target: 'Choose a target', order: 'Choose the order', may: 'Use it?', omen: 'Vision', discard: 'Discard a card' }[v.pending.kind], pass: '' };
  if (v.stack.length) return { title: v.stack[v.stack.length - 1].seat === v.seat ? 'Yours is on the Chain' : 'React?', pass: v.passes ? 'Let it resolve' : 'No reaction' };
  if (v.standoff) return { title: 'Showdown', pass: v.standoff.passes ? 'End showdown' : 'Pass' };
  return { title: 'Your turn', pass: 'End turn' };
}
