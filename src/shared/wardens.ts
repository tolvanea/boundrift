import type { WardenDef } from './types.ts';

/** A warden's power spends the warden, so it works once per own turn cycle. */
export const WARDENS: WardenDef[] = [
  {
    id: 'marl-osterby', name: 'Marl Osterby', title: 'Keeper of the Long Firing', orders: ['kiln', 'tide'], motif: 'kilnpot',
    power: { name: 'Stoke', cost: 1, marks: 0, speed: 'quick', target: 'ally', text: 'Deal 1 damage to an ally. It gets +2 power this turn.' },
    passive: { name: 'Well Fired', text: 'The first time each turn your unit survives damage outside a clash, draw a card.' },
  },
  {
    id: 'wenna-loambridge', name: 'Wenna Loambridge', title: 'Mender of Hedges', orders: ['moss', 'hush'], motif: 'leaf',
    power: { name: 'Graft', cost: 1, marks: 0, speed: 'plain', target: 'ally', text: 'Notch an ally.' },
    passive: { name: 'Patient Ground', text: 'Your notched units have brace 1.' },
  },
  {
    id: 'tamsin-eelwright', name: 'Tamsin Eelwright', title: 'Pilot of the Fog Ferry', orders: ['tide', 'moss'], motif: 'boat',
    power: { name: 'Cast Off', cost: 2, marks: 0, speed: 'quick', target: 'ally', text: 'Return an ally at a cairn to your camp. Ready it.' },
    passive: { name: 'Following Wind', text: 'The first unit you move each turn gets +1 power this turn.' },
  },
  {
    id: 'ivo-duskwell', name: 'Ivo Duskwell', title: 'Ringer of the Low Bell', orders: ['hush', 'kiln'], motif: 'bell',
    power: { name: 'Hush Now', cost: 1, marks: 0, speed: 'instant', target: 'enemy', text: 'An enemy gets −2 power this turn.' },
    passive: { name: 'Answering Toll', text: 'The first time each turn an ally dies, gain 1 ember.' },
  },
];
export const WARDEN: Record<string, WardenDef> = Object.assign(Object.create(null), Object.fromEntries(WARDENS.map((w) => [w.id, w])));
