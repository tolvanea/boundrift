/** Rules that arrived with full parity: choices, tools, experience, playing from odd places. */
import { describe, expect, it } from 'vitest';
import { STARTER_DECKS, validateDeck } from '../src/shared/decks.ts';
import { eventsFor, legalActions, viewFor } from '../src/shared/engine.ts';
import { at, board, give, HUSH, KILN, MOSS, put, Table, table, TIDE } from './helpers.ts';

const K = { wardens: [KILN, KILN] as [number, number] };

describe('choices', () => {
  it('a player orders their simultaneous triggers; the first in the list happens first', () => {
    const t = table({ wardens: [HUSH, KILN] }), moth = put(t.s, 0, 'camp', 'tallow-moth'), trimmer = put(t.s, 0, 'camp', 'wick-trimmer');
    t.play('pinch-the-wick', { targets: [at(moth)] }).act({ type: 'pass' }).act({ type: 'pass' });
    if (t.s.pending?.kind !== 'order') throw new Error('no order asked');
    const [a, b] = t.s.pending.items;
    expect(() => t.act({ type: 'order', items: [a, a] })).toThrow();
    t.act({ type: 'order', items: [b, a] });
    expect(t.s.stack.map((i) => i.id)).toEqual([a, b]);
    expect(t.pass().u(trimmer).notch).toBe(true);
  });
  it("the turn player's triggers go on first, so the other player's happen first", () => {
    const t = table(K), sister = put(t.s, 0, 'camp', 'anvil-sister'), dog = put(t.s, 0, 'camp', 'causeway-dog');
    put(t.s, 1, 0, 'thorn-hedge');
    t.move(0, sister, dog);
    expect(t.s.stack.map((i) => i.trigger)).toEqual(['attack', 'defend']);
  });
  it('"you may" can be turned down, and then costs and does nothing', () => {
    const t = table({ wardens: [HUSH, HUSH] }), dog = put(t.s, 0, 'camp', 'causeway-dog');
    t.play('pall-bearer', { place: 'camp' });
    const u = new Table(t.s);
    u.act({ type: 'choose', target: null });
    expect([u.s.stack.length, u.place(dog), u.s.players[0].hand.length]).toEqual([0, 'camp', 0]);
    t.act({ type: 'choose', target: at(dog) }).pass();
    expect([t.place(dog), t.s.players[0].hand.length]).toEqual([undefined, 2]);
  });
  it('the discarding player chooses, in private until it is done', () => {
    const t = table({ wardens: [HUSH, KILN] }), leech = put(t.s, 0, 'camp', 'marrow-leech'), a = give(t.s, 1, 'peat-ox'), b = give(t.s, 1, 'causeway-dog');
    t.move(0, leech).pass();
    expect(t.s.pending).toEqual({ kind: 'discard', seat: 1 });
    expect(() => t.act({ type: 'discard', card: 1 })).toThrow(/hand/);
    t.act({ type: 'discard', card: b });
    expect([t.s.players[1].hand.map((c) => c.uid), t.s.players[1].discard.map((c) => c.uid), t.s.active]).toEqual([[a], [b], 0]);
  });
  it('modes, several targets and divided damage', () => {
    const t = table(K), a = put(t.s, 1, 'camp', 'causeway-dog'), b = put(t.s, 1, 'camp', 'peat-ox');
    expect(() => t.play('break-the-handle', { targets: [at(a)] })).toThrow(/what it does/);
    expect(() => t.play('sparrow-bomb', { targets: [at(a), at(a)] })).toThrow(/different/);
    t.play('sparrow-bomb', { targets: [at(a), at(b)] }).pass();
    expect(t.s.pending).toMatchObject({ kind: 'split', total: 3 });
    expect(() => t.act({ type: 'split', amounts: [3, 1] })).toThrow(/exactly 3/);
    t.act({ type: 'split', amounts: [1, 2] }).pass();
    expect([t.u(a).damage, t.u(b).damage]).toEqual([1, 2]);
    t.play('break-the-handle', { mode: 1, targets: [at(a)] }).pass();
    expect(t.place(a)).toBeUndefined();
  });
  it('a card in your discard is chosen, not found', () => {
    const t = table({ wardens: [HUSH, KILN] });
    t.s.players[0].discard.push({ uid: 9001, def: 'causeway-dog' }, { uid: 9002, def: 'peat-ox' }, { uid: 9003, def: 'last-coal' });
    t.play('bier-crow', { place: 'camp' });
    expect(legalActions(viewFor(t.s, 0))).toHaveLength(2);
    t.act({ type: 'choose', target: { kind: 'card', uid: 9001 } }).pass();
    expect(t.s.players[0].hand.map((c) => c.uid)).toEqual([9001]);
  });
});

describe('tools', () => {
  it('fitting waits on the stack, can move a tool between units, and tools can be destroyed', () => {
    const t = table(K), a = put(t.s, 0, 'camp', 'causeway-dog'), b = put(t.s, 0, 'camp', 'peat-ox');
    t.play('good-thick-coat');
    const tool = t.s.players[0].tools[0].uid;
    t.act({ type: 'fit', tool, unit: a }).pass().act({ type: 'fit', tool, unit: b }).pass();
    expect([t.power(a), t.power(b)]).toEqual([2, 8]);
    expect(() => t.act({ type: 'fit', tool, unit: b })).toThrow(/already/);
    t.play('break-the-handle', { mode: 0, targets: [{ kind: 'tool', uid: tool }] }).pass();
    expect([t.power(b), t.s.players[0].discard.map((c) => c.uid).includes(tool)]).toEqual([7, true]);
  });
  it('snatch: an instant tool that fits itself; deft: arrives and fits for a glint less', () => {
    const t = table(K), dog = put(t.s, 0, 'camp', 'causeway-dog'), ox = put(t.s, 1, 0, 'tollgate-twins');
    t.move(0, dog).play('the-long-spoon');
    expect(t.s.pending).toMatchObject({ kind: 'target', seat: 0 });
    t.act({ type: 'choose', target: at(dog) }).settle();
    expect([t.power(dog), t.s.active]).toEqual([5, 1]); // 2 + 2 + charge; the other player acts next
    t.pass();
    expect([t.place(dog), t.place(ox)]).toEqual([0, undefined]);
    const u = table(K);
    u.play('red-tongs').play('road-tinker', { place: 'camp' });
    const tongs = u.s.players[0].tools[0].uid, n = u.s.players[0].wicks.length;
    u.act({ type: 'choose', target: { kind: 'tool', uid: tongs } }).pass();
    expect([u.s.players[0].camp[0].tools.map((x) => x.uid), u.s.players[0].wicks.length]).toEqual([[tongs], n]);
  });
});

describe('keywords', () => {
  it('omen looks at the top card, which only its owner sees', () => {
    const t = table(), top = t.s.players[0].deck[0];
    t.play('tide-reader', { place: 'camp' }).pass();
    expect(viewFor(t.s, 0).pending).toEqual({ kind: 'omen', seat: 0, card: top });
    expect(viewFor(t.s, 1).pending).toEqual({ kind: 'omen', seat: 0 });
    t.act({ type: 'answer', yes: true });
    expect([t.s.players[0].deck[0].uid === top.uid, t.s.players[0].deck.at(-1)]).toEqual([false, top]);
    expect(JSON.stringify(eventsFor(t.events, 1))).not.toContain(`"uid":${top.uid},`);
  });
  it('forage gives lore for taking and holding, and lore switches text on', () => {
    const t = table({ wardens: [MOSS, MOSS] }), oak = put(t.s, 0, 'camp', 'ring-oak');
    t.move(0, oak).pass();
    expect([t.s.players[0].lore, t.power(oak)]).toEqual([1, 4]);
    t.s.players[0].lore = 2;
    t.endTurn().endTurn();
    expect([t.s.players[0].lore, t.power(oak)]).toEqual([3, 6]);
  });
  it('echo does a rite twice with fresh choices', () => {
    const t = table({ wardens: [MOSS, MOSS] }), a = put(t.s, 0, 'camp', 'causeway-dog'), b = put(t.s, 0, 'camp', 'peat-ox');
    expect(() => t.play('taproot', { again: {} })).toThrow(/echo/);
    t.play('graft-upon-graft', { targets: [at(a)], again: { targets: [at(b)] } }).pass();
    expect([t.u(a).notch, t.u(b).notch, t.ready(0)]).toEqual([true, true, 8 - 3]);
  });
  it('ebb plays a rite from the discard, once', () => {
    const t = table(K), dog = put(t.s, 0, 'camp', 'causeway-dog');
    t.play('bank-the-fire', { targets: [at(dog)] }).pass();
    const card = t.s.players[0].discard[0].uid;
    t.act({ type: 'play', card, targets: [at(dog)] }).pass();
    expect([t.power(dog), t.s.players[0].discard.length, t.s.players[0].lost.map((c) => c.uid)]).toEqual([6, 0, [card]]);
    expect(() => t.act({ type: 'play', card, targets: [at(dog)] })).toThrow();
  });
  it('pounce joins your units at a cairn in the middle of a standoff, and counts as an attacker', () => {
    const t = table({ wardens: [HUSH, KILN] }), dog = put(t.s, 0, 'camp', 'causeway-dog'), foe = put(t.s, 1, 0, 'peat-ox');
    expect(() => t.play('marsh-pike', { place: 0 })).toThrow();
    t.move(0, dog);
    expect(() => t.play('marsh-pike', { place: 'camp' })).toThrow();
    t.s.players[0].hand = [];
    const pike = give(t.s, 0, 'the-hollow-piper');
    t.act({ type: 'play', card: pike, place: 0 }).act({ type: 'choose', target: at(foe) }).settle();
    expect([t.place(pike), t.s.standoff?.met, t.s.active, t.power(foe)]).toEqual([0, [dog, foe, pike], 1, 5]);
  });
  it('stirring lasts, once', () => {
    const t = table(K), imp = put(t.s, 0, 'camp', 'clinker-imp');
    t.act({ type: 'stir', unit: imp }).pass().endTurn();
    expect(t.power(imp)).toBe(4);
    t.endTurn();
    expect(() => t.act({ type: 'stir', unit: imp })).toThrow(/already/);
  });
  it('fleeting is a trigger that resolves before scoring', () => {
    const t = table();
    const dog = put(t.s, 0, 0, 'causeway-dog', { keywords: { fleeting: 1 } });
    t.endTurn().endTurn();
    expect([t.place(dog), t.light()]).toEqual([undefined, [0, 0]]);
  });
  it('a lost unit leaves the game without dying', () => {
    const t = table({ wardens: [HUSH, HUSH] }), moth = put(t.s, 1, 'camp', 'tallow-moth');
    t.play('strike-from-the-roll', { targets: [at(moth)] }).pass();
    expect([t.s.players[1].lost.map((c) => c.uid), t.s.players[1].discard, t.s.players[1].hand]).toEqual([[moth], [], []]);
  });
});

describe('clash timing', () => {
  it('Last Lights resolve after the blows, before the cairn changes hands', () => {
    const t = new Table(board({ wardens: [KILN, HUSH] })), ox = put(t.s, 0, 'camp', 'peat-ox');
    put(t.s, 1, 0, 'tallow-moth');
    t.move(0, ox).act({ type: 'pass' }).act({ type: 'pass' });
    expect([t.s.stack.map((i) => i.trigger), t.s.sites[0].holder, t.light()]).toEqual([['lastLight'], 1, [0, 0]]);
    t.pass();
    expect([t.s.sites[0].holder, t.light(), t.s.standoff]).toEqual([0, [1, 0], null]);
  });
});

describe('deck rules', () => {
  const d = STARTER_DECKS[TIDE], swap = (...ids: string[]) => validateDeck({ ...d, cards: [...d.cards, ...ids].slice(ids.length) });
  it("keepsakes: own warden's only, three in all; singular cards once; other companions may join by order", () => {
    const rest = d.cards.filter((c) => c !== 'last-ferry'), full = (...ids: string[]) => validateDeck({ ...d, cards: [...rest, ...ids] });
    expect(full('last-ferry', 'last-ferry', 'last-ferry').ok).toBe(true);
    expect(swap('graft-upon-graft')).toMatchObject({ ok: false, error: expect.stringContaining('another warden') });
    expect(swap('the-old-growth').ok).toBe(true);
    expect(swap('the-old-growth', 'the-old-growth')).toMatchObject({ ok: false, error: expect.stringContaining('singular') });
    expect(swap('old-burdock').ok).toBe(true);
    expect(validateDeck({ ...d, companion: 'old-burdock' }).ok).toBe(false);
  });
});

describe('fair play', () => {
  it('a unit played onto the stack cancels an earlier pass, so the other player may answer it', () => {
    const t = table(), ox = put(t.s, 0, 'camp', 'peat-ox');
    put(t.s, 1, 0, 'causeway-dog');
    t.play('bark-poultice', { targets: [at(ox)] }).act({ type: 'pass' });
    t.play('marsh-pike', { place: 0 }).act({ type: 'pass' });
    expect(t.s.stack.length).toBe(1);
    expect(t.s.active).toBe(0);
    expect(t.act({ type: 'pass' }).s.stack.length).toBe(0);
  });
  it('the same goes for a buried unit without an Arrive trigger', () => {
    const t = table(), ox = put(t.s, 0, 'camp', 'peat-ox'), keeper = t.s.nextUid++;
    put(t.s, 1, 0, 'causeway-dog');
    t.s.sites[0].buried = { seat: 1, card: { uid: keeper, def: 'lock-keeper' }, turn: 1 };
    t.play('bark-poultice', { targets: [at(ox)] }).act({ type: 'pass' }).act({ type: 'play', card: keeper }).act({ type: 'pass' });
    expect(t.s.stack.length).toBe(1);
    expect(t.s.active).toBe(0);
  });
  it('burying a card the opponent has seen does not tell them which one it is', () => {
    const t = table(), keeper = put(t.s, 0, 'camp', 'lock-keeper');
    put(t.s, 0, 0, 'peat-ox');
    t.play('slip-the-mooring', { targets: [at(keeper)] }).pass();
    t.events = [];
    t.act({ type: 'bury', card: keeper, site: 0, pay: 'tide' });
    const bury = (seat: 0 | 1) => eventsFor(t.events, seat).find((e) => e.t === 'bury');
    expect(bury(0)).toMatchObject({ uid: keeper });
    expect(bury(1)).toMatchObject({ uid: 0, site: 0 });
    expect(JSON.stringify([eventsFor(t.events, 1), viewFor(t.s, 1)])).not.toContain(`"uid":${keeper},`);
  });
});
