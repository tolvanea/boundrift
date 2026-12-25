import type { CardDef, Fee, Keywords, Motif, Order, Speed, TargetSpec } from './types.ts';

type Extra = Partial<Pick<CardDef, 'token' | 'may' | 'also' | 'upTo' | 'modes' | 'keepsakeOf' | 'code' | 'domains' | 'universalPower' | 'repeatTargets' | 'variableTargets'>> & { k?: Keywords; t?: TargetSpec; of?: string; stir?: number; echo?: number; ebb?: number };
/** Prices are written Energy + Power / 10: 4.1 = 4 Energy and 1 Power. */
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
  // Chosen Champions: companionOf retains their stable internal legend association.
  unit('kiln', 'brindle-the-kiln-cat', "Kai'Sa, Survivor", 4, 4, 'flame', 'When I conquer, draw 1.', { code: 'OGN-039/298', k: { eager: 1 }, of: 'marl-osterby' }),
  unit('moss', 'old-burdock', 'Lee Sin, Ascetic', 5.1, 5, 'bear', '[T]: Buff me.\nI can have any number of buffs.', { code: 'OGN-078/298', k: { brace: 1 }, of: 'wenna-loambridge' }),
  unit('tide', 'pilchard-and-oar', 'Ahri, Inquisitive', 3.1, 3, 'boat', 'When I attack or defend, give an enemy unit here -2 [M] this turn, to a minimum of 1 [M].', { code: 'OGN-119/298', t: 'enemy', of: 'tamsin-eelwright' }),
  unit('kiln', 'the-sexton-crow', 'Jinx, Demolitionist', 3.1, 4, 'crow', 'When you play me, discard 2.', { code: 'OGN-030/298', k: { eager: 1, charge: 2 }, of: 'ivo-duskwell' }),
  unit('body', 'moss-grandmother', 'Lee Sin, Centered', 6, 6, 'mushroom', 'Other buffed friendly units at my battlefield have +2 [M].', { code: 'OGN-151/298', k: { eager: 1 }, of: 'wenna-loambridge' }),
  unit('moss', 'the-tide-clerk', 'Ahri, Alluring', 5.1, 4, 'scroll', 'When I hold, you score 1 point.', { code: 'OGN-066/298', of: 'tamsin-eelwright' }),
  unit('hush', 'the-hollow-piper', 'Jinx, Rebel', 5.1, 5, 'mask', 'When you discard one or more cards, ready me and give me +1 [M] this turn.', { code: 'OGN-202/298', of: 'ivo-duskwell' }),

  // Signature spells: keepsakeOf retains their stable internal champion association.
  rite('kiln', 'the-long-spoon', "Icathian Rain, Kai'Sa", 7.3, 'plain', 'spear', 'unit', 'Do this 6 times: Deal 2 to a unit.', undefined, { code: 'OGN-248/298', domains: ['kiln', 'tide'], also: ['unit', 'unit', 'unit', 'unit', 'unit'], repeatTargets: true, upTo: false, keepsakeOf: 'marl-osterby' }),
  rite('moss', 'graft-upon-graft', "Dragon's Rage, Lee Sin", 4.1, 'plain', 'root', 'enemy', 'Move an enemy unit. Then choose another enemy unit at its destination. They deal damage equal to their Mights to each other.', undefined, { code: 'OGN-258/298', domains: ['moss', 'body'], also: ['location', 'enemy'], keepsakeOf: 'wenna-loambridge' }),
  rite('moss', 'last-ferry', 'Fox-Fire, Ahri', 3, 'quick', 'boat', 'unit', 'Kill any number of units at a battlefield with total Might 4 or less.', { bury: 1 }, { code: 'OGN-256/298', domains: ['moss', 'tide'], upTo: true, variableTargets: 'units', keepsakeOf: 'tamsin-eelwright' }),
  rite('kiln', 'ninth-toll', 'Super Mega Death Rocket!, Jinx', 4.1, 'plain', 'bell', 'unit', 'Deal 5 to a unit.\nWhen you conquer, you may discard 1 to return this from your trash to your hand.', undefined, { code: 'OGN-252/298', domains: ['kiln', 'hush'], keepsakeOf: 'ivo-duskwell' }),

  // Fury
  unit('kiln', 'kindling-wren', 'Mischievous Marai', 2, 2, 'spark', 'When you play me to a battlefield, deal 2 to an enemy unit here.', { code: 'UNL-003/219', k: { bury: 1 }, t: 'enemy' }),
  unit('kiln', 'bellows-hand', 'War Scout', 3, 2, 'smoke', 'When you play me, give a unit +2 [M] this turn.', { code: 'RAD-008/167', k: { eager: 1 }, t: 'unit' }),
  unit('kiln', 'clinker-imp', 'Shadow Fiend', 2, 2, 'spark', '[Empowered][>] I have [Assault 3].', { code: 'VEN-014/166', stir: 2.1 }),
  unit('kiln', 'crackle-hound', 'Inferna', 2, 1, 'hound', '', { code: 'UNL-002/219', k: { pounce: 1, charge: 2 } }),
  unit('kiln', 'twice-fired-urn', 'Pouty Poro', 2, 2, 'kilnpot', '', { code: 'OGN-013/298', k: { wary: 1 } }),
  unit('kiln', 'anvil-sister', 'Lord Broadmane', 5.1, 5, 'anvil', 'When you play me, give your other units here [Assault] this turn.', { code: 'UNL-012/219', k: { pounce: 1 } }),
  unit('kiln', 'slag-boar', 'Blazing Scorcher', 5, 5, 'flame', '', { code: 'OGN-001/298', k: { eager: 1 } }),
  unit('kiln', 'chimney-giant', 'Renekton, Rage Fueled', 6, 6, 'hammer', 'When I attack, if you control 4 or fewer runes, deal 2 to all enemy units here.', { code: 'VEN-019/166', k: { eager: 1 } }),
  rite('kiln', 'stray-ember', 'Hextech Ray', 1.1, 'quick', 'spark', 'unit', 'Deal 3 to a unit at a battlefield.', undefined, { code: 'OGN-009/298' }),
  rite('kiln', 'last-coal', 'Blood Rush', 1, 'quick', 'flame', 'unit', 'Give a unit [Assault 2].', undefined, { code: 'SFD-003/221', echo: 1 }),
  rite('kiln', 'hammer-chorus', 'Against the Odds', 2, 'instant', 'hammer', 'ally', 'Give a friendly unit at a battlefield +2 [M] this turn for each enemy unit there.', undefined, { code: 'SFD-001/221' }),
  rite('kiln', 'smoke-them-out', 'Thermo Beam', 5.2, 'quick', 'smoke', 'none', 'Kill all gear.', undefined, { code: 'OGN-022/298' }),
  rite('kiln', 'sparrow-bomb', 'Vault Breaker', 1.1, 'quick', 'spark', 'unit', 'Give a unit [Assault 2] and [Ganking] this turn.', undefined, { code: 'UNL-010/219' }),
  rite('kiln', 'break-the-handle', 'Lost to the Sands', 3.1, 'quick', 'hammer', 'none', 'Choose one —\n- Deal 4 to a unit at a battlefield.\n- Kill a gear.', undefined, { code: 'RAD-013/167', modes: [{ text: 'Deal 4 to a unit at a battlefield', target: 'unit' }, { text: 'Kill a gear', target: 'tool' }] }),
  rite('kiln', 'bank-the-fire', 'Perfect Execution', 3.1, 'plain', 'kilnpot', 'unit', 'Ready a unit and give it [Assault 3] this turn.', undefined, { code: 'VEN-012/166', ebb: 3.1 }),
  rite('kiln', 'open-the-kiln', 'Void Seeker', 3.1, 'quick', 'flame', 'unit', 'Deal 4 to a unit at a battlefield. Draw 1.', undefined, { code: 'OGN-024/298' }),
  tool('kiln', 'red-tongs', 'Pendulum Blade', 3, 0.1, 1, 'hammer', '', undefined, { code: 'VEN-011/166' }),

  // Calm
  unit('moss', 'hedge-sapling', 'Herald of Spring', 4.1, 4, 'root', 'When you play me, gain 2 XP.', { code: 'UNL-034/219', k: { forage: 1 } }),
  unit('moss', 'lichen-toad', 'Stalwart Poro', 2, 2, 'leaf', '', { code: 'OGN-052/298', k: { brace: 1 } }),
  unit('moss', 'berry-scout', 'Solari Shieldbearer', 3, 2, 'acorn', 'When you play me, stun a unit.', { code: 'OGN-051/298', t: 'unit' }),
  unit('moss', 'nut-hoarder', 'Field Musicians', 4, 3, 'acorn', 'When you play me, give a unit +3 [M] this turn.', { code: 'VEN-026/166', t: 'unit' }),
  unit('moss', 'spore-gatherer', 'Frisky Hunter', 4, 3, 'mushroom', 'When you play me, play a 1 [M] Bird unit token with [Deflect] here.', { code: 'UNL-033/219' }),
  unit('moss', 'thorn-hedge', 'Mutated Mouser', 2, 1, 'root', '', { code: 'UNL-036/219', k: { guard: 1, brace: 2 } }),
  unit('moss', 'bracken-ram', 'Enthusiastic Promoter', 3, 2, 'stag', 'When I hold, [Buff] all units here.', { code: 'UNL-043/219', k: { lag: 1 } }),
  unit('moss', 'ring-oak', 'Mosstomper', 3.1, 3, 'root', '[Level 3][>] I have +1 [M] and [Deflect].', { code: 'UNL-047/219', k: { forage: 2 } }),
  unit('moss', 'late-bloomer', 'Playful Phantom', 5, 5, 'mushroom', '', { code: 'OGN-049/298' }),
  unit('moss', 'hollow-oak-bear', 'Tasty Faefolk', 7, 6, 'bear', '[Deathknell] — Channel 2 runes exhausted and draw 1.', { code: 'OGN-075/298', k: { eager: 1 } }),
  unit('moss', 'the-old-growth', 'Sunlit Guardian', 3, 3, 'leaf', '', { code: 'OGN-054/298', k: { guard: 1, brace: 1 } }),
  unit('moss', 'stag-of-seven-winters', 'Whiteflame Protector', 8.2, 8, 'stag', 'When you play me, give a unit +8 [M] this turn.', { code: 'OGN-082/298', t: 'unit' }),
  rite('moss', 'bark-poultice', 'Feral Strength', 2, 'instant', 'leaf', 'unit', 'Give a unit +2 [M] this turn.', undefined, { code: 'SFD-034/221', echo: 2 }),
  rite('moss', 'taproot', 'Discipline', 2, 'instant', 'acorn', 'unit', 'Give a unit +2 [M] this turn. Draw 1.', undefined, { code: 'OGN-058/298' }),
  rite('moss', 'second-spring', 'Combat Experience', 1, 'instant', 'leaf', 'unit', 'Give a unit +1 [M] this turn.\n[Level 6][>] Give it +3 [M] this turn instead.', undefined, { code: 'UNL-031/219' }),
  rite('moss', 'a-wet-spring', 'Block', 2, 'quick', 'leaf', 'unit', 'Give a unit [Shield 3] and [Tank] this turn.', { bury: 1 }, { code: 'OGN-057/298' }),
  tool('moss', 'hazel-crook', 'Brutalizer', 2, 0.1, 1, 'root', '', undefined, { code: 'SFD-042/221' }),
  unit('wayfarer', 'capling', 'Bird', 0, 1, 'mushroom', '', { code: 'UNL-T02', k: { wary: 1 }, token: true }),

  // Mind
  unit('tide', 'reed-otter', 'Gustwalker', 3.1, 3, 'fish', '[Level 3][>] I have +1 [M] and [Ganking].', { code: 'UNL-075/219', k: { forage: 2 } }),
  unit('tide', 'reed-raft', 'Cloud Drake', 6, 5, 'boat', 'When you play me, draw 1.', { code: 'VEN-048/166' }),
  unit('tide', 'tide-reader', 'Jeweled Colossus', 5, 5, 'shell', '', { code: 'OGN-086/298', k: { omen: 1, brace: 1 } }),
  unit('tide', 'one-legged-heron', 'Watchful Sentry', 2, 1, 'heron', '[Deathknell] — Draw 1.', { code: 'OGN-096/298' }),
  unit('tide', 'shell-pedlar', 'Lecturing Yordle', 3, 2, 'shell', 'When you play me, draw 1.', { code: 'OGN-087/298', k: { guard: 1 } }),
  unit('tide', 'squall-gull', 'Riptide Mage', 4.1, 3, 'rain', 'When you play me, give an enemy unit -3 [M] this turn.', { code: 'RAD-058/167', k: { eager: 1 }, t: 'enemy' }),
  unit('tide', 'marsh-pike', 'Chakram Dancer', 3, 3, 'fish', 'When you play me, give your other units here [Shield] this turn.', { code: 'UNL-071/219', k: { pounce: 1 } }),
  unit('tide', 'lock-keeper', 'Riptide Rex', 6.2, 6, 'boat', 'When you play me, deal 6 to an enemy unit at a battlefield.', { code: 'OGN-092/298', t: 'enemy' }),
  unit('tide', 'undertow-eel', 'Ruined Rex', 6.1, 6, 'fish', '[Deathknell][>] Deal 4 to an enemy unit.', { code: 'UNL-067/219', t: 'enemy' }),
  unit('tide', 'sleepwalking-whale', 'Mega-Mech', 7, 8, 'wave', '', { code: 'OGN-088/298' }),
  rite('tide', 'slip-the-mooring', 'Retreat', 1, 'instant', 'boat', 'ally', "Return a friendly unit to its owner's hand. Its owner channels 1 rune exhausted.", undefined, { code: 'OGN-104/298' }),
  rite('tide', 'fair-crossing', 'Consult the Past', 4, 'instant', 'heron', 'none', 'Draw 2.', { bury: 1 }, { code: 'OGN-083/298' }),
  rite('tide', 'turn-the-tide', 'Downstage Dramatics', 2, 'instant', 'wave', 'none', 'Draw 1.', undefined, { code: 'UNL-061/219', echo: 2 }),
  rite('tide', 'two-currents', 'Mesmerize', 1.1, 'instant', 'wave', 'none', "Choose one —\n- Return a friendly unit to its owner's hand.\n- Give an enemy unit -2 [M] this turn.", undefined, { code: 'VEN-052/166', modes: [{ text: "Return a friendly unit to its owner's hand", target: 'ally' }, { text: 'Give an enemy unit -2 [M] this turn', target: 'enemy' }] }),
  rite('tide', 'rain-all-week', 'Frigid Touch', 2, 'instant', 'rain', 'unit', 'Give a unit -2 [M] this turn.', undefined, { code: 'SFD-066/221', echo: 2 }),
  rite('tide', 'back-to-the-sea', 'Crescent Strike', 3.1, 'quick', 'wave', 'enemy', 'Choose a battlefield and an enemy unit there. Deal 4 to that unit and 1 to each other enemy unit there.', undefined, { code: 'UNL-072/219' }),

  // Chaos
  unit('hush', 'tallow-moth', "Kog'Maw, Caustic", 3.1, 1, 'moth', '[Deathknell] — Deal 4 to all units at my battlefield.', { code: 'OGN-190/298' }),
  unit('hush', 'wick-trimmer', 'Vicious Snapjaws', 5, 5, 'candle', 'When another friendly unit dies, gain 1 XP.', { code: 'UNL-129/219' }),
  unit('hush', 'marrow-leech', 'Shipyard Skulker', 3, 3, 'veil', '', { code: 'OGN-175/298' }),
  unit('hush', 'masked-mourner', 'Teemo, Scout', 2, 1, 'mask', 'When you play me, give me +3 [M] this turn.', { code: 'OGN-197/298', k: { bury: 1 } }),
  unit('hush', 'pall-bearer', 'Maddened Marauder', 5, 4, 'veil', 'When you play me, move a unit from a battlefield to its base.', { code: 'OGN-191/298', k: { guard: 1 }, t: 'unit' }),
  unit('hush', 'night-porter', 'Kinkou Lifeblade', 4, 4, 'lantern', '[Empowered][>] I have +1 [M] and [Ganking].', { code: 'VEN-093/166', stir: 2 }),
  unit('hush', 'fen-bellringer', 'Master Bingwen', 6, 6, 'bell', '', { code: 'SFD-127/221', k: { deft: 1 } }),
  unit('hush', 'bier-crow', 'Cemetery Attendant', 3.1, 3, 'crow', 'When you play me, return a unit from your trash to your hand.', { code: 'OGN-165/298', t: 'fallen' }),
  unit('hush', 'fog-shepherd', 'Evelynn, In Control', 4.1, 4, 'veil', '[Disarm] (When I attack, give an enemy unit here -1 [M] this turn.)\nWhen I hold, if you control a facedown card here, score 1 point.', { code: 'RAD-109/167', t: 'enemy' }),
  unit('hush', 'the-uncounted', 'Mystic Poro', 2, 2, 'mask', '', { code: 'OGN-171/298', k: { omen: 1 } }),
  rite('hush', 'pinch-the-wick', 'Isolate', 2, 'plain', 'candle', 'enemy', "Move an enemy unit from a battlefield to its base. Then, if there's an enemy unit alone at that battlefield, draw 1.", undefined, { code: 'UNL-124/219' }),
  rite('hush', 'crows-due', 'Gust', 1, 'instant', 'crow', 'unit', "Return a unit at a battlefield with 3 [M] or less to its owner's hand.", undefined, { code: 'OGN-169/298' }),
  rite('hush', 'hold-your-breath', 'Fight or Flight', 2, 'quick', 'veil', 'unit', 'Move a unit from a battlefield to its base.', { bury: 1 }, { code: 'OGN-168/298' }),
  rite('hush', 'moth-eaten-psalm', 'Morbid Return', 2, 'quick', 'moth', 'fallen', 'Return a unit from your trash to your hand.', undefined, { code: 'OGN-170/298' }),
  rite('hush', 'call-them-home', 'Rebuke', 2.2, 'quick', 'bell', 'unit', "Return a unit at a battlefield to its owner's hand.", undefined, { code: 'OGN-172/298' }),
  rite('hush', 'the-long-quiet', 'Existential Dread', 1.1, 'quick', 'moth', 'enemy', "[Stun] an attacking enemy unit. If it's already stunned, return it to its owner's hand instead.", undefined, { code: 'UNL-134/219', echo: 2 }),
  rite('hush', 'strike-from-the-roll', 'Wind and Ghosts', 3.1, 'quick', 'scroll', 'unit', "Choose a unit at a battlefield. If it has 3 [M] or less, banish it. Otherwise, return it to its owner's hand.", undefined, { code: 'VEN-106/166' }),

  // Body and Order
  unit('body', 'lamp-oil-seller', 'Pit Rookie', 2, 2, 'lantern', 'When you play me, buff another friendly unit.', { code: 'OGN-136/298', t: 'ally' }),
  unit('order', 'causeway-dog', 'Daring Poro', 2, 2, 'hound', '', { code: 'OGN-210/298', k: { charge: 1 } }),
  unit('order', 'map-mender', 'Soaring Scout', 2, 1, 'scroll', '[Deathknell] — Channel 1 rune exhausted.', { code: 'OGN-216/298' }),
  unit('body', 'tollgate-twins', 'Stormclaw Ursine', 7, 6, 'shield', 'When you play me, channel 1 rune exhausted.', { code: 'OGN-137/298', k: { guard: 1 } }),
  unit('body', 'road-tinker', 'Combat Chef', 5, 5, 'anvil', '', { code: 'SFD-092/221', k: { deft: 1 } }),
  unit('body', 'tramping-scholar', 'Voracious Gromp', 5, 5, 'scroll', '', { code: 'UNL-100/219', k: { forage: 3 } }),
  unit('body', 'long-stick-drover', 'Dune Drake', 5, 5, 'spear', 'When I attack, give me +2 [M] this turn if there is a ready enemy unit here.', { code: 'OGN-131/298' }),
  unit('order', 'cairn-mason', 'Petty Officer', 5, 5, 'stone', '', { code: 'OGN-215/298', k: { charge: 1 } }),
  unit('body', 'peat-ox', 'Mountain Drake', 9, 10, 'boot', '', { code: 'OGN-142/298' }),
  unit('order', 'walking-milestone', 'Vanguard Sergeant', 4, 4, 'stone', '', { code: 'OGN-219/298' }),
  tool('body', 'good-thick-coat', "Warmog's Armor", 1, 0.1, 1, 'shield', '', undefined, { code: 'SFD-108/221' }),
  tool('order', 'pocket-knife', 'Eye of the Herald', 1, 0.1, 0, 'spear', '', undefined, { code: 'SFD-153/221' }),
  tool('body', 'storm-lantern', "Doran's Blade", 2, 0.1, 2, 'lantern', '', undefined, { code: 'SFD-095/221' }),

  // Herald of the Arcane package and Recruit token
  unit('order', 'viktor-leader', 'Viktor, Leader', 4.1, 4, 'anvil', 'When another non-Recruit unit you control dies, play a 1 [M] Recruit unit token into your Base.', { code: 'OGN-246/298', of: 'herald-arcane' }),
  rite('tide', 'siphon-power', 'Siphon Power, Viktor', 2.1, 'instant', 'scroll', 'site', 'Choose a battlefield. Give friendly units there +1 [M] this turn and enemy units there −1 [M] this turn, to a minimum of 1 [M].', undefined, { code: 'OGN-266/298', domains: ['tide', 'order'], keepsakeOf: 'herald-arcane' }),
  unit('wayfarer', 'recruit-token', 'Recruit', 0, 1, 'shield', '', { code: 'OGN-271/298', token: true }),
];
/** No prototype, so hostile ids such as "__proto__" simply miss. */
export const CARD: Record<string, CardDef> = Object.assign(Object.create(null), Object.fromEntries(CARDS.map((c) => [c.id, c])));
