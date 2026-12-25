/** Rules and official-card interactions: choices, Equipment, keywords, Legends and battlefields. */
import { describe, expect, it } from 'vitest';
import { CARD } from '../src/shared/cards.ts';
import { STARTER_DECKS, validateDeck } from '../src/shared/decks.ts';
import { eventsFor, keywordOf, legalActions, viewFor } from '../src/shared/engine.ts';
import { SITES } from '../src/shared/sites.ts';
import { WARDENS } from '../src/shared/wardens.ts';
import { at, board, cairn, give, HUSH, KILN, MOSS, put, Table, table, TIDE } from './helpers.ts';

describe('choices', () => {
  it('orders simultaneous Deathknell and death triggers; the first listed happens first', () => {
    const t = table({ wardens: [KILN, KILN] }), moth = put(t.s, 0, 0, 'tallow-moth'), snapjaws = put(t.s, 0, 0, 'wick-trimmer');
    t.play('stray-ember', { targets: [at(moth)] }).act({ type: 'pass' }).act({ type: 'pass' });
    if (t.s.pending?.kind !== 'order') throw new Error('no trigger order asked');
    const [a, b] = t.s.pending.items;
    expect(() => t.act({ type: 'order', items: [a, a] })).toThrow();
    t.act({ type: 'order', items: [b, a] });
    expect(t.s.stack.map((i) => i.id)).toEqual([a, b]);
    t.pass();
    expect([t.s.players[0].lore, t.u(snapjaws).damage]).toEqual([1, 4]);
  });

  it("puts the turn player's attack trigger on first, so the defender's trigger resolves first", () => {
    const t = table({ wardens: [KILN, KILN] }), drake = put(t.s, 0, 'camp', 'long-stick-drover');
    put(t.s, 1, 0, 'pilchard-and-oar');
    t.move(0, drake);
    expect(t.s.stack.map((i) => i.trigger)).toEqual(['attack', 'defend']);
    expect(t.s.pending).toMatchObject({ kind: 'target', seat: 1 });
  });

  it('allows a trigger to be declined when every enemy choice has Deflect', () => {
    const t = table({ wardens: [TIDE, TIDE] }), poro = put(t.s, 1, 'camp', 'twice-fired-urn');
    t.play('squall-gull', { place: 'camp' });
    expect(legalActions(viewFor(t.s, 0))).toContainEqual({ type: 'choose', target: null });
    const declined = new Table(t.s);
    declined.act({ type: 'choose', target: null });
    expect([declined.s.stack.length, declined.power(poro)]).toEqual([0, 2]);
    t.act({ type: 'choose', target: at(poro) }).pass();
    expect(t.power(poro)).toBe(0); // Riptide Mage has no minimum-1 clause.
  });

  it('lets Jinx choose both discards and wakes Jinx, Rebel once for the event', () => {
    const t = table({ wardens: [HUSH, KILN], wicks: 12 }), rebel = put(t.s, 0, 'camp', 'the-hollow-piper', { spent: true });
    const a = give(t.s, 0, 'peat-ox'), b = give(t.s, 0, 'causeway-dog');
    t.play('the-sexton-crow', { place: 'camp' }).pass();
    expect(t.s.pending).toMatchObject({ kind: 'discard', seat: 0, remaining: 2 });
    expect(() => t.act({ type: 'discard', card: 1 })).toThrow(/hand/);
    t.act({ type: 'discard', card: a });
    expect([t.s.pending, t.u(rebel).spent, t.u(rebel).tempPower]).toMatchObject([{ remaining: 1 }, true, 0]);
    t.act({ type: 'discard', card: b });
    expect(t.s.stack.filter((i) => i.def === 'the-hollow-piper')).toHaveLength(1);
    t.pass();
    expect([t.s.players[0].hand, t.s.players[0].discard.map((c) => c.uid), t.u(rebel).spent, t.power(rebel)]).toEqual([[], [a, b], false, 6]);
  });

  it('chooses a unit card in Trash rather than finding one automatically', () => {
    const t = table({ wardens: [HUSH, KILN] });
    t.s.players[0].discard.push({ uid: 9001, def: 'causeway-dog' }, { uid: 9002, def: 'peat-ox' }, { uid: 9003, def: 'last-coal' });
    t.play('bier-crow', { place: 'camp' });
    expect(legalActions(viewFor(t.s, 0))).toHaveLength(2);
    t.act({ type: 'choose', target: { kind: 'card', uid: 9001 } }).pass();
    expect(t.s.players[0].hand.map((c) => c.uid)).toEqual([9001]);
  });
});

describe('Equipment', () => {
  it('Equips through the stack, moves Equipment, and kills it with the modal spell', () => {
    const t = table({ wardens: [KILN, KILN] }).wicks(0, 'kiln', 'kiln', 'kiln', 'kiln', 'kiln', 'body', 'body', 'body', 'body', 'body', 'body', 'body');
    const a = put(t.s, 0, 'camp', 'causeway-dog'), b = put(t.s, 0, 'camp', 'peat-ox');
    t.play('good-thick-coat');
    const tool = t.s.players[0].tools[0].uid;
    t.act({ type: 'fit', tool, unit: a }).pass().act({ type: 'fit', tool, unit: b }).pass();
    expect([t.power(a), t.power(b)]).toEqual([2, 11]);
    expect(() => t.act({ type: 'fit', tool, unit: b })).toThrow(/already/);
    expect(() => t.play('break-the-handle', { targets: [{ kind: 'tool', uid: tool }] })).toThrow(/what it does/);
    t.play('break-the-handle', { mode: 1, targets: [{ kind: 'tool', uid: tool }] }).pass();
    expect([t.power(b), t.s.players[0].discard.map((c) => c.uid).includes(tool)]).toEqual([10, true]);
  });

  it('Quick-Draw plays Equipment as a Reaction and attaches it without its Equip cost', () => {
    // No converted official card currently prints Quick-Draw. Keep its isolated engine
    // coverage without inventing a named card or changing the production definition.
    const def = CARD['red-tongs'], keywords = def.keywords, speed = def.speed;
    Object.assign(def, { keywords: { snatch: 1 }, speed: 'instant' });
    try {
      const t = table({ wardens: [KILN, KILN] }), poro = put(t.s, 0, 'camp', 'causeway-dog');
      put(t.s, 1, 0, 'peat-ox');
      t.move(0, poro).play('red-tongs');
      expect(t.s.pending).toMatchObject({ kind: 'target', seat: 0 });
      const runes = t.s.players[0].wicks.length;
      t.act({ type: 'choose', target: at(poro) }).settle();
      expect([t.power(poro), t.s.active, t.s.players[0].wicks.length, t.u(poro).tools.map((x) => x.def)]).toEqual([4, 1, runes, ['red-tongs']]);
    } finally {
      Object.assign(def, { keywords, speed });
    }
  });

  it('Weaponmaster may move an already attached Equipment for 1 less Power', () => {
    const t = table({ wardens: [MOSS, MOSS], wicks: 12 }), poro = put(t.s, 0, 'camp', 'causeway-dog');
    t.play('good-thick-coat');
    const tool = t.s.players[0].tools[0].uid;
    t.act({ type: 'fit', tool, unit: poro }).pass();
    const runes = t.s.players[0].wicks.length;
    t.play('road-tinker', { place: 'camp' });
    expect(t.s.pending).toMatchObject({ kind: 'target', seat: 0 });
    t.act({ type: 'choose', target: { kind: 'tool', uid: tool } }).pass();
    const chef = t.s.players[0].camp.find((u) => u.def === 'road-tinker')!;
    expect([t.u(poro), chef].map((u) => u.tools.map((x) => x.uid))).toEqual([[], [tool]]);
    expect([t.s.players[0].wicks.length, t.power(chef.uid)]).toEqual([runes, 6]);
  });
});

describe('official keywords', () => {
  it('Vision shows the top card only to its owner and may recycle it', () => {
    const t = table(), top = t.s.players[0].deck[0];
    t.play('tide-reader', { place: 'camp' }).pass();
    expect(viewFor(t.s, 0).pending).toEqual({ kind: 'omen', seat: 0, card: top });
    expect(viewFor(t.s, 1).pending).toEqual({ kind: 'omen', seat: 0 });
    t.act({ type: 'answer', yes: true });
    expect([t.s.players[0].deck[0].uid === top.uid, t.s.players[0].deck.at(-1)]).toEqual([false, top]);
    expect(JSON.stringify(eventsFor(t.events, 1))).not.toContain(`"uid":${top.uid},`);
  });

  it('Hunt gains XP on conquering and holding, and Level 3 grants Might and Deflect', () => {
    const t = table({ wardens: [MOSS, MOSS] }), mosstomper = put(t.s, 0, 'camp', 'ring-oak');
    t.move(0, mosstomper).pass();
    expect([t.s.players[0].lore, t.power(mosstomper)]).toEqual([2, 3]);
    t.endTurn().endTurn();
    expect([t.s.players[0].lore, t.power(mosstomper), keywordOf(t.s, t.u(mosstomper), 0, 'wary')]).toEqual([4, 4, 1]);
  });

  it('Hidden is private, free from the next turn, and retains Reaction timing', () => {
    const t = table({ wardens: [TIDE, KILN] });
    put(t.s, 0, 0, 'late-bloomer');
    const card = give(t.s, 0, 'fair-crossing');
    t.act({ type: 'bury', card, site: 0, pay: 'tide' });
    expect(viewFor(t.s, 1).sites[0].buried).toEqual({ seat: 0, card: null, turn: 3 });
    expect(eventsFor(t.events, 1).find((e) => e.t === 'bury')).toMatchObject({ uid: 0, site: 0 });
    expect(JSON.stringify([eventsFor(t.events, 1), viewFor(t.s, 1)])).not.toContain(`"uid":${card},`);
    expect(() => t.act({ type: 'play', card })).toThrow(/next turn/);
    t.endTurn().endTurn();
    const hand = t.s.players[0].hand.length, runes = t.s.players[0].wicks.length;
    t.act({ type: 'play', card }).pass();
    expect([t.s.sites[0].buried, t.s.players[0].hand.length, t.s.players[0].wicks.length]).toEqual([null, hand + 2, runes]);
  });

  it('Repeat performs Feral Strength twice with fresh targets', () => {
    const t = table({ wardens: [MOSS, MOSS], wicks: 12 }), a = put(t.s, 0, 'camp', 'causeway-dog'), b = put(t.s, 0, 'camp', 'peat-ox');
    expect(() => t.play('taproot', { targets: [at(a)], again: { targets: [at(b)] } })).toThrow(/echo/);
    t.play('bark-poultice', { targets: [at(a)], again: { targets: [at(b)] } }).pass();
    expect([t.power(a), t.power(b), t.ready(0)]).toEqual([4, 12, 8]);
  });

  it('Flow readies and grants Assault, then plays once from Trash and banishes', () => {
    const t = table({ wardens: [KILN, KILN], wicks: 12 }), poro = put(t.s, 0, 'camp', 'causeway-dog', { spent: true });
    t.play('bank-the-fire', { targets: [at(poro)] }).pass();
    const card = t.s.players[0].discard[0].uid;
    expect([t.u(poro).spent, keywordOf(t.s, t.u(poro), 'camp', 'charge')]).toEqual([false, 4]); // Printed Assault 1 + granted Assault 3.
    t.act({ type: 'play', card, targets: [at(poro)] }).pass();
    expect([keywordOf(t.s, t.u(poro), 'camp', 'charge'), t.s.players[0].discard.length, t.s.players[0].lost.map((c) => c.uid)]).toEqual([7, 0, [card]]);
    expect(() => t.act({ type: 'play', card, targets: [at(poro)] })).toThrow();
  });

  it('Empower permanently grants Shadow Fiend Assault 3, not a flat Might bonus', () => {
    const t = table({ wardens: [KILN, KILN] }), fiend = put(t.s, 0, 'camp', 'clinker-imp');
    put(t.s, 1, 0, 'late-bloomer');
    t.act({ type: 'stir', unit: fiend }).pass();
    expect([t.power(fiend), keywordOf(t.s, t.u(fiend), 'camp', 'charge')]).toEqual([2, 3]);
    expect(() => t.act({ type: 'stir', unit: fiend })).toThrow(/already/);
    t.move(0, fiend);
    expect(t.power(fiend)).toBe(5);
  });

  it('Ambush joins a showdown as an attacker and Chakram Dancer grants Shield', () => {
    const t = table({ wardens: [TIDE, KILN] }), poro = put(t.s, 0, 'camp', 'causeway-dog'), foe = put(t.s, 1, 0, 'peat-ox');
    expect(() => t.play('marsh-pike', { place: 0 })).toThrow();
    t.move(0, poro);
    expect(() => t.play('marsh-pike', { place: 'camp' })).toThrow();
    t.play('marsh-pike', { place: 0 }).settle();
    const dancer = t.s.sites[0].units[0].find((u) => u.def === 'marsh-pike')!;
    expect([t.place(dancer.uid), t.s.standoff?.met, t.s.active]).toEqual([0, [poro, foe, dancer.uid], 1]);
    expect(keywordOf(t.s, t.u(poro), 0, 'brace')).toBe(1);
  });

  it('Lee Sin, Ascetic exhausts to activate and can accumulate multiple buffs', () => {
    const t = table({ wardens: [MOSS, MOSS] }), lee = put(t.s, 0, 'camp', 'old-burdock');
    t.act({ type: 'stir', unit: lee }).pass();
    expect([t.u(lee).spent, t.u(lee).notch, t.power(lee)]).toEqual([true, 1, 6]);
    t.endTurn().endTurn();
    t.act({ type: 'stir', unit: lee }).pass();
    expect([t.u(lee).spent, t.u(lee).notch, t.power(lee)]).toEqual([true, 2, 7]);
  });

  it('Ahri, Inquisitive and Nine-Tailed Fox both enforce their minimum Might of 1', () => {
    const t = table({ wardens: [KILN, KILN] }), ahri = put(t.s, 0, 'camp', 'pilchard-and-oar'), inferna = put(t.s, 1, 0, 'crackle-hound');
    t.move(0, ahri).act({ type: 'choose', target: at(inferna) }).settle();
    expect([t.u(inferna).tempPower, t.power(inferna)]).toEqual([-2, 1]);

    const u = table({ wardens: [KILN, TIDE] }), sentry = put(u.s, 0, 'camp', 'one-legged-heron');
    put(u.s, 1, 0, 'late-bloomer');
    u.move(0, sentry).settle();
    expect([u.u(sentry).tempPower, u.power(sentry)]).toEqual([-1, 1]);
  });
});

describe('signature spells and Trash', () => {
  it('Super Mega Death Rocket! deals 5 and its optional Conquer trigger returns only after discard', () => {
    const t = table({ wardens: [HUSH, KILN], wicks: 12 }), foe = put(t.s, 1, 'camp', 'walking-milestone');
    t.play('ninth-toll', { targets: [at(foe)] }).pass();
    expect(t.place(foe)).toBeUndefined();
    const rocket = t.s.players[0].discard.find((c) => c.def === 'ninth-toll')!.uid;
    const a = give(t.s, 0, 'peat-ox'), b = give(t.s, 0, 'causeway-dog'), attacker = put(t.s, 0, 'camp', 'marrow-leech');
    t.move(0, attacker).pass();
    expect(t.s.pending).toMatchObject({ kind: 'may', seat: 0 });
    const declined = new Table(t.s);
    declined.act({ type: 'answer', yes: false });
    expect([declined.s.stack.length, declined.s.players[0].hand.map((c) => c.uid), declined.s.players[0].discard.some((c) => c.uid === rocket)]).toEqual([0, [a, b], true]);
    t.act({ type: 'answer', yes: true }).pass();
    expect(t.s.pending).toMatchObject({ kind: 'discard', seat: 0, remaining: 1 });
    expect(t.s.players[0].discard.some((c) => c.uid === rocket)).toBe(true);
    t.act({ type: 'discard', card: a });
    expect([t.s.players[0].hand.map((c) => c.uid), t.s.players[0].discard.map((c) => c.uid)]).toEqual([[b, rocket], [a]]);
  });

  it('Icathian Rain requires six targets and allows repeated units', () => {
    const t = table({ wardens: [KILN, KILN], wicks: 12 }), a = put(t.s, 1, 'camp', 'peat-ox'), b = put(t.s, 1, 'camp', 'peat-ox');
    expect(() => t.play('the-long-spoon', { targets: [at(a), at(a), at(a), at(b), at(b)] })).toThrow();
    t.play('the-long-spoon', { targets: [at(a), at(a), at(a), at(b), at(b), at(b)] }).pass();
    expect([t.u(a).damage, t.u(b).damage]).toEqual([6, 6]);
    expect(t.events.filter((e) => e.t === 'damage').map((e) => [e.uid, e.amount])).toEqual([[a, 2], [a, 2], [a, 2], [b, 2], [b, 2], [b, 2]]);
  });

  it('Icathian Rain finishes all six instances before processing deaths in cleanup', () => {
    const t = table({ wardens: [KILN, KILN], wicks: 12 }), small = put(t.s, 1, 'camp', 'crackle-hound'), large = put(t.s, 1, 'camp', 'peat-ox');
    t.play('the-long-spoon', { targets: [at(small), at(small), at(large), at(large), at(large), at(large)] }).pass();
    expect([t.place(small), t.u(large).damage]).toEqual([undefined, 8]);
    expect(t.events.filter((e) => e.t === 'damage').map((e) => [e.uid, e.amount])).toEqual([[small, 2], [small, 2], [large, 2], [large, 2], [large, 2], [large, 2]]);
  });

  it('Fox-Fire validates the whole group, including duplicates, location and total Might', () => {
    const t = table({ wardens: [TIDE, TIDE], wicks: 12 });
    const a = put(t.s, 1, 0, 'causeway-dog'), b = put(t.s, 1, 0, 'lichen-toad'), c = put(t.s, 1, 0, 'one-legged-heron'), d = put(t.s, 1, 1, 'one-legged-heron');
    expect(() => t.play('last-ferry', { targets: [at(a), at(a)] })).toThrow(/total/);
    expect(() => t.play('last-ferry', { targets: [at(a), at(b), at(c)] })).toThrow(/total/);
    expect(() => t.play('last-ferry', { targets: [at(a), at(d)] })).toThrow(/total/);
    t.play('last-ferry', { targets: [at(a), at(b)] }).pass();
    expect([t.place(a), t.place(b), t.place(c), t.place(d)]).toEqual([undefined, undefined, 0, 1]);
    const empty = table({ wardens: [TIDE, TIDE], wicks: 12 });
    empty.play('last-ferry', { targets: [] }).pass();
    expect(empty.s.players[0].discard.map((x) => x.def)).toEqual(['last-ferry']);
  });

  it("Dragon's Rage moves first, then deals both units' current Mights to each other", () => {
    const t = table({ wardens: [MOSS, MOSS], wicks: 12 }), first = put(t.s, 1, 0, 'peat-ox'), second = put(t.s, 1, 1, 'causeway-dog');
    t.play('graft-upon-graft', { targets: [at(first), cairn(1), at(second)] }).pass();
    expect([t.place(first), t.u(first).spent, t.u(first).damage, t.place(second)]).toEqual([1, false, 2, undefined]);
    expect(t.s.players[1].discard.map((c) => c.uid)).toContain(second);
  });

  it("Dragon's Rage can choose the enemy Base as its destination", () => {
    const t = table({ wardens: [MOSS, MOSS], wicks: 12 }), first = put(t.s, 1, 0, 'peat-ox'), second = put(t.s, 1, 'camp', 'walking-milestone');
    t.play('graft-upon-graft', { targets: [at(first), { kind: 'base', seat: 1 }, at(second)] }).pass();
    expect([t.place(first), t.u(first).damage, t.place(second)]).toEqual(['camp', 4, undefined]);
  });
});

describe('official Legends', () => {
  it('uses the official names, titles and collector numbers', () => {
    expect(WARDENS.map((w) => [w.id, w.name, w.title, w.code])).toEqual([
      ['marl-osterby', 'Daughter of the Void', 'Kai’Sa', 'OGN-247/298'],
      ['wenna-loambridge', 'Blind Monk', 'Lee Sin', 'OGN-257/298'],
      ['tamsin-eelwright', 'Nine-Tailed Fox', 'Ahri', 'OGN-255/298'],
      ['ivo-duskwell', 'Loose Cannon', 'Jinx', 'OGN-251/298'],
      ['herald-arcane', 'Herald of the Arcane', 'Viktor', 'OGN-265/298'],
    ]);
  });

  it('Daughter of the Void adds spell-only Power immediately, without a reactable stack item', () => {
    const t = table({ wardens: [KILN, KILN] }), foe = put(t.s, 1, 0, 'walking-milestone');
    t.act({ type: 'power', domain: 'kiln' });
    expect([t.s.stack.length, t.s.players[0].spellPower.kiln, t.s.players[0].wardenSpent]).toEqual([0, 1, true]);
    t.play('stray-ember', { targets: [at(foe)] });
    expect(t.s.players[0].spellPower.kiln).toBe(0);
    expect(() => t.act({ type: 'power', domain: 'kiln' })).toThrow(/exhausted/);
    t.pass();
    expect(t.u(foe).damage).toBe(3);
  });

  it('Blind Monk pays 1 and exhausts to buff a friendly unit once per turn', () => {
    const t = table({ wardens: [MOSS, MOSS] }), poro = put(t.s, 0, 'camp', 'causeway-dog');
    t.act({ type: 'power', targets: [at(poro)] }).pass();
    expect([t.u(poro).notch, t.power(poro), t.s.players[0].wardenSpent]).toEqual([1, 3, true]);
    expect(() => t.act({ type: 'power', targets: [at(poro)] })).toThrow(/exhausted/);
  });

  it('Loose Cannon draws at the Beginning Phase only with one or fewer cards', () => {
    const t = table({ wardens: [HUSH, KILN] });
    t.endTurn().endTurn();
    expect(t.s.players[0].hand).toHaveLength(2); // Legend draw plus the normal draw.
  });
});

describe('official battlefields', () => {
  it('uses the official names and collector numbers', () => {
    expect(SITES.map((s) => [s.id, s.name, s.code])).toEqual([
      ['peat-hollow', 'Navori Fighting Pit', 'OGN-283/298'],
      ['whistling-arch', 'Grove of the God-Willow', 'OGN-280/298'],
      ['drowned-causeway', 'Windswept Hillock', 'OGN-297/298'],
      ['crooked-beacon', 'The Papertree', 'SFD-219/221'],
      ['ash-pit', 'Minefield', 'SFD-212/221'],
      ['gossip-well', 'Seat of Power', 'SFD-217/221'],
      ['shearers-fold', 'Cosmic Vista', 'RAD-160/167'],
      ['tumbled-cairn', 'Shadow Temple', 'VEN-165/166'],
      ['moth-gate', "The Arena's Greatest", 'OGN-290/298'],
      ['quiet-acre', 'Trifarian War Camp', 'OGN-294/298'],
    ]);
  });

  it('Navori Fighting Pit asks for a unit here and buffs it on hold', () => {
    const t = table({ sites: ['peat-hollow', 'plain-test-site'] }), phantom = put(t.s, 0, 0, 'late-bloomer');
    t.endTurn().endTurn();
    expect(t.s.pending).toMatchObject({ kind: 'target', seat: 0 });
    t.act({ type: 'choose', target: at(phantom) }).pass();
    expect([t.u(phantom).notch, t.power(phantom), t.light()]).toEqual([1, 6, [1, 0]]);
  });

  it('Grove of the God-Willow draws on hold', () => {
    const t = table({ sites: ['whistling-arch', 'plain-test-site'] });
    put(t.s, 0, 0, 'late-bloomer');
    t.endTurn().endTurn();
    expect(t.s.players[0].hand).toHaveLength(2); // Battlefield draw plus normal draw.
  });

  it('Windswept Hillock grants Ganking and Trifarian War Camp grants static Might', () => {
    const t = table({ sites: ['drowned-causeway', 'plain-test-site'] }), poro = put(t.s, 0, 0, 'causeway-dog');
    t.move(1, poro);
    expect(t.place(poro)).toBe(1);
    const u = table({ sites: ['quiet-acre', 'plain-test-site'] }), a = put(u.s, 0, 0, 'causeway-dog'), b = put(u.s, 1, 0, 'one-legged-heron');
    expect([u.power(a), u.power(b)]).toEqual([3, 2]);
  });

  it('The Papertree channels one exhausted rune for each player on hold', () => {
    const t = table({ sites: ['crooked-beacon', 'plain-test-site'] });
    put(t.s, 0, 0, 'late-bloomer');
    t.endTurn().endTurn();
    for (const p of t.s.players) expect([p.wickDeck.length, p.wicks.filter((w) => w.spent).length]).toEqual([1, 1]);
  });

  it('Minefield burns 2 on conquering and Seat of Power draws for another held battlefield', () => {
    const t = table({ sites: ['ash-pit', 'plain-test-site'] }), poro = put(t.s, 0, 'camp', 'causeway-dog'), top = t.s.players[0].deck.slice(0, 2);
    t.move(0, poro).pass();
    expect(t.s.players[0].discard).toEqual(top);
    const u = table({ sites: ['gossip-well', 'plain-test-site'] });
    put(u.s, 0, 1, 'late-bloomer');
    const attacker = put(u.s, 0, 'camp', 'causeway-dog');
    u.move(0, attacker).pass();
    expect(u.s.players[0].hand).toHaveLength(1);
  });

  it('Cosmic Vista scores with an empty Rune Deck and Shadow Temple burns 3 on hold', () => {
    const t = table({ sites: ['shearers-fold', 'plain-test-site'] });
    put(t.s, 0, 0, 'late-bloomer');
    t.s.players[0].wickDeck = [];
    t.endTurn().endTurn();
    expect(t.light()).toEqual([2, 0]);
    const u = table({ sites: ['tumbled-cairn', 'plain-test-site'] });
    put(u.s, 0, 0, 'late-bloomer');
    const top = u.s.players[0].deck.slice(0, 3);
    u.endTurn().endTurn();
    expect(u.s.players[0].discard).toEqual(top);
  });

  it("The Arena's Greatest scores on each player's first Beginning Phase only", () => {
    const t = table({ sites: ['moth-gate', 'plain-test-site'] });
    t.s.turn = 0;
    t.endTurn().endTurn();
    expect(t.light()).toEqual([1, 1]);
    t.endTurn().endTurn();
    expect(t.light()).toEqual([1, 1]);
  });
});

describe('deck and interaction regressions', () => {
  const d = STARTER_DECKS[TIDE], swap = (...ids: string[]) => validateDeck({ ...d, cards: [...d.cards, ...ids].slice(ids.length) });
  it('allows three matching Signature cards, rejects foreign ones, and treats Sunlit Guardian as non-Unique', () => {
    const rest = d.cards.filter((c) => c !== 'last-ferry'), full = (...ids: string[]) => validateDeck({ ...d, cards: [...rest, ...ids] });
    expect(full('last-ferry', 'last-ferry', 'last-ferry').ok).toBe(true);
    expect(full('last-ferry', 'last-ferry', 'last-ferry', 'last-ferry').ok).toBe(false);
    expect(swap('graft-upon-graft').ok).toBe(false);
    expect(swap('the-old-growth', 'the-old-growth').ok).toBe(true);
  });

  it('Deathknell resolves after combat damage and before battlefield control changes', () => {
    const t = new Table(board({ wardens: [KILN, HUSH] })), drake = put(t.s, 0, 'camp', 'peat-ox');
    put(t.s, 1, 0, 'tallow-moth');
    t.move(0, drake).act({ type: 'pass' }).act({ type: 'pass' });
    expect([t.s.stack.map((i) => i.trigger), t.s.sites[0].holder, t.light()]).toEqual([['lastLight'], 1, [0, 0]]);
    t.pass();
    expect([t.s.sites[0].holder, t.light(), t.s.standoff]).toEqual([0, [1, 0], null]);
  });

  it('Wind and Ghosts banishes a low-Might unit without a Deathknell', () => {
    const t = table({ wardens: [HUSH, HUSH] }), sentry = put(t.s, 1, 0, 'one-legged-heron');
    t.play('strike-from-the-roll', { targets: [at(sentry)] }).pass();
    expect([t.s.players[1].lost.map((c) => c.uid), t.s.players[1].discard, t.s.players[1].hand]).toEqual([[sentry], [], []]);
  });

  it('an Ambush unit played onto the stack cancels an earlier pass', () => {
    const t = table({ wardens: [MOSS, KILN] }), drake = put(t.s, 0, 'camp', 'peat-ox');
    put(t.s, 1, 0, 'peat-ox');
    t.play('bark-poultice', { targets: [at(drake)] }).act({ type: 'pass' });
    t.play('crackle-hound', { place: 0 }).act({ type: 'pass' });
    expect([t.s.stack.length, t.s.active]).toEqual([1, 0]);
    t.act({ type: 'pass' });
    expect(t.power(drake)).toBe(12);
  });
});
