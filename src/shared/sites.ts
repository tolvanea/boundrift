import type { SiteDef } from './types.ts';

/** Official Battlefields. Effects are implemented under the same stable internal ids. */
export const SITES: SiteDef[] = [
  { id: 'peat-hollow', name: 'Navori Fighting Pit', code: 'OGN-283/298', motif: 'leaf', text: 'Hold: Buff a unit here.' },
  { id: 'whistling-arch', name: 'Grove of the God-Willow', code: 'OGN-280/298', motif: 'spear', text: 'Hold: Draw 1.' },
  { id: 'drowned-causeway', name: 'Windswept Hillock', code: 'OGN-297/298', motif: 'wave', text: 'Units here have Ganking.' },
  { id: 'crooked-beacon', name: 'The Papertree', code: 'SFD-219/221', motif: 'lantern', text: 'Hold: Each player channels 1 rune exhausted.' },
  { id: 'ash-pit', name: 'Minefield', code: 'SFD-212/221', motif: 'smoke', text: 'Conquer: Put the top 2 cards of your Main Deck into your Trash.' },
  { id: 'gossip-well', name: 'Seat of Power', code: 'SFD-217/221', motif: 'scroll', text: 'Conquer: Draw 1 for each other battlefield you control.' },
  { id: 'shearers-fold', name: 'Cosmic Vista', code: 'RAD-160/167', motif: 'shield', text: 'Hold: If your Rune Deck is empty, score 1 point.' },
  { id: 'tumbled-cairn', name: 'Shadow Temple', code: 'VEN-165/166', motif: 'stone', text: 'Hold: Put the top 3 cards of your Main Deck into your Trash.' },
  { id: 'moth-gate', name: "The Arena's Greatest", code: 'OGN-290/298', motif: 'moth', text: 'At the start of each player’s first Beginning Phase, that player gains 1 point.' },
  { id: 'quiet-acre', name: 'Trifarian War Camp', code: 'OGN-294/298', motif: 'veil', text: 'Units here have +1 Might.' },
];
export const SITE: Record<string, SiteDef> = Object.assign(Object.create(null), Object.fromEntries(SITES.map((s) => [s.id, s])));
