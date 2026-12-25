import type { CardDef, Fee, Keywords, Motif, Order, Speed, TargetSpec } from './types.ts';

type Extra = Partial<Pick<CardDef, 'token' | 'may' | 'also' | 'upTo' | 'modes' | 'keepsakeOf'>> & { k?: Keywords; t?: TargetSpec; of?: string; stir?: number; echo?: number; ebb?: number };
/** Prices are written embers + marks / 10: 4.1 = 4 embers and 1 mark. */
const price = (cost: number): Fee => ({ cost: Math.floor(cost), marks: Math.round((cost % 1) * 10) });
const extras = ({ k, t: _t, of, stir, echo, ebb, ...rest }: Extra): Partial<CardDef> => ({
  ...(k ? { keywords: k } : {}), ...(of ? { companionOf: of } : {}), ...(stir === undefined ? {} : { stir: price(stir) }), ...(echo === undefined ? {} : { echo: price(echo) }), ...(ebb === undefined ? {} : { ebb: price(ebb) }), ...rest,
});
const unit = (order: Order, id: string, name: string, cost: number, power: number, motif: Motif, text = '', x: Extra = {}): CardDef =>
  ({ id, name, order, type: 'unit', ...price(cost), power, speed: 'plain', text, motif, target: x.t ?? 'none', ...extras(x) });
const rite = (order: Order, id: string, name: string, cost: number, speed: Speed, motif: Motif, target: TargetSpec, text: string, k?: Keywords, x: Extra = {}): CardDef =>
  ({ id, name, order, type: 'rite', ...price(cost), speed, text, motif, target, ...extras({ ...x, k }) });
const tool = (order: Order, id: string, name: string, cost: number, fit: number | null, power: number, motif: Motif, text = '', k?: Keywords, x: Extra = {}): CardDef =>
  ({ id, name, order, type: 'tool', ...price(cost), speed: k?.snatch ? 'instant' : 'plain', power, text, motif, target: 'none', ...(fit === null ? {} : { fit: price(fit) }), ...extras({ ...x, k }) });

/** What each text does is implemented under the same id in effects.ts. */
export const CARDS: CardDef[] = [
  // companions: two for each warden, one is chosen
  unit('kiln', 'brindle-the-kiln-cat', 'Brindle, the Kiln Cat', 3.1, 3, 'flame', 'When this survives damage outside a clash, it gets +2 power this turn.', { k: { charge: 1 }, of: 'marl-osterby' }),
  unit('moss', 'old-burdock', 'Old Burdock', 4.1, 4, 'bear', 'Arrive: notch an ally.', { k: { guard: 1 }, t: 'ally', of: 'wenna-loambridge' }),
  unit('tide', 'pilchard-and-oar', 'Pilchard and Oar', 3.1, 3, 'boat', 'Take: draw a card.', { k: { roam: 1 }, of: 'tamsin-eelwright' }),
  unit('hush', 'the-sexton-crow', 'The Sexton Crow', 3.1, 4, 'crow', 'Last Light: return another unit that costs 3 or less from your discard to your hand.', { t: 'fallen', of: 'ivo-duskwell' }),
  unit('kiln', 'cinder-aunt', 'Cinder Aunt', 4.1, 3, 'hammer', 'Attack: deal 2 damage to an enemy here.', { k: { deft: 1 }, t: 'enemy', of: 'marl-osterby' }),
  unit('moss', 'moss-grandmother', 'Moss Grandmother', 5.1, 5, 'mushroom', 'With 4 lore, this has guard and +2 power.', { k: { forage: 2 }, of: 'wenna-loambridge' }),
  unit('tide', 'the-tide-clerk', 'The Tide Clerk', 3.1, 3, 'scroll', 'Hold: draw a card.', { k: { omen: 1 }, of: 'tamsin-eelwright' }),
  unit('hush', 'the-hollow-piper', 'The Hollow Piper', 4.1, 3, 'mask', 'Arrive: an enemy gets −2 power this turn.', { k: { pounce: 1 }, t: 'enemy', of: 'ivo-duskwell' }),

  // keepsakes: only for their own warden
  tool('kiln', 'the-long-spoon', 'The Long Spoon', 2, 0.1, 2, 'spear', '', { snatch: 1 }, { keepsakeOf: 'marl-osterby' }),
  rite('moss', 'graft-upon-graft', 'Graft upon Graft', 1.1, 'quick', 'root', 'ally', 'Notch an ally. It gets +1 power this turn.', undefined, { echo: 2, keepsakeOf: 'wenna-loambridge' }),
  rite('tide', 'last-ferry', 'The Last Ferry', 2.1, 'instant', 'boat', 'ally', 'Send up to two allies to your camp and ready them.', undefined, { also: ['ally'], upTo: true, keepsakeOf: 'tamsin-eelwright' }),
  rite('hush', 'ninth-toll', 'The Ninth Toll', 3.1, 'quick', 'bell', 'enemy', 'Destroy an enemy with 3 or less power.', undefined, { ebb: 5.2, keepsakeOf: 'ivo-duskwell' }),

  // kiln: direct damage, temporary power, sacrifice for tempo
  unit('kiln', 'kindling-wren', 'Kindling Wren', 1, 1, 'spark', 'Last Light: deal 1 damage to an enemy.', { t: 'enemy' }),
  unit('kiln', 'bellows-hand', 'Bellows Hand', 2, 2, 'smoke', 'Arrive: an ally gets +2 power this turn.', { t: 'ally' }),
  unit('kiln', 'clinker-imp', 'Clinker Imp', 2, 2, 'spark', 'Once stirred, this has +2 power.', { stir: 2 }),
  unit('kiln', 'crackle-hound', 'Crackle Hound', 3, 3, 'hound', '', { k: { charge: 2 } }),
  unit('kiln', 'twice-fired-urn', 'Twice-Fired Urn', 3, 2, 'kilnpot', '', { k: { guard: 1, brace: 2 } }),
  unit('kiln', 'anvil-sister', 'Anvil Sister', 4, 4, 'anvil', 'Attack: your other units here get +1 power this turn.'),
  unit('kiln', 'slag-boar', 'Slag Boar', 5, 5, 'flame', 'Last Light: deal 3 damage to an enemy.', { k: { eager: 1 }, t: 'enemy' }),
  unit('kiln', 'chimney-giant', 'Chimney Giant', 8.1, 8, 'hammer', 'Arrive: deal 2 damage to every enemy at a cairn.', { t: 'site' }),
  rite('kiln', 'stray-ember', 'Stray Ember', 1, 'instant', 'spark', 'unit', 'Deal 2 damage to a unit.'),
  rite('kiln', 'last-coal', 'Last Coal', 1, 'quick', 'flame', 'ally', 'An ally gets +2 power this turn. If you have less light, +4 instead.'),
  rite('kiln', 'hammer-chorus', 'Hammer Chorus', 2.1, 'quick', 'hammer', 'site', 'Your units at a cairn get +2 power this turn.'),
  rite('kiln', 'smoke-them-out', 'Smoke Them Out', 3.1, 'quick', 'smoke', 'site', 'Deal 2 damage to every unit at a cairn.'),
  rite('kiln', 'sparrow-bomb', 'Sparrow Bomb', 2.1, 'quick', 'spark', 'enemy', 'Divide 3 damage among up to three enemies.', undefined, { also: ['enemy', 'enemy'], upTo: true }),
  rite('kiln', 'break-the-handle', 'Break the Handle', 2, 'quick', 'hammer', 'none', 'Choose one: destroy a tool, or deal 2 damage to a unit.', undefined, { modes: [{ text: 'Destroy a tool', target: 'tool' }, { text: 'Deal 2 damage to a unit', target: 'unit' }] }),
  rite('kiln', 'bank-the-fire', 'Bank the Fire', 1, 'instant', 'kilnpot', 'ally', 'An ally gets +2 power this turn.', undefined, { ebb: 2 }),
  rite('kiln', 'open-the-kiln', 'Open the Kiln', 4.1, 'quick', 'flame', 'enemy', 'Deal 5 damage to an enemy.'),
  tool('kiln', 'red-tongs', 'Red Tongs', 2, 0.1, 1, 'hammer', '', { charge: 1 }),

  // moss: growth, notches, tall bodies, extra wicks
  unit('moss', 'hedge-sapling', 'Hedge Sapling', 1, 1, 'root', 'Dawn: notch this.'),
  unit('moss', 'lichen-toad', 'Lichen Toad', 2, 2, 'leaf', '', { k: { brace: 2 } }),
  unit('moss', 'berry-scout', 'Berry Scout', 2, 2, 'acorn', '', { k: { forage: 1 } }),
  unit('moss', 'nut-hoarder', 'Nut Hoarder', 3, 2, 'acorn', 'Arrive: kindle 1 spent wick.'),
  unit('moss', 'spore-gatherer', 'Spore Gatherer', 3, 3, 'mushroom', 'Arrive: summon a 1-power Capling at your camp.'),
  unit('moss', 'thorn-hedge', 'Thorn Hedge', 3, 3, 'root', 'Defend: deal 1 damage to every attacker here.', { k: { guard: 1 } }),
  unit('moss', 'bracken-ram', 'Bracken Ram', 4.1, 4, 'stag', 'Arrive: notch your other units here.'),
  unit('moss', 'ring-oak', 'Ring Oak', 4, 4, 'root', 'With 3 lore, this has +2 power.', { k: { forage: 1 } }),
  unit('moss', 'late-bloomer', 'Late Bloomer', 5, 5, 'mushroom', 'Arrive: if you have less light, this gets +2 power.'),
  unit('moss', 'hollow-oak-bear', 'Hollow-Oak Bear', 6, 8, 'bear', '', { k: { guard: 1 } }),
  unit('moss', 'the-old-growth', 'The Old Growth', 6.1, 6, 'leaf', 'With 6 lore, this has guard and +3 power.', { k: { forage: 2, singular: 1 } }),
  unit('moss', 'stag-of-seven-winters', 'Stag of Seven Winters', 8.1, 8, 'stag', 'Arrive: notch all your other units.'),
  rite('moss', 'bark-poultice', 'Bark Poultice', 1, 'instant', 'leaf', 'ally', 'Heal an ally. It gets +2 power this turn.'),
  rite('moss', 'taproot', 'Taproot', 2, 'plain', 'acorn', 'none', 'Kindle 1 spent wick. Draw a card.'),
  rite('moss', 'second-spring', 'Second Spring', 2, 'plain', 'leaf', 'none', 'Kindle 1 spent wick.', undefined, { echo: 2 }),
  rite('moss', 'a-wet-spring', 'A Wet Spring', 3.1, 'plain', 'leaf', 'site', 'Notch each of your units at a cairn.'),
  tool('moss', 'hazel-crook', 'Hazel Crook', 2, 0.1, 2, 'root'),
  unit('moss', 'capling', 'Capling', 1, 1, 'mushroom', '', { token: true }),

  // tide: movement, bounce, cards, burying
  unit('tide', 'reed-otter', 'Reed Otter', 1, 1, 'fish', '', { k: { roam: 1 } }),
  unit('tide', 'reed-raft', 'Reed Raft', 2, 2, 'boat', 'Take: ready another of your units at your camp.'),
  unit('tide', 'tide-reader', 'Tide Reader', 2, 2, 'shell', '', { k: { omen: 1 } }),
  unit('tide', 'one-legged-heron', 'One-Legged Heron', 3, 2, 'heron', 'Hold: draw a card.', { k: { lag: 1 } }),
  unit('tide', 'shell-pedlar', 'Shell Pedlar', 3, 2, 'shell', 'Arrive: draw a card.'),
  unit('tide', 'squall-gull', 'Squall Gull', 3, 3, 'rain', '', { k: { roam: 1, eager: 1 } }),
  unit('tide', 'marsh-pike', 'Marsh Pike', 3, 3, 'fish', '', { k: { pounce: 1 } }),
  unit('tide', 'lock-keeper', 'Lock Keeper', 4, 4, 'boat', 'Defend: an attacker here gets −2 power this turn.', { k: { bury: 1 }, t: 'enemy' }),
  unit('tide', 'undertow-eel', 'Undertow Eel', 5.1, 4, 'fish', 'Arrive: return an enemy with 3 or less power to its owner’s hand.', { k: { bury: 1 }, t: 'enemy' }),
  unit('tide', 'sleepwalking-whale', 'Sleepwalking Whale', 8.1, 9, 'wave', 'Arrive: send every enemy at a cairn to its camp.', { t: 'site' }),
  rite('tide', 'slip-the-mooring', 'Slip the Mooring', 1, 'instant', 'boat', 'ally', 'Return an ally to your hand. Draw a card.'),
  rite('tide', 'fair-crossing', 'Fair Crossing', 2, 'plain', 'heron', 'ally', 'Ready an ally. It gains roam this turn.'),
  rite('tide', 'turn-the-tide', 'Turn the Tide', 2.1, 'instant', 'wave', 'rite', 'Stop a waiting rite that costs 4 or less.'),
  rite('tide', 'two-currents', 'Two Currents', 2, 'quick', 'wave', 'none', 'Choose one: draw a card, or send a unit to its camp.', undefined, { modes: [{ text: 'Draw a card', target: 'none' }, { text: 'Send a unit to its camp', target: 'unit' }] }),
  rite('tide', 'rain-all-week', 'Rain All Week', 2, 'quick', 'rain', 'site', 'Enemies at a cairn get −1 power this turn.', { bury: 1 }),
  rite('tide', 'back-to-the-sea', 'Back to the Sea', 3.1, 'quick', 'wave', 'enemy', 'Return an enemy to its owner’s hand.', { bury: 1 }),

  // hush: Last Light, weakening, returning
  unit('hush', 'tallow-moth', 'Tallow Moth', 1, 1, 'moth', 'Last Light: draw a card.'),
  unit('hush', 'wick-trimmer', 'Wick Trimmer', 2, 2, 'candle', 'When another ally dies, notch this.'),
  unit('hush', 'marrow-leech', 'Marrow Leech', 3, 4, 'veil', 'Take: the opponent discards a card.'),
  unit('hush', 'masked-mourner', 'Masked Mourner', 3, 3, 'mask', 'Arrive: an enemy gets −2 power this turn.', { k: { bury: 1 }, t: 'enemy' }),
  unit('hush', 'pall-bearer', 'Pall Bearer', 3, 3, 'veil', 'Arrive: you may destroy another ally. If you do, draw 2 cards.', { t: 'ally', may: true }),
  unit('hush', 'night-porter', 'Night Porter', 4, 4, 'lantern', 'Once stirred, this has wary 1 and +1 power.', { stir: 1 }),
  unit('hush', 'fen-bellringer', 'Fen Bellringer', 4, 5, 'bell', 'Chorus: arrives with a notch.'),
  unit('hush', 'bier-crow', 'Bier Crow', 5, 5, 'crow', 'Arrive: return a unit from your discard to your hand.', { t: 'fallen' }),
  unit('hush', 'fog-shepherd', 'Fog Shepherd', 5.1, 5, 'veil', 'Attack: daze an enemy here.', { t: 'enemy' }),
  unit('hush', 'the-uncounted', 'The Uncounted', 7.1, 5, 'mask', 'Arrive: this gets +1 power for each unit in your discard, up to 5.'),
  rite('hush', 'pinch-the-wick', 'Pinch the Wick', 1, 'instant', 'candle', 'ally', 'Destroy an ally. Draw 2 cards.'),
  rite('hush', 'crows-due', "Crow's Due", 2, 'quick', 'crow', 'enemy', 'An enemy gets −3 power this turn.'),
  rite('hush', 'hold-your-breath', 'Hold Your Breath', 1, 'instant', 'veil', 'unit', 'Daze a unit.', { bury: 1 }),
  rite('hush', 'moth-eaten-psalm', 'Moth-Eaten Psalm', 1, 'quick', 'moth', 'enemy', 'An enemy gets −2 power this turn.', undefined, { ebb: 2 }),
  rite('hush', 'call-them-home', 'Call Them Home', 4.1, 'plain', 'bell', 'fallen', 'Put a unit from your discard into your camp, spent.'),
  rite('hush', 'the-long-quiet', 'The Long Quiet', 5.2, 'plain', 'moth', 'enemy', 'Destroy an enemy.'),
  rite('hush', 'strike-from-the-roll', 'Strike from the Roll', 6.1, 'plain', 'scroll', 'enemy', 'An enemy is lost: it leaves the game without dying.'),

  // wayfarer: honest bodies and tools
  unit('wayfarer', 'lamp-oil-seller', 'Lamp-Oil Seller', 1, 1, 'lantern', '', { k: { brace: 1 } }),
  unit('wayfarer', 'causeway-dog', 'Causeway Dog', 2, 2, 'hound', '', { k: { charge: 1 } }),
  unit('wayfarer', 'map-mender', 'Map Mender', 2, 1, 'scroll', 'Arrive: draw a card.', { k: { lag: 1 } }),
  unit('wayfarer', 'tollgate-twins', 'Tollgate Twins', 3, 3, 'shield', '', { k: { guard: 1 } }),
  unit('wayfarer', 'road-tinker', 'Road Tinker', 3, 3, 'anvil', '', { k: { deft: 1 } }),
  unit('wayfarer', 'tramping-scholar', 'Tramping Scholar', 4, 4, 'scroll', '', { k: { forage: 1 } }),
  unit('wayfarer', 'long-stick-drover', 'Long-Stick Drover', 4, 4, 'spear', '', { k: { eager: 1 } }),
  unit('wayfarer', 'cairn-mason', 'Cairn Mason', 5, 5, 'stone', '', { k: { brace: 1 } }),
  unit('wayfarer', 'peat-ox', 'Peat Ox', 6, 7, 'boot'),
  unit('wayfarer', 'walking-milestone', 'Walking Milestone', 7, 7, 'stone', '', { k: { wary: 1 } }),
  tool('wayfarer', 'good-thick-coat', 'Good Thick Coat', 2, 1, 1, 'shield', '', { brace: 1 }),
  tool('wayfarer', 'pocket-knife', 'Pocket Knife', 1, 1, 1, 'spear', '', { snatch: 1 }),
  tool('wayfarer', 'storm-lantern', 'Storm Lantern', 3, null, 0, 'lantern', 'Spend this: gain 1 ember.'),
];
/** No prototype, so hostile ids such as "__proto__" simply miss. */
export const CARD: Record<string, CardDef> = Object.assign(Object.create(null), Object.fromEntries(CARDS.map((c) => [c.id, c])));
