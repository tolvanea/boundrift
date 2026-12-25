import type { SiteDef } from './types.ts';

export const SITES: SiteDef[] = [
  { id: 'peat-hollow', name: 'Peat Hollow', motif: 'leaf', text: 'Dawn: all units here heal 2.' },
  { id: 'whistling-arch', name: 'Whistling Arch', motif: 'spear', text: 'Dusk: the front unit on each side gets +2 power this round.' },
  { id: 'drowned-causeway', name: 'Drowned Causeway', motif: 'wave', text: 'A unit that moves here gets +1 power.' },
  { id: 'crooked-beacon', name: 'Crooked Beacon', motif: 'lantern', text: 'Hold: gain 1 more light.' },
  { id: 'ash-pit', name: 'Ash Pit', motif: 'smoke', text: 'Dusk: all units here take 1 damage.' },
  { id: 'gossip-well', name: 'Gossip Well', motif: 'scroll', text: 'Hold: draw a card.' },
  { id: 'shearers-fold', name: "Shearers' Fold", motif: 'shield', text: 'A unit played here gets +2 health.' },
  { id: 'tumbled-cairn', name: 'Tumbled Cairn', motif: 'stone', text: 'When a unit dies here, its owner gains 1 ember.' },
  { id: 'moth-gate', name: 'Moth Gate', motif: 'moth', text: 'Moving to or from here is free.' },
  { id: 'quiet-acre', name: 'Quiet Acre', motif: 'veil', text: 'Rites cannot target this site or units here.' },
];
export const SITE: Record<string, SiteDef> = Object.assign(Object.create(null), Object.fromEntries(SITES.map((s) => [s.id, s])));
