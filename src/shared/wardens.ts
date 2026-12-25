import type { WardenDef } from './types.ts';

/** Official Champion Legends. Internal ids remain stable for saved decks and the engine. */
export const WARDENS: WardenDef[] = [
  {
    id: 'marl-osterby', name: 'Daughter of the Void', title: 'Kai’Sa', code: 'OGN-247/298', orders: ['kiln', 'tide'], motif: 'kilnpot',
    power: { name: 'Add Power', cost: 0, marks: 0, speed: 'instant', target: 'none', chooseDomain: true, adds: 'spellPower', text: 'Reaction — Add 1 Fury or Mind Power. Use only to play spells. This resource-adding ability cannot be reacted to.' },
  },
  {
    id: 'wenna-loambridge', name: 'Blind Monk', title: 'Lee Sin', code: 'OGN-257/298', orders: ['moss', 'body'], motif: 'leaf',
    power: { name: 'Buff', cost: 1, marks: 0, speed: 'plain', target: 'ally', text: 'Buff a friendly unit. If it does not have a buff, it gets a +1 Might buff.' },
  },
  {
    id: 'tamsin-eelwright', name: 'Nine-Tailed Fox', title: 'Ahri', code: 'OGN-255/298', orders: ['tide', 'moss'], motif: 'boat',
    passive: { name: 'Legend ability', text: 'When an enemy unit attacks a battlefield you control, give it −1 Might this turn, to a minimum of 1.' },
  },
  {
    id: 'ivo-duskwell', name: 'Loose Cannon', title: 'Jinx', code: 'OGN-251/298', orders: ['hush', 'kiln'], motif: 'bell',
    passive: { name: 'Beginning Phase', text: 'At the start of your Beginning Phase, draw 1 if you have one or fewer cards in your hand.' },
  },
  {
    id: 'herald-arcane', name: 'Herald of the Arcane', title: 'Viktor', code: 'OGN-265/298', orders: ['tide', 'order'], motif: 'anvil',
    power: { name: 'Play Recruit', cost: 1, marks: 0, speed: 'plain', target: 'none', text: 'Play a 1 Might Recruit unit token into your Base.' },
  },
];
export const WARDEN: Record<string, WardenDef> = Object.assign(Object.create(null), Object.fromEntries(WARDENS.map((w) => [w.id, w])));
