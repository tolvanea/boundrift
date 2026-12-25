import type { WardenDef } from './types.ts';

export const WARDENS: WardenDef[] = [
  {
    id: 'marl-osterby', name: 'Marl Osterby', title: 'Keeper of the Long Firing', order: 'kiln', motif: 'kilnpot',
    power: { name: 'Stoke', cost: 1, target: 'ally', text: 'Deal 1 damage to an ally. It gets +2 power this round.' },
    passive: { name: 'Well Fired', text: 'When your unit survives damage outside a clash, it gets +1 power.' },
  },
  {
    id: 'wenna-loambridge', name: 'Wenna Loambridge', title: 'Mender of Hedges', order: 'moss', motif: 'leaf',
    power: { name: 'Graft', cost: 2, target: 'ally', text: 'An ally gets +1 power and +1 health.' },
    passive: { name: 'Patient Ground', text: 'Dawn: your units heal 1.' },
  },
  {
    id: 'tamsin-eelwright', name: 'Tamsin Eelwright', title: 'Pilot of the Fog Ferry', order: 'tide', motif: 'boat',
    power: { name: 'Cast Off', cost: 1, target: 'ally', text: 'Give an ally swift. It may move again this round.' },
    passive: { name: 'Following Wind', text: 'When your unit moves, it gets +1 power this round.' },
  },
  {
    id: 'ivo-duskwell', name: 'Ivo Duskwell', title: 'Ringer of the Low Bell', order: 'hush', motif: 'bell',
    power: { name: 'Hush Now', cost: 1, target: 'enemy', text: 'An enemy gets −2 power this round.' },
    passive: { name: 'Answering Toll', text: 'When your unit dies, deal 1 damage to the front enemy there.' },
  },
];
export const WARDEN: Record<string, WardenDef> = Object.assign(Object.create(null), Object.fromEntries(WARDENS.map((w) => [w.id, w])));
