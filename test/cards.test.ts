import { describe, expect, it } from 'vitest';
import { CARD, CARDS } from '../src/shared/cards.ts';
import { cardDomains, cardFits, legalOrdersFor, STARTER_DECKS, validateDeck } from '../src/shared/decks.ts';
import { FX, SITE_FX, WARDEN_FX } from '../src/shared/effects.ts';
import { SITES } from '../src/shared/sites.ts';
import type { Deck } from '../src/shared/types.ts';
import { WARDENS } from '../src/shared/wardens.ts';
import { at, cairn, give, HUSH, KILN, MOSS, put, Table, table, TIDE } from './helpers.ts';

// name, collector number, Energy, Power, printed Might (or gear Might bonus)
type Printing = [string, string, number, number, number | undefined];
const PRINTINGS: Record<string, Printing> = {
  'brindle-the-kiln-cat': ["Kai'Sa, Survivor", 'OGN-039/298', 4, 0, 4],
  'old-burdock': ['Lee Sin, Ascetic', 'OGN-078/298', 5, 1, 5],
  'pilchard-and-oar': ['Ahri, Inquisitive', 'OGN-119/298', 3, 1, 3],
  'the-sexton-crow': ['Jinx, Demolitionist', 'OGN-030/298', 3, 1, 4],
  'moss-grandmother': ['Lee Sin, Centered', 'OGN-151/298', 6, 0, 6],
  'the-tide-clerk': ['Ahri, Alluring', 'OGN-066/298', 5, 1, 4],
  'the-hollow-piper': ['Jinx, Rebel', 'OGN-202/298', 5, 1, 5],
  'the-long-spoon': ["Icathian Rain, Kai'Sa", 'OGN-248/298', 7, 3, undefined],
  'graft-upon-graft': ["Dragon's Rage, Lee Sin", 'OGN-258/298', 4, 1, undefined],
  'last-ferry': ['Fox-Fire, Ahri', 'OGN-256/298', 3, 0, undefined],
  'ninth-toll': ['Super Mega Death Rocket!, Jinx', 'OGN-252/298', 4, 1, undefined],
  'kindling-wren': ['Mischievous Marai', 'UNL-003/219', 2, 0, 2],
  'bellows-hand': ['War Scout', 'RAD-008/167', 3, 0, 2],
  'clinker-imp': ['Shadow Fiend', 'VEN-014/166', 2, 0, 2],
  'crackle-hound': ['Inferna', 'UNL-002/219', 2, 0, 1],
  'twice-fired-urn': ['Pouty Poro', 'OGN-013/298', 2, 0, 2],
  'anvil-sister': ['Lord Broadmane', 'UNL-012/219', 5, 1, 5],
  'slag-boar': ['Blazing Scorcher', 'OGN-001/298', 5, 0, 5],
  'chimney-giant': ['Renekton, Rage Fueled', 'VEN-019/166', 6, 0, 6],
  'stray-ember': ['Hextech Ray', 'OGN-009/298', 1, 1, undefined],
  'last-coal': ['Blood Rush', 'SFD-003/221', 1, 0, undefined],
  'hammer-chorus': ['Against the Odds', 'SFD-001/221', 2, 0, undefined],
  'smoke-them-out': ['Thermo Beam', 'OGN-022/298', 5, 2, undefined],
  'sparrow-bomb': ['Vault Breaker', 'UNL-010/219', 1, 1, undefined],
  'break-the-handle': ['Lost to the Sands', 'RAD-013/167', 3, 1, undefined],
  'bank-the-fire': ['Perfect Execution', 'VEN-012/166', 3, 1, undefined],
  'open-the-kiln': ['Void Seeker', 'OGN-024/298', 3, 1, undefined],
  'red-tongs': ['Pendulum Blade', 'VEN-011/166', 3, 0, 1],
  'hedge-sapling': ['Herald of Spring', 'UNL-034/219', 4, 1, 4],
  'lichen-toad': ['Stalwart Poro', 'OGN-052/298', 2, 0, 2],
  'berry-scout': ['Solari Shieldbearer', 'OGN-051/298', 3, 0, 2],
  'nut-hoarder': ['Field Musicians', 'VEN-026/166', 4, 0, 3],
  'spore-gatherer': ['Frisky Hunter', 'UNL-033/219', 4, 0, 3],
  'thorn-hedge': ['Mutated Mouser', 'UNL-036/219', 2, 0, 1],
  'bracken-ram': ['Enthusiastic Promoter', 'UNL-043/219', 3, 0, 2],
  'ring-oak': ['Mosstomper', 'UNL-047/219', 3, 1, 3],
  'late-bloomer': ['Playful Phantom', 'OGN-049/298', 5, 0, 5],
  'hollow-oak-bear': ['Tasty Faefolk', 'OGN-075/298', 7, 0, 6],
  'the-old-growth': ['Sunlit Guardian', 'OGN-054/298', 3, 0, 3],
  'stag-of-seven-winters': ['Whiteflame Protector', 'OGN-082/298', 8, 2, 8],
  'bark-poultice': ['Feral Strength', 'SFD-034/221', 2, 0, undefined],
  'taproot': ['Discipline', 'OGN-058/298', 2, 0, undefined],
  'second-spring': ['Combat Experience', 'UNL-031/219', 1, 0, undefined],
  'a-wet-spring': ['Block', 'OGN-057/298', 2, 0, undefined],
  'hazel-crook': ['Brutalizer', 'SFD-042/221', 2, 0, 1],
  'capling': ['Bird', 'UNL-T02', 0, 0, 1],
  'reed-otter': ['Gustwalker', 'UNL-075/219', 3, 1, 3],
  'reed-raft': ['Cloud Drake', 'VEN-048/166', 6, 0, 5],
  'tide-reader': ['Jeweled Colossus', 'OGN-086/298', 5, 0, 5],
  'one-legged-heron': ['Watchful Sentry', 'OGN-096/298', 2, 0, 1],
  'shell-pedlar': ['Lecturing Yordle', 'OGN-087/298', 3, 0, 2],
  'squall-gull': ['Riptide Mage', 'RAD-058/167', 4, 1, 3],
  'marsh-pike': ['Chakram Dancer', 'UNL-071/219', 3, 0, 3],
  'lock-keeper': ['Riptide Rex', 'OGN-092/298', 6, 2, 6],
  'undertow-eel': ['Ruined Rex', 'UNL-067/219', 6, 1, 6],
  'sleepwalking-whale': ['Mega-Mech', 'OGN-088/298', 7, 0, 8],
  'slip-the-mooring': ['Retreat', 'OGN-104/298', 1, 0, undefined],
  'fair-crossing': ['Consult the Past', 'OGN-083/298', 4, 0, undefined],
  'turn-the-tide': ['Downstage Dramatics', 'UNL-061/219', 2, 0, undefined],
  'two-currents': ['Mesmerize', 'VEN-052/166', 1, 1, undefined],
  'rain-all-week': ['Frigid Touch', 'SFD-066/221', 2, 0, undefined],
  'back-to-the-sea': ['Crescent Strike', 'UNL-072/219', 3, 1, undefined],
  'tallow-moth': ["Kog'Maw, Caustic", 'OGN-190/298', 3, 1, 1],
  'wick-trimmer': ['Vicious Snapjaws', 'UNL-129/219', 5, 0, 5],
  'marrow-leech': ['Shipyard Skulker', 'OGN-175/298', 3, 0, 3],
  'masked-mourner': ['Teemo, Scout', 'OGN-197/298', 2, 0, 1],
  'pall-bearer': ['Maddened Marauder', 'OGN-191/298', 5, 0, 4],
  'night-porter': ['Kinkou Lifeblade', 'VEN-093/166', 4, 0, 4],
  'fen-bellringer': ['Master Bingwen', 'SFD-127/221', 6, 0, 6],
  'bier-crow': ['Cemetery Attendant', 'OGN-165/298', 3, 1, 3],
  'fog-shepherd': ['Evelynn, In Control', 'RAD-109/167', 4, 1, 4],
  'the-uncounted': ['Mystic Poro', 'OGN-171/298', 2, 0, 2],
  'pinch-the-wick': ['Isolate', 'UNL-124/219', 2, 0, undefined],
  'crows-due': ['Gust', 'OGN-169/298', 1, 0, undefined],
  'hold-your-breath': ['Fight or Flight', 'OGN-168/298', 2, 0, undefined],
  'moth-eaten-psalm': ['Morbid Return', 'OGN-170/298', 2, 0, undefined],
  'call-them-home': ['Rebuke', 'OGN-172/298', 2, 2, undefined],
  'the-long-quiet': ['Existential Dread', 'UNL-134/219', 1, 1, undefined],
  'strike-from-the-roll': ['Wind and Ghosts', 'VEN-106/166', 3, 1, undefined],
  'lamp-oil-seller': ['Pit Rookie', 'OGN-136/298', 2, 0, 2],
  'causeway-dog': ['Daring Poro', 'OGN-210/298', 2, 0, 2],
  'map-mender': ['Soaring Scout', 'OGN-216/298', 2, 0, 1],
  'tollgate-twins': ['Stormclaw Ursine', 'OGN-137/298', 7, 0, 6],
  'road-tinker': ['Combat Chef', 'SFD-092/221', 5, 0, 5],
  'tramping-scholar': ['Voracious Gromp', 'UNL-100/219', 5, 0, 5],
  'long-stick-drover': ['Dune Drake', 'OGN-131/298', 5, 0, 5],
  'cairn-mason': ['Petty Officer', 'OGN-215/298', 5, 0, 5],
  'peat-ox': ['Mountain Drake', 'OGN-142/298', 9, 0, 10],
  'walking-milestone': ['Vanguard Sergeant', 'OGN-219/298', 4, 0, 4],
  'good-thick-coat': ["Warmog's Armor", 'SFD-108/221', 1, 0, 1],
  'pocket-knife': ['Eye of the Herald', 'SFD-153/221', 1, 0, 0],
  'storm-lantern': ["Doran's Blade", 'SFD-095/221', 2, 0, 2],
  'viktor-leader': ['Viktor, Leader', 'OGN-246/298', 4, 1, 4],
  'siphon-power': ['Siphon Power, Viktor', 'OGN-266/298', 2, 1, undefined],
  'recruit-token': ['Recruit', 'OGN-271/298', 0, 0, 1],
};

const swap = (deck: Deck, ...ids: string[]): Deck => ({ ...deck, cards: [...deck.cards, ...ids].slice(ids.length) });

describe('official content', () => {
  it('every card has its exact official printing and a unique id and collector number', () => {
    expect(Object.keys(PRINTINGS).sort()).toEqual(CARDS.map((c) => c.id).sort());
    for (const c of CARDS) expect([c.name, c.code, c.cost, c.marks, c.power], c.id).toEqual(PRINTINGS[c.id]);
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    expect(new Set(CARDS.map((c) => c.code)).size).toBe(CARDS.length);
    expect(CARD.__proto__).toBeUndefined();
  });

  it('rules text and implemented effects stay in step', () => {
    const triggers = {
      arrive: /When you play me/, lastLight: /\[Deathknell\]/, take: /When I conquer/, hold: /When I hold/,
      attack: /When I attack/, defend: /When I attack or defend/, other: /When another friendly unit dies|When another non-Recruit unit you control dies|When you discard one or more cards/,
    } as const;
    for (const c of CARDS) {
      expect(!!FX[c.id], c.id).toBe(c.text !== '');
      for (const [name, text] of Object.entries(triggers)) expect(!!FX[c.id]?.on?.[name as keyof typeof triggers], `${c.id} ${name}`).toBe(text.test(c.text));
    }
    for (const s of SITES) expect(SITE_FX[s.id], s.id).toBeDefined();
    for (const w of WARDENS) expect(WARDEN_FX[w.id], w.id).toBeDefined();
  });

  it('has the official Legends, Battlefields, Chosen Champions, and Signatures', () => {
    expect(WARDENS.map((w) => [w.id, w.name, w.title, w.code, w.orders])).toEqual([
      ['marl-osterby', 'Daughter of the Void', 'Kai’Sa', 'OGN-247/298', ['kiln', 'tide']],
      ['wenna-loambridge', 'Blind Monk', 'Lee Sin', 'OGN-257/298', ['moss', 'body']],
      ['tamsin-eelwright', 'Nine-Tailed Fox', 'Ahri', 'OGN-255/298', ['tide', 'moss']],
      ['ivo-duskwell', 'Loose Cannon', 'Jinx', 'OGN-251/298', ['hush', 'kiln']],
      ['herald-arcane', 'Herald of the Arcane', 'Viktor', 'OGN-265/298', ['tide', 'order']],
    ]);
    expect(SITES.map((s) => [s.id, s.name, s.code])).toEqual([
      ['peat-hollow', 'Navori Fighting Pit', 'OGN-283/298'], ['whistling-arch', 'Grove of the God-Willow', 'OGN-280/298'],
      ['drowned-causeway', 'Windswept Hillock', 'OGN-297/298'], ['crooked-beacon', 'The Papertree', 'SFD-219/221'],
      ['ash-pit', 'Minefield', 'SFD-212/221'], ['gossip-well', 'Seat of Power', 'SFD-217/221'],
      ['shearers-fold', 'Cosmic Vista', 'RAD-160/167'], ['tumbled-cairn', 'Shadow Temple', 'VEN-165/166'],
      ['moth-gate', "The Arena's Greatest", 'OGN-290/298'], ['quiet-acre', 'Trifarian War Camp', 'OGN-294/298'],
    ]);
    const champions: Record<string, string[]> = {
      'marl-osterby': ['brindle-the-kiln-cat'], 'wenna-loambridge': ['old-burdock', 'moss-grandmother'],
      'tamsin-eelwright': ['pilchard-and-oar', 'the-tide-clerk'], 'ivo-duskwell': ['the-sexton-crow', 'the-hollow-piper'],
      'herald-arcane': ['viktor-leader'],
    };
    const signatures: Record<string, string> = {
      'marl-osterby': 'the-long-spoon', 'wenna-loambridge': 'graft-upon-graft',
      'tamsin-eelwright': 'last-ferry', 'ivo-duskwell': 'ninth-toll', 'herald-arcane': 'siphon-power',
    };
    for (const w of WARDENS) {
      expect(CARDS.filter((c) => c.companionOf === w.id).map((c) => c.id)).toEqual(champions[w.id]);
      expect(CARDS.filter((c) => c.keepsakeOf === w.id).map((c) => c.id)).toEqual([signatures[w.id]]);
    }
  });

  it('keeps official keywords instead of the removed custom abilities', () => {
    expect(CARD['crackle-hound'].keywords).toEqual({ pounce: 1, charge: 2 });
    expect(CARD['twice-fired-urn'].keywords).toEqual({ wary: 1 });
    expect(CARD['the-old-growth'].keywords).toEqual({ guard: 1, brace: 1 });
    expect(CARD['tide-reader'].keywords).toEqual({ omen: 1, brace: 1 });
    expect(CARD['the-uncounted'].keywords).toEqual({ omen: 1 });
    expect(CARD['peat-ox'].keywords).toBeUndefined();
    expect(CARD['peat-ox'].text).toBe('');
  });
});

describe('official deckbuilding', () => {
  it('validates all five starters with their chosen Champion, Signature, and domains', () => {
    expect(STARTER_DECKS.map((d) => [d.name, d.warden, d.companion])).toEqual([
      ['Kai’Sa Aggro', 'marl-osterby', 'brindle-the-kiln-cat'], ['Lee Sin Buffs', 'wenna-loambridge', 'old-burdock'],
      ['Ahri Control', 'tamsin-eelwright', 'pilchard-and-oar'], ['Jinx Discard', 'ivo-duskwell', 'the-sexton-crow'],
      ['Viktor’s Recruits', 'herald-arcane', 'viktor-leader'],
    ]);
    for (const d of STARTER_DECKS) {
      expect(d.cards).toHaveLength(39);
      expect(validateDeck(d), d.name).toMatchObject({ ok: true });
    }
  });

  it('uses official Legend domains, multi-domain Signatures, and colorless cards', () => {
    expect(legalOrdersFor('marl-osterby')).toEqual(['kiln', 'tide', 'wayfarer']);
    expect(legalOrdersFor('wenna-loambridge')).toEqual(['moss', 'body', 'wayfarer']);
    expect(legalOrdersFor('tamsin-eelwright')).toEqual(['tide', 'moss', 'wayfarer']);
    expect(legalOrdersFor('ivo-duskwell')).toEqual(['hush', 'kiln', 'wayfarer']);
    expect(legalOrdersFor('herald-arcane')).toEqual(['tide', 'order', 'wayfarer']);
    expect(cardDomains(CARD['the-long-spoon'])).toEqual(['kiln', 'tide']);
    expect(cardDomains(CARD['graft-upon-graft'])).toEqual(['moss', 'body']);
    expect(cardDomains(CARD['last-ferry'])).toEqual(['moss', 'tide']);
    expect(cardDomains(CARD['ninth-toll'])).toEqual(['kiln', 'hush']);
    expect(cardFits(CARD['peat-ox'], legalOrdersFor('wenna-loambridge'))).toBe(true);
    expect(cardFits(CARD['peat-ox'], legalOrdersFor('marl-osterby'))).toBe(false);
    expect(cardFits(CARD['capling'], legalOrdersFor('marl-osterby'))).toBe(true);
    expect(validateDeck({ ...STARTER_DECKS[MOSS], wicks: { moss: 6, body: 6 } }).ok).toBe(true);
  });

  it('counts the Chosen Champion toward the three-copy limit by card name', () => {
    const d = STARTER_DECKS[KILN], champion = 'brindle-the-kiln-cat';
    expect(validateDeck(swap(d, champion, champion)).ok).toBe(true); // two in the deck plus the chosen one
    expect(validateDeck(swap(d, champion, champion, champion))).toMatchObject({ ok: false, error: expect.stringContaining(CARD[champion].name) });
    expect(validateDeck({ ...d, companion: 'old-burdock' }).ok).toBe(false);
    expect(validateDeck(swap(d, 'the-sexton-crow')).ok).toBe(true); // another legal Champion may be in the Main Deck
  });

  it("allows only the Legend's own Signature, at most three Signature cards", () => {
    const d = STARTER_DECKS[KILN], signature = 'the-long-spoon';
    const copies = (n: number): Deck => {
      const rest = d.cards.filter((id) => id !== signature);
      return { ...d, cards: [...rest.slice(0, d.cards.length - n), ...Array<string>(n).fill(signature)] };
    };
    expect(validateDeck(copies(3)).ok).toBe(true);
    expect(validateDeck(copies(4))).toMatchObject({ ok: false, error: expect.stringContaining('Signature') });
    expect(validateDeck(swap(d, 'graft-upon-graft')).ok).toBe(false);
  });

  it('rejects malformed decks, foreign domains, bad runes, tokens, and duplicate Battlefields', () => {
    const ok = STARTER_DECKS[KILN];
    const bad: unknown[] = [null, [], {}, { ...ok, warden: '__proto__' }, { ...ok, companion: 'old-burdock' },
      { ...ok, cards: ok.cards.slice(1) }, swap(ok, 'marrow-leech'), { ...ok, cards: [...ok.cards, 'stray-ember'] },
      { ...ok, cards: [...ok.cards, 'capling'] }, { ...ok, wicks: { kiln: 11 } }, { ...ok, wicks: { kiln: 6, moss: 6 } },
      { ...ok, wicks: { kiln: 12.5 } }, { ...ok, sites: ['ash-pit', 'ash-pit', 'moth-gate'] }, { ...ok, sites: ['ash-pit'] },
      { ...ok, cards: { length: 39 } },
    ];
    for (const d of bad) expect(validateDeck(d), JSON.stringify(d)?.slice(0, 100)).toMatchObject({ ok: false });
  });
});

describe('Chosen Champions and Signatures', () => {
  it("Kai'Sa draws on conquer", () => {
    const t = table({ wardens: [KILN, KILN] }), kaisa = put(t.s, 0, 'camp', 'brindle-the-kiln-cat');
    t.move(0, kaisa).pass();
    expect([t.s.players[0].hand.length, t.light()]).toEqual([1, [1, 0]]);
  });

  it('Lee Sin, Ascetic exhausts to buff himself and can carry any number of buffs', () => {
    const t = table({ wardens: [MOSS, MOSS] }), lee = put(t.s, 0, 'camp', 'old-burdock');
    t.act({ type: 'stir', unit: lee }).pass();
    expect([t.u(lee).notch, t.u(lee).spent]).toEqual([1, true]);
    expect(() => t.act({ type: 'stir', unit: lee })).toThrow();
    t.endTurn().endTurn().act({ type: 'stir', unit: lee }).pass();
    expect([t.u(lee).notch, t.power(lee)]).toEqual([2, 7]);
  });

  it('Ahri, Inquisitive weakens on attack and defend, with a minimum of 1 Might', () => {
    const attack = table({ wardens: [TIDE, KILN] }), ahri = put(attack.s, 0, 'camp', 'pilchard-and-oar');
    const attackerTarget = put(attack.s, 1, 0, 'one-legged-heron');
    attack.move(0, ahri).act({ type: 'choose', target: at(attackerTarget) }).settle();
    expect(attack.power(attackerTarget)).toBe(1);

    const defend = table({ wardens: [KILN, TIDE] });
    put(defend.s, 0, 0, 'pilchard-and-oar');
    const defenderTarget = put(defend.s, 1, 'camp', 'one-legged-heron');
    defend.endTurn().move(0, defenderTarget).act({ type: 'choose', target: at(defenderTarget) }).settle();
    expect(defend.power(defenderTarget)).toBe(1);
  });

  it('Lee Sin, Centered buffs only other buffed friendly units at his battlefield', () => {
    const t = table({ wardens: [MOSS, MOSS] });
    const centered = put(t.s, 0, 0, 'moss-grandmother');
    const buffed = put(t.s, 0, 0, 'causeway-dog', { notch: 1 });
    const plain = put(t.s, 0, 0, 'causeway-dog');
    const atBase = put(t.s, 0, 'camp', 'causeway-dog', { notch: 1 });
    const enemy = put(t.s, 1, 0, 'causeway-dog', { notch: 1 });
    expect([t.power(centered), t.power(buffed), t.power(plain), t.power(atBase), t.power(enemy)]).toEqual([6, 5, 2, 3, 3]);
  });

  it('Ahri, Alluring scores her printed extra point on hold', () => {
    const t = table({ wardens: [TIDE, TIDE] });
    put(t.s, 0, 0, 'the-tide-clerk');
    t.endTurn().endTurn();
    expect(t.light()).toEqual([2, 0]);
    expect(t.events.filter((e) => e.t === 'light' && e.seat === 0).map((e) => e.t === 'light' && e.why)).toEqual(['hold', 'card']);
  });

  it('Jinx, Demolitionist discards two as one event; Jinx, Rebel readies and buffs once', () => {
    const t = table({ wardens: [HUSH, HUSH] }), rebel = put(t.s, 0, 'camp', 'the-hollow-piper', { spent: true });
    const a = give(t.s, 0, 'peat-ox'), b = give(t.s, 0, 'causeway-dog');
    t.play('the-sexton-crow', { place: 'camp' }).pass();
    expect(t.s.pending).toMatchObject({ kind: 'discard', seat: 0, remaining: 2 });
    t.act({ type: 'discard', card: a }).act({ type: 'discard', card: b }).pass();
    expect(t.s.players[0].discard.map((c) => c.uid)).toEqual([a, b]);
    expect([t.u(rebel).spent, t.u(rebel).tempPower]).toEqual([false, 1]);
  });

  it('Icathian Rain deals six separate 2-damage instances and may repeat a target', () => {
    const t = table({ wardens: [KILN, KILN], wicks: 12 });
    const ox = put(t.s, 1, 'camp', 'peat-ox', { notch: 1, tools: [{ uid: 9001, def: 'storm-lantern', spent: false }] });
    t.play('the-long-spoon', { targets: Array.from({ length: 6 }, () => at(ox)) }).pass();
    expect(t.u(ox).damage).toBe(12);
    expect(t.events.filter((e) => e.t === 'damage' && e.uid === ox)).toHaveLength(6);
  });

  it("Dragon's Rage moves an enemy and deals simultaneous mutual Might damage", () => {
    const t = table({ wardens: [MOSS, MOSS], wicks: 12 });
    const first = put(t.s, 1, 0, 'peat-ox'), second = put(t.s, 1, 1, 'tollgate-twins');
    t.play('graft-upon-graft', { targets: [at(first), cairn(1), at(second)] }).pass();
    expect([t.place(first), t.u(first).spent, t.u(first).damage]).toEqual([1, false, 6]);
    expect(t.place(second)).toBeUndefined();
    expect(t.s.players[1].discard.some((c) => c.uid === second)).toBe(true);
  });

  it("Dragon's Rage can choose the enemy base as its destination", () => {
    const t = table({ wardens: [MOSS, MOSS], wicks: 12 });
    const first = put(t.s, 1, 0, 'peat-ox'), second = put(t.s, 1, 'camp', 'tollgate-twins');
    t.play('graft-upon-graft', { targets: [at(first), { kind: 'base', seat: 1 }, at(second)] }).pass();
    expect([t.place(first), t.u(first).damage, t.place(second)]).toEqual(['camp', 6, undefined]);
  });

  it('Fox-Fire accepts any same-battlefield group up to 4 total Might, including empty', () => {
    const t = table({ wardens: [TIDE, TIDE] });
    const a = put(t.s, 0, 0, 'causeway-dog'), b = put(t.s, 1, 0, 'kindling-wren'), c = put(t.s, 1, 1, 'one-legged-heron');
    expect(() => t.play('last-ferry', { targets: [at(a), at(c)] })).toThrow(/total/);
    expect(() => t.play('last-ferry', { targets: [at(a), at(b), at(c)] })).toThrow(/total/);
    t.play('last-ferry', { targets: [at(a), at(b)] }).pass();
    expect([t.place(a), t.place(b), t.place(c)]).toEqual([undefined, undefined, 1]);
    const empty = table({ wardens: [TIDE, TIDE] });
    put(empty.s, 0, 0, 'causeway-dog');
    empty.play('last-ferry', { targets: [] }).pass();
    expect(empty.s.players[0].discard.map((c) => c.def)).toEqual(['last-ferry']);
  });

  it('Super Mega Death Rocket deals 5 and optionally returns from trash by discarding 1 on conquer', () => {
    const damage = table({ wardens: [HUSH, HUSH] }), target = put(damage.s, 1, 'camp', 'tollgate-twins');
    damage.play('ninth-toll', { targets: [at(target)] }).pass();
    expect(damage.u(target).damage).toBe(5);

    const t = table({ wardens: [HUSH, HUSH] }), rocket = 9001, attacker = put(t.s, 0, 'camp', 'marrow-leech');
    t.s.players[0].discard.push({ uid: rocket, def: 'ninth-toll' });
    const cost = give(t.s, 0, 'stray-ember');
    t.move(0, attacker).pass();
    expect(t.s.pending).toMatchObject({ kind: 'may', seat: 0 });
    const decline = new Table(t.s);
    decline.act({ type: 'answer', yes: false }).pass();
    expect(decline.s.players[0].discard.some((c) => c.uid === rocket)).toBe(true);
    expect(decline.s.players[0].hand.map((c) => c.uid)).toEqual([cost]);
    t.act({ type: 'answer', yes: true }).pass();
    expect(t.s.players[0].hand.map((c) => c.uid)).toEqual([rocket]);
    expect(t.s.players[0].discard.map((c) => c.uid)).toEqual([cost]);
  });
});

describe('official domain effects', () => {
  it('Fury: Mischievous Marai pings only an enemy at its arrival battlefield', () => {
    const t = table({ wardens: [KILN, KILN] });
    const foe = put(t.s, 1, 0, 'marrow-leech'), atBase = put(t.s, 1, 'camp', 'marrow-leech');
    put(t.s, 0, 0, 'causeway-dog');
    t.play('kindling-wren', { place: 0 });
    expect(() => t.act({ type: 'choose', target: at(atBase) })).toThrow(/legal/);
    t.act({ type: 'choose', target: at(foe) }).settle();
    expect([t.u(foe).damage, t.u(atBase).damage]).toEqual([2, 0]);
  });

  it('Fury: Lord Broadmane grants Assault and Thermo Beam kills attached and loose gear', () => {
    const t = table({ wardens: [KILN, KILN], wicks: 12 }), ally = put(t.s, 0, 'camp', 'causeway-dog');
    const sister = give(t.s, 0, 'anvil-sister');
    t.act({ type: 'play', card: sister, place: 'camp' }).pass();
    expect(t.u(ally).tempKeywords.charge).toBe(1);
    expect(t.u(sister).tempKeywords.charge).toBeUndefined();
    const foe = put(t.s, 1, 'camp', 'peat-ox', { tools: [{ uid: 9002, def: 'good-thick-coat', spent: false }] });
    t.u(ally).tools.push({ uid: 9001, def: 'red-tongs', spent: false });
    t.s.players[0].tools.push({ uid: 9003, def: 'red-tongs', spent: false });
    t.s.players[1].tools.push({ uid: 9004, def: 'good-thick-coat', spent: false });
    t.play('smoke-them-out').pass();
    expect([...t.s.players[0].tools, ...t.s.players[1].tools, ...t.u(ally).tools, ...t.u(foe).tools]).toEqual([]);
    expect([...t.s.players[0].discard, ...t.s.players[1].discard].map((c) => c.uid)).toEqual(expect.arrayContaining([9001, 9002, 9003, 9004]));
  });

  it('Fury: Renekton damages every enemy on attack only while its controller has at most 4 runes', () => {
    const run = (runes: number): number[] => {
      const t = table({ wardens: [KILN, KILN] }), giant = put(t.s, 0, 'camp', 'chimney-giant');
      const a = put(t.s, 1, 0, 'peat-ox'), b = put(t.s, 1, 0, 'tollgate-twins');
      t.s.players[0].wicks = t.s.players[0].wicks.slice(0, runes);
      t.move(0, giant).settle();
      return [t.u(a).damage, t.u(b).damage];
    };
    expect(run(4)).toEqual([2, 2]);
    expect(run(5)).toEqual([0, 0]);
  });

  it('Calm: Frisky Hunter creates a Deflect Bird here; Discipline buffs and draws without channelling', () => {
    const t = table({ wardens: [MOSS, MOSS] }), ally = put(t.s, 0, 'camp', 'causeway-dog');
    t.play('spore-gatherer', { place: 'camp' }).pass();
    const bird = t.s.players[0].camp.find((u) => u.def === 'capling')!;
    expect([bird.power, bird.keywords.wary, bird.spent]).toEqual([1, 1, true]);
    const runes = t.s.players[0].wicks.length;
    t.play('taproot', { targets: [at(ally)] }).pass();
    expect([t.u(ally).tempPower, t.s.players[0].hand.length, t.s.players[0].wicks.length]).toEqual([2, 1, runes]);
  });

  it('Calm: Enthusiastic Promoter buffs every unit here on hold without doubling buffs', () => {
    const t = table({ wardens: [MOSS, MOSS] });
    const enemy = put(t.s, 1, 0, 'peat-ox');
    const ram = put(t.s, 0, 0, 'bracken-ram'), ally = put(t.s, 0, 0, 'causeway-dog', { notch: 1 });
    t.endTurn().endTurn();
    expect([t.u(ram).notch, t.u(ally).notch, t.u(enemy).notch]).toEqual([1, 1, 1]);
  });

  it('Calm: Tasty Faefolk Deathknell channels two exhausted runes and draws 1', () => {
    const t = table({ wardens: [KILN, KILN] }), bear = put(t.s, 0, 'camp', 'hollow-oak-bear');
    t.play('rain-all-week', { targets: [at(bear)] }).pass();
    const before = t.s.players[0].wicks.length;
    t.play('ninth-toll', { targets: [at(bear)] }).pass();
    expect(t.place(bear)).toBeUndefined();
    expect(t.s.players[0].wicks.slice(-2).map((w) => w.spent)).toEqual([true, true]);
    expect([t.s.players[0].wicks.length, t.s.players[0].hand.length]).toEqual([before + 1, 1]);
  });

  it('Mind: Ruined Rex Deathknell deals 4 to an enemy even at base', () => {
    const t = table({ wardens: [KILN, KILN] });
    const eel = put(t.s, 0, 'camp', 'undertow-eel', { damage: 6 }), foe = put(t.s, 1, 'camp', 'peat-ox');
    t.act({ type: 'power', domain: 'kiln' });
    expect(t.s.pending).toMatchObject({ kind: 'target', seat: 0 });
    t.act({ type: 'choose', target: at(foe) }).pass();
    expect([t.place(eel), t.u(foe).damage]).toEqual([undefined, 4]);
  });

  it('Mind: Retreat returns a friendly unit and channels its owner one exhausted rune', () => {
    const t = table({ wardens: [TIDE, TIDE] }), ally = put(t.s, 0, 0, 'marsh-pike');
    const runeDeck = t.s.players[0].wickDeck.length;
    t.play('slip-the-mooring', { targets: [at(ally)] }).pass();
    expect([t.place(ally), t.s.players[0].hand.map((c) => c.uid)]).toEqual([undefined, [ally]]);
    expect(t.s.players[0].wicks.at(-1)?.spent).toBe(true);
    expect(t.s.players[0].wickDeck).toHaveLength(runeDeck - 1);
  });

  it('Mind: Crescent Strike deals 4 to its battlefield target and 1 to each other enemy there', () => {
    const t = table({ wardens: [TIDE, TIDE] }), atBase = put(t.s, 1, 'camp', 'marrow-leech');
    const target = put(t.s, 1, 0, 'peat-ox'), a = put(t.s, 1, 0, 'tollgate-twins'), b = put(t.s, 1, 0, 'reed-raft');
    const ally = put(t.s, 0, 0, 'causeway-dog');
    expect(() => t.play('back-to-the-sea', { targets: [at(atBase)] })).toThrow(/legal/);
    t.play('back-to-the-sea', { targets: [at(target)] }).pass();
    expect([t.u(target).damage, t.u(a).damage, t.u(b).damage, t.u(ally).damage, t.u(atBase).damage]).toEqual([4, 1, 1, 0, 0]);
  });

  it('Chaos: Kog’Maw damages both sides at its battlefield, not units at base', () => {
    const t = table({ wardens: [KILN, KILN] });
    const moth = put(t.s, 0, 0, 'tallow-moth', { damage: 1 }), ally = put(t.s, 0, 0, 'peat-ox');
    const enemy = put(t.s, 1, 0, 'tollgate-twins'), atBase = put(t.s, 1, 'camp', 'marrow-leech');
    t.act({ type: 'power', domain: 'kiln' }).pass();
    expect([t.place(moth), t.u(ally).damage, t.u(enemy).damage, t.u(atBase).damage]).toEqual([undefined, 4, 4, 0]);
  });

  it('Chaos: Vicious Snapjaws gains 1 XP for each other friendly death', () => {
    const t = table({ wardens: [KILN, KILN] });
    put(t.s, 0, 'camp', 'wick-trimmer');
    put(t.s, 0, 'camp', 'causeway-dog', { damage: 2 });
    put(t.s, 0, 'camp', 'kindling-wren', { damage: 2 });
    t.act({ type: 'power', domain: 'kiln' }).pass();
    expect(t.s.players[0].lore).toBe(2);
  });

  it('Chaos: Rebuke returns an enemy to its owner; Cemetery Attendant returns trash to hand', () => {
    const t = table({ wardens: [HUSH, HUSH] }), enemy = put(t.s, 1, 0, 'peat-ox');
    t.play('call-them-home', { targets: [at(enemy)] }).pass();
    expect([t.s.players[0].hand, t.s.players[1].hand.map((c) => c.uid)]).toEqual([[], [enemy]]);
    t.s.players[0].discard.push({ uid: 9001, def: 'causeway-dog' });
    t.play('bier-crow', { place: 'camp' }).act({ type: 'choose', target: { kind: 'card', uid: 9001 } }).pass();
    expect(t.s.players[0].hand.map((c) => c.uid)).toEqual([9001]);
    expect(t.s.players[0].camp.map((u) => u.def)).toEqual(['bier-crow']);
  });

  it('Chaos: Existential Dread stuns an attacker, then returns an already stunned attacker', () => {
    const t = table({ wardens: [HUSH, KILN], wicks: 12 });
    put(t.s, 0, 0, 'marrow-leech');
    const enemy = put(t.s, 1, 'camp', 'peat-ox');
    t.endTurn().move(0, enemy).act({ type: 'pass' });
    t.play('the-long-quiet', { targets: [at(enemy)] }).settle();
    expect(t.u(enemy).dazed).toBe(true);
    t.act({ type: 'pass' });
    t.play('the-long-quiet', { targets: [at(enemy)] }).settle();
    expect(t.s.players[1].hand.map((c) => c.uid)).toContain(enemy);
  });

  it('Body: Pit Rookie must buff another friendly unit; Stormclaw Ursine channels on play', () => {
    const t = table({ wardens: [MOSS, MOSS], wicks: 10 }), ally = put(t.s, 0, 'camp', 'causeway-dog');
    const rookie = give(t.s, 0, 'lamp-oil-seller');
    t.act({ type: 'play', card: rookie, place: 'camp' });
    expect(() => t.act({ type: 'choose', target: at(rookie) })).toThrow(/legal/);
    t.act({ type: 'choose', target: at(ally) }).pass();
    expect(t.u(ally).notch).toBe(1);
    const runeDeck = t.s.players[0].wickDeck.length;
    t.play('tollgate-twins', { place: 'camp' }).pass();
    expect(t.s.players[0].wicks.at(-1)?.spent).toBe(true);
    expect(t.s.players[0].wickDeck).toHaveLength(runeDeck - 1);
  });

  it('Body: Dune Drake gets +2 on attack only if an enemy here is ready', () => {
    const run = (ready: boolean): number => {
      const t = table({ wardens: [MOSS, MOSS] }), drake = put(t.s, 0, 'camp', 'long-stick-drover');
      put(t.s, 1, 0, 'peat-ox', { spent: !ready });
      t.move(0, drake).settle();
      return t.u(drake).tempPower;
    };
    expect(run(true)).toBe(2);
    expect(run(false)).toBe(0);
  });
});

describe('Herald of the Arcane package', () => {
  it('Viktor, Leader recruits for another non-Recruit death, but not for a Recruit death', () => {
    const t = table({ wardens: [4, 4], wicks: 12 }).wicks(0, 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'kiln'), leader = put(t.s, 0, 'camp', 'viktor-leader'), ally = put(t.s, 0, 0, 'causeway-dog'), recruit = put(t.s, 0, 0, 'recruit-token');
    t.play('ninth-toll', { targets: [at(ally)] }).pass();
    expect(t.s.players[0].camp.filter(u => u.def === 'recruit-token')).toHaveLength(1);
    expect(t.s.players[0].camp.some(u => u.uid === leader)).toBe(true);
    t.play('ninth-toll', { targets: [at(recruit)] }).pass();
    expect(t.s.players[0].camp.filter(u => u.def === 'recruit-token')).toHaveLength(1);
  });

  it('Siphon Power buffs friendly units and debuffs enemies without reducing Might below 1', () => {
    const t = table({ wardens: [4, 4] }), ally = put(t.s, 0, 0, 'causeway-dog'), enemy = put(t.s, 1, 0, 'crackle-hound');
    t.play('siphon-power', { targets: [cairn(0)] }).pass();
    expect([t.power(ally), t.power(enemy)]).toEqual([3, 1]);
  });
});

describe('official Battlefields', () => {
  it('Trifarian War Camp grants a real +1 Might aura', () => {
    const t = table({ sites: ['quiet-acre', 'plain-test-site'] });
    const here = put(t.s, 0, 0, 'peat-ox'), base = put(t.s, 0, 'camp', 'peat-ox');
    expect([CARD['peat-ox'].power, t.power(here), t.power(base)]).toEqual([10, 11, 10]);
  });

  it('Grove of the God-Willow draws on hold, in addition to the normal turn draw', () => {
    const grove = table({ sites: ['whistling-arch', 'plain-test-site'] });
    put(grove.s, 0, 0, 'peat-ox');
    grove.endTurn().endTurn();
    const plain = table({ sites: ['plain-test-site', 'plain-test-site'] });
    put(plain.s, 0, 0, 'peat-ox');
    plain.endTurn().endTurn();
    expect(grove.s.players[0].hand.length - plain.s.players[0].hand.length).toBe(1);
  });

  it('Navori Fighting Pit asks for a unit here and buffs it on hold', () => {
    const t = table({ sites: ['peat-hollow', 'plain-test-site'] }), unit = put(t.s, 0, 0, 'causeway-dog');
    t.endTurn().endTurn();
    expect(t.s.pending).toMatchObject({ kind: 'target', seat: 0 });
    t.act({ type: 'choose', target: at(unit) }).pass();
    expect(t.u(unit).notch).toBe(1);
  });

  it('Minefield burns the conqueror’s top two Main Deck cards without drawing them', () => {
    const t = table({ sites: ['ash-pit', 'plain-test-site'], wardens: [KILN, KILN] });
    const attacker = put(t.s, 0, 'camp', 'peat-ox'), top = t.s.players[0].deck.slice(0, 2).map((c) => c.uid);
    t.move(0, attacker).pass();
    expect(t.s.players[0].discard.map((c) => c.uid)).toEqual(top);
    expect(t.s.players[0].hand).toEqual([]);
    expect(t.light()).toEqual([1, 0]);
  });
});
