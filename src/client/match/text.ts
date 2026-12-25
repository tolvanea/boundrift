import type { Action, GameEvent, Place, PlayerView, Seat, SiteIndex, StackItem, Target, UnitInst } from '../../shared/types.ts';
import { CARD } from '../../shared/cards.ts';
import { SITE } from '../../shared/sites.ts';
import { WARDEN } from '../../shared/wardens.ts';

export const KEYWORD_TEXT: Record<string, string> = {
  guard: 'Must be felled before units without guard.',
  lag: 'Is felled last.',
  roam: 'May move from cairn to cairn.',
  eager: 'Pay 1 ember and 1 glint more, and it arrives ready.',
  fleeting: 'Dies at your next dawn, before you score.',
  bury: 'Pay 1 glint to put it face down at a cairn you hold. From the next turn it is free and instant there.',
  charge: 'Extra power while attacking.',
  brace: 'Extra power while defending.',
  wary: 'Enemy rites and abilities cost this many glints more to target it.',
  quick: 'Also works in a standoff, on either turn.',
  instant: 'As quick, and can also answer something on the stack.',
};
export const TRIGGER_TEXT: Record<string, string> = {
  Arrive: 'when it comes into play from your hand', 'Last Light': 'when it dies', Dawn: 'as your turn starts', Dusk: 'as your turn ends',
  Take: 'when you take its cairn', Hold: 'when you score its cairn at dawn', Attack: 'when it attacks', Defend: 'when it defends', Chorus: 'if you played another card this turn',
};
const NUMBERED = ['charge', 'brace', 'wary'];
export const keywordLabel = (k: string, n: number) => (NUMBERED.includes(k) ? `${k} ${n}` : k);

export const viewUnits = (v: PlayerView, seat: Seat, place: Place): UnitInst[] => (place === 'camp' ? (seat === v.seat ? v.me : v.foe).camp : v.sites[place].units[seat]);
export const findUnit = (v: PlayerView, uid: number): { unit: UnitInst; place: Place } | null => {
  for (const place of ['camp', 0, 1] as const) for (const seat of [0, 1] as const) for (const unit of viewUnits(v, seat, place)) if (unit.uid === uid) return { unit, place };
  return null;
};
export const siteName = (v: PlayerView, i: SiteIndex) => SITE[v.sites[i].def]?.name ?? 'the cairn';
export const defName = (def: string) => CARD[def]?.name ?? WARDEN[def]?.power.name ?? SITE[def]?.name ?? 'a card';
export const targetName = (v: PlayerView, t: Target | undefined): string => {
  if (!t) return '';
  if (t.kind === 'site') return siteName(v, t.site);
  if (t.kind === 'item') { const i = v.stack.find(x => x.id === t.id); return i ? defName(i.def) : 'a rite'; }
  const f = findUnit(v, t.uid); return f ? defName(f.unit.def) : 'a unit';
};
export const itemLabel = (i: StackItem) => (i.trigger ? { arrive: 'Arrive', lastLight: 'Last Light', dawn: 'Dawn', dusk: 'Dusk', take: 'Take', hold: 'Hold', attack: 'Attack', defend: 'Defend', other: 'Effect' }[i.trigger] : i.kind === 'power' ? 'Warden' : 'Rite');

export interface LogLine { id: number; who: 'me' | 'foe' | null; text: string; round?: boolean }
/** One readable line per event, or null for noise. `v` is the display state just before the event. */
export function describe(e: GameEvent, v: PlayerView): Omit<LogLine, 'id'> | null {
  const who = (s: Seat): 'me' | 'foe' => (s === v.seat ? 'me' : 'foe');
  const nm = (s: Seat) => (s === v.seat ? 'You' : v.foe.name);
  const un = (uid: number) => { const f = findUnit(v, uid); return f ? defName(f.unit.def) : 'A unit'; };
  const own = (uid: number) => { const f = findUnit(v, uid); return f ? who(f.unit.owner) : null; };
  const at = (p: Place) => (p === 'camp' ? 'camp' : siteName(v, p));
  switch (e.t) {
    case 'turnStart': return { who: null, text: e.seat === v.seat ? `Turn ${e.turn}: yours.` : `Turn ${e.turn}: ${v.foe.name}.`, round: true };
    case 'draw': return e.card ? { who: who(e.seat), text: `You draw ${defName(e.card.def)}.` } : null;
    case 'reshuffle': return { who: who(e.seat), text: `${nm(e.seat)}: the deck is empty, so the discard is shuffled in.` };
    case 'play': return { who: who(e.seat), text: `${nm(e.seat)} played ${defName(e.def)}${e.from === 'buried' ? ' from the ground' : ''}${e.place !== undefined && e.place !== 'camp' ? ` at ${at(e.place)}` : ''}.` };
    case 'bury': return { who: who(e.seat), text: `${nm(e.seat)} buried a card at ${siteName(v, e.site)}.` };
    case 'unearth': return { who: who(e.seat), text: `${defName(e.def)}, buried at ${siteName(v, e.site)}, is lost.` };
    case 'stack': return e.item.kind === 'power' ? { who: who(e.item.seat), text: `${nm(e.item.seat)} used ${defName(e.item.def)}.` } : null;
    case 'resolve': return e.fizzled ? { who: null, text: `${defName(e.def)} has no effect.` } : null;
    case 'tool': return e.unit === null ? null : { who: who(e.seat), text: `${defName(e.tool.def)} is fitted to ${un(e.unit)}.` };
    case 'move': return { who: who(e.seat), text: `${e.uids.map(un).join(', ')} ${e.recall ? 'went back to camp' : `moved to ${at(e.to)}`}.` };
    case 'pass': return e.auto ? { who: who(e.seat), text: `${nm(e.seat)} ran out of time.` } : null;
    case 'standoff': return { who: who(e.mover), text: `Standoff at ${siteName(v, e.site)}.` };
    case 'clash': return { who: null, text: `Clash at ${siteName(v, e.site)}: ${e.attack} against ${e.defend}.` };
    case 'damage': return { who: own(e.uid), text: `${un(e.uid)} takes ${e.amount} damage.` };
    case 'buff': return { who: own(e.uid), text: e.notch ? `${un(e.uid)} is notched.` : `${un(e.uid)} gets ${signed(e.power)} power${e.temp ? ' this turn' : ''}.` };
    case 'keyword': return { who: own(e.uid), text: `${un(e.uid)} gains ${e.keyword}.` };
    case 'daze': return { who: own(e.uid), text: `${un(e.uid)} is dazed.` };
    case 'death': return { who: who(e.seat), text: `${defName(e.def)} dies.` };
    case 'bounce': return { who: who(e.seat), text: `${defName(e.def)} returns to hand.` };
    case 'light': return { who: who(e.seat), text: `${nm(e.seat)} gained ${e.amount} light${e.site !== undefined ? ` for ${e.why === 'take' ? 'taking' : 'holding'} ${siteName(v, e.site)}` : ''}.` };
    case 'lightDenied': return { who: who(e.seat), text: `The last light cannot come from one cairn: ${nm(e.seat) === 'You' ? 'you draw' : 'they draw'} a card instead.` };
    default: return null;
  }
}
export const signed = (n: number) => (n < 0 ? `−${-n}` : `+${n}`);

/** What the player has picked up. */
export type Pick =
  | { kind: 'card'; uid: number; eager?: boolean; bury?: boolean } // from hand, companion or buried; also a tool's own effect
  | { kind: 'units'; uids: number[]; from: Place }
  | { kind: 'tool'; uid: number }
  | { kind: 'power' };

/** Legal actions that could still follow from what is picked. */
export function matching(legal: Action[], p: Pick): Action[] {
  return legal.filter(a => {
    if (p.kind === 'card') return p.bury ? a.type === 'bury' && a.card === p.uid : a.type === 'play' && a.card === p.uid && !!a.eager === !!p.eager;
    if (p.kind === 'units') return a.type === 'move' && a.units.length === 1 && p.uids.includes(a.units[0]);
    if (p.kind === 'tool') return a.type === 'fit' && a.tool === p.uid;
    return a.type === 'power';
  });
}
/** Why a thing cannot be used at all right now. */
export function whyNot(v: PlayerView, p: Pick): string {
  if (v.phase !== 'day') return 'The game has not started yet.';
  if (v.active !== v.seat) return `Wait: ${v.foe.name} is acting.`;
  if (v.pending) return 'Make your choice first.';
  const plain = v.stack.length ? 'Only instant cards can answer the stack.' : v.standoff ? 'Only quick and instant cards work in a standoff.' : null;
  if (p.kind === 'power') return v.me.wardenSpent ? 'Your warden is spent until your next turn.' : WARDEN[v.me.warden].power.speed === 'plain' && plain ? plain : 'You cannot pay for that, or there is nothing to target.';
  if (p.kind === 'units') { const f = findUnit(v, p.uids[0]); return plain ?? (f?.unit.spent ? 'It is spent. It wakes on your next turn.' : 'It cannot move.'); }
  if (p.kind === 'tool') return plain ?? 'You cannot pay to fit it, or you have no unit.';
  const c = CARD[cardOf(v, p.uid) ?? ''];
  if (!c) return 'That card cannot be played.';
  if (c.speed === 'plain' && plain) return plain;
  if (c.speed === 'quick' && v.stack.length) return plain!;
  const ready = v.me.wicks.filter(w => !w.spent).length + v.me.embers;
  if (ready < c.cost) return `It costs ${c.cost} embers and you can make ${ready}.`;
  if (c.order !== 'wayfarer' && c.marks > v.me.glints[c.order] + v.me.wicks.filter(w => w.order === c.order).length) return `It needs ${c.marks} ${c.order} glint${c.marks > 1 ? 's' : ''}, and you have no such wick.`;
  return 'There is nothing it can target.';
}
export function cardOf(v: PlayerView, uid: number): string | undefined {
  return [...v.me.hand, ...(v.me.companion ? [v.me.companion] : []), ...v.me.tools, ...v.sites.flatMap(x => (x.buried?.seat === v.seat && x.buried.card ? [x.buried.card] : []))].find(c => c.uid === uid)?.def;
}
const SPEC = { ally: 'Choose one of your units.', enemy: 'Choose an enemy unit.', unit: 'Choose a unit.', site: 'Choose a cairn.', rite: 'Choose a rite on the stack.', none: 'Play it?' } as const;
export function promptFor(v: PlayerView, p: Pick): string {
  if (p.kind === 'units') return p.uids.length > 1 ? 'Choose where they go together.' : 'Choose where to move, or pick more units.';
  if (p.kind === 'tool') return 'Choose a unit to carry it.';
  if (p.kind === 'power') return SPEC[WARDEN[v.me.warden].power.target];
  if (p.bury) return 'Choose a cairn you hold.';
  const c = CARD[cardOf(v, p.uid) ?? ''];
  return !c ? '' : c.type === 'unit' ? 'Choose your camp or a cairn you hold.' : SPEC[c.target];
}
/** What the game is waiting for, in a few words. */
export function situation(v: PlayerView): { title: string; pass: string } {
  const mine = v.active === v.seat;
  if (v.phase === 'over') return { title: 'Game over', pass: '' };
  if (v.phase === 'mulligan') return { title: 'Opening hands', pass: '' };
  if (!mine) return { title: v.stack.length ? 'They may answer' : v.standoff ? 'Their move in the standoff' : 'Their turn', pass: 'Wait' };
  if (v.pending) return { title: v.pending.kind === 'assign' ? 'Divide the damage' : 'Choose a target', pass: '' };
  if (v.stack.length) return { title: v.stack[v.stack.length - 1].seat === v.seat ? 'Yours is waiting' : 'Answer it?', pass: v.passes ? 'Let it happen' : 'No answer' };
  if (v.standoff) return { title: 'Standoff', pass: v.standoff.passes ? 'Settle it' : 'Pass' };
  return { title: 'Your turn', pass: 'End turn' };
}
