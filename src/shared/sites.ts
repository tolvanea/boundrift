import type { SiteDef } from './types.ts';

/** What each text does is implemented under the same id in effects.ts. */
export const SITES: SiteDef[] = [
  { id: 'peat-hollow', name: 'Peat Hollow', motif: 'leaf', text: 'Hold: notch one of your units here.' },
  { id: 'whistling-arch', name: 'Whistling Arch', motif: 'spear', text: 'Units here have charge 1.' },
  { id: 'drowned-causeway', name: 'Drowned Causeway', motif: 'wave', text: 'Units here have roam.' },
  { id: 'crooked-beacon', name: 'Crooked Beacon', motif: 'lantern', text: 'Take: gain 1 ember.' },
  { id: 'ash-pit', name: 'Ash Pit', motif: 'smoke', text: 'When a standoff starts here, deal 1 damage to every unit here.' },
  { id: 'gossip-well', name: 'Gossip Well', motif: 'scroll', text: 'Take: draw a card, then discard your oldest card.' },
  { id: 'shearers-fold', name: "Shearers' Fold", motif: 'shield', text: 'Units here have brace 1.' },
  { id: 'tumbled-cairn', name: 'Tumbled Cairn', motif: 'stone', text: 'When a unit dies here, its owner kindles 1 spent wick.' },
  { id: 'moth-gate', name: 'Moth Gate', motif: 'moth', text: 'Burying a card here is free.' },
  { id: 'quiet-acre', name: 'Quiet Acre', motif: 'veil', text: 'Units here have wary 1.' },
];
export const SITE: Record<string, SiteDef> = Object.assign(Object.create(null), Object.fromEntries(SITES.map((s) => [s.id, s])));
