import type { CardDef, Keyword, Motif, Order, TargetSpec } from './types.ts';

type Extra = { k?: Keyword[]; t?: TargetSpec; token?: boolean };
const unit = (order: Order, id: string, name: string, cost: number, power: number, health: number, motif: Motif, text = '', x: Extra = {}): CardDef => ({
  id, name, order, type: 'unit', cost, power, health, text, motif, target: x.t ?? 'none',
  ...(x.k ? { keywords: x.k } : {}), ...(x.token ? { token: true } : {}),
});
const rite = (order: Order, id: string, name: string, cost: number, motif: Motif, target: TargetSpec, text: string): CardDef =>
  ({ id, name, order, type: 'rite', cost, text, motif, target });

/** What each text does is implemented under the same id in effects.ts. */
export const CARDS: CardDef[] = [
  // kiln: burn, temporary power, hurting your own units on purpose
  unit('kiln', 'kindling-wren', 'Kindling Wren', 1, 2, 1, 'spark', 'Last Light: deal 1 damage to the front enemy here.'),
  unit('kiln', 'bellows-hand', 'Bellows Hand', 2, 2, 3, 'smoke', 'Arrive: an ally gets +2 power this round.', { t: 'ally' }),
  unit('kiln', 'crackle-hound', 'Crackle Hound', 3, 3, 5, 'hound', 'When this survives damage outside a clash, deal 2 damage to the front enemy here.'),
  unit('kiln', 'twice-fired-urn', 'Twice-Fired Urn', 3, 1, 7, 'kilnpot', 'Dusk: gets +1 power this round for each damage on it.', { k: ['guard'] }),
  unit('kiln', 'anvil-sister', 'Anvil Sister', 4, 3, 6, 'anvil', 'Dusk: your front unit here gets +2 power this round.'),
  unit('kiln', 'slag-boar', 'Slag Boar', 5, 6, 5, 'flame', 'Last Light: deal 3 damage to the front enemy here.'),
  unit('kiln', 'chimney-giant', 'Chimney Giant', 8, 8, 9, 'hammer', 'Arrive: deal 2 damage to all enemies here.'),
  rite('kiln', 'stray-ember', 'Stray Ember', 1, 'spark', 'unit', 'Deal 2 damage to a unit.'),
  rite('kiln', 'last-coal', 'Last Coal', 2, 'flame', 'ally', 'An ally gets +2 power. If you have less light, it also gets +3 health.'),
  rite('kiln', 'hammer-chorus', 'Hammer Chorus', 2, 'hammer', 'site', 'Deal 1 damage to your units at a site. They get +2 power this round.'),
  rite('kiln', 'smoke-them-out', 'Smoke Them Out', 4, 'smoke', 'site', 'Deal 2 damage to all units at a site.'),
  rite('kiln', 'open-the-kiln', 'Open the Kiln', 4, 'flame', 'enemy', 'Deal 5 damage to an enemy.'),

  // moss: growth, healing, wide and tall
  unit('moss', 'hedge-sapling', 'Hedge Sapling', 1, 1, 2, 'root', 'Dawn: gets +1 power.'),
  unit('moss', 'lichen-toad', 'Lichen Toad', 2, 2, 4, 'leaf', '', { k: ['regrow'] }),
  unit('moss', 'nut-hoarder', 'Nut Hoarder', 3, 2, 5, 'acorn', 'Dawn: gain 1 ember.'),
  unit('moss', 'spore-gatherer', 'Spore Gatherer', 3, 2, 4, 'mushroom', 'Arrive: summon a 1/2 Capling here.'),
  unit('moss', 'thorn-hedge', 'Thorn Hedge', 3, 1, 6, 'root', 'Dusk: deal 1 damage to the front enemy here.', { k: ['guard'] }),
  unit('moss', 'bracken-ram', 'Bracken Ram', 4, 3, 4, 'stag', 'Arrive: your other units here get +1 power and +1 health.'),
  unit('moss', 'late-bloomer', 'Late Bloomer', 5, 5, 6, 'mushroom', 'Arrive: if you have less light, gets +2 power and +2 health.'),
  unit('moss', 'hollow-oak-bear', 'Hollow-Oak Bear', 6, 6, 9, 'bear', '', { k: ['regrow'] }),
  unit('moss', 'stag-of-seven-winters', 'Stag of Seven Winters', 8, 8, 9, 'stag', 'Arrive: your units at other sites get +1 power and +1 health.'),
  rite('moss', 'bark-poultice', 'Bark Poultice', 1, 'leaf', 'ally', 'Fully heal an ally. It gets +2 health.'),
  rite('moss', 'taproot', 'Taproot', 4, 'acorn', 'ally', "Raise an ally's power to match its health."),
  rite('moss', 'a-wet-spring', 'A Wet Spring', 4, 'leaf', 'site', 'Your units at a site get +1 power and +2 health.'),
  unit('moss', 'capling', 'Capling', 1, 1, 2, 'mushroom', '', { token: true }),

  // tide: movement, bounce, cards
  unit('tide', 'reed-otter', 'Reed Otter', 1, 1, 3, 'fish', '', { k: ['swift'] }),
  unit('tide', 'reed-raft', 'Reed Raft', 2, 1, 5, 'boat', 'When this moves, your front unit at the site it left follows.', { k: ['guard'] }),
  unit('tide', 'one-legged-heron', 'One-Legged Heron', 3, 3, 4, 'heron', 'When this moves, draw a card.'),
  unit('tide', 'shell-pedlar', 'Shell Pedlar', 3, 2, 4, 'shell', 'Arrive: draw a card. If you have less light, draw 2 instead.'),
  unit('tide', 'squall-gull', 'Squall Gull', 3, 3, 3, 'rain', 'When this moves, deal 1 damage to the front enemy there.', { k: ['swift'] }),
  unit('tide', 'lock-keeper', 'Lock Keeper', 4, 3, 6, 'boat', 'When another ally moves here, both get +1 power.'),
  unit('tide', 'undertow-eel', 'Undertow Eel', 5, 4, 5, 'fish', 'Arrive: return an enemy that costs 3 or less to hand.', { t: 'enemy' }),
  unit('tide', 'sleepwalking-whale', 'Sleepwalking Whale', 8, 8, 10, 'wave', 'Arrive: return all enemies here with 3 or less power to hand.'),
  rite('tide', 'slip-the-mooring', 'Slip the Mooring', 1, 'boat', 'ally', 'Return an ally to your hand. Draw a card.'),
  rite('tide', 'fair-crossing', 'Fair Crossing', 2, 'heron', 'ally', 'An ally gets +1 power and swift. Draw a card.'),
  rite('tide', 'rain-all-week', 'Rain All Week', 3, 'rain', 'site', 'Enemies at a site get −2 power this round.'),
  rite('tide', 'back-to-the-sea', 'Back to the Sea', 5, 'wave', 'enemy', 'Return an enemy to hand.'),

  // hush: deaths that pay, weakening, returning
  unit('hush', 'tallow-moth', 'Tallow Moth', 1, 1, 2, 'moth', 'Last Light: draw a card.'),
  unit('hush', 'wick-trimmer', 'Wick Trimmer', 2, 2, 3, 'candle', 'When another ally dies, this gets +1 power and +1 health.'),
  unit('hush', 'marrow-leech', 'Marrow Leech', 3, 2, 4, 'veil', 'Dusk: deal 1 damage to the front enemy here. This gets +1 health.'),
  unit('hush', 'masked-mourner', 'Masked Mourner', 3, 2, 4, 'mask', 'Arrive: an enemy gets −2 power.', { t: 'enemy' }),
  unit('hush', 'bier-crow', 'Bier Crow', 5, 3, 4, 'crow', 'Arrive: return the last unit of cost 3 or less from your discard here.'),
  unit('hush', 'fen-bellringer', 'Fen Bellringer', 4, 3, 6, 'bell', 'When another unit dies here, deal 1 damage to the front enemy here.'),
  unit('hush', 'fog-shepherd', 'Fog Shepherd', 5, 4, 6, 'veil', 'Dusk: enemies here get −1 power this round.'),
  unit('hush', 'the-uncounted', 'The Uncounted', 7, 6, 8, 'mask', 'Arrive: gets +1 power for each unit in your discard.'),
  rite('hush', 'pinch-the-wick', 'Pinch the Wick', 1, 'candle', 'ally', 'Destroy an ally. Draw 2 cards.'),
  rite('hush', 'crows-due', "Crow's Due", 2, 'crow', 'enemy', 'Deal 2 damage to an enemy. If you have less light, deal 4 instead.'),
  rite('hush', 'call-them-home', 'Call Them Home', 4, 'bell', 'site', 'Return the last unit from your discard to a site.'),
  rite('hush', 'the-long-quiet', 'The Long Quiet', 6, 'moth', 'enemy', 'Destroy an enemy.'),

  // wayfarer: honest bodies and small tools
  unit('wayfarer', 'lamp-oil-seller', 'Lamp-Oil Seller', 1, 2, 2, 'lantern'),
  unit('wayfarer', 'causeway-dog', 'Causeway Dog', 2, 3, 3, 'hound'),
  unit('wayfarer', 'map-mender', 'Map Mender', 2, 1, 3, 'scroll', 'Arrive: draw a card.'),
  unit('wayfarer', 'tollgate-twins', 'Tollgate Twins', 3, 2, 6, 'shield', '', { k: ['guard'] }),
  unit('wayfarer', 'long-stick-drover', 'Long-Stick Drover', 3, 3, 4, 'spear', '', { k: ['pierce'] }),
  unit('wayfarer', 'night-surveyor', 'Night Surveyor', 4, 3, 5, 'eye', 'Arrive: give an ally ward.', { t: 'ally' }),
  unit('wayfarer', 'cairn-mason', 'Cairn Mason', 5, 4, 6, 'stone', 'Hold: gain 1 more light.'),
  unit('wayfarer', 'peat-ox', 'Peat Ox', 6, 7, 8, 'boot'),
  unit('wayfarer', 'walking-milestone', 'Walking Milestone', 7, 7, 8, 'stone', '', { k: ['ward'] }),
  rite('wayfarer', 'good-thick-coat', 'Good Thick Coat', 2, 'shield', 'ally', 'An ally gets +1 power and ward.'),
];
/** No prototype, so hostile ids such as "__proto__" simply miss. */
export const CARD: Record<string, CardDef> = Object.assign(Object.create(null), Object.fromEntries(CARDS.map((c) => [c.id, c])));
