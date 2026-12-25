import { describe, expect, it } from 'vitest';
import { Game } from '../src/shared/core.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame, defaultAction, eventsFor, forfeit, GameError, legalActions, viewFor } from '../src/shared/engine.ts';
import { at, give, HUSH, KILN, MOSS, put, table } from './helpers.ts';

const newGame = (seed = 1, first?: 0 | 1) => createGame({ seed, first, players: [{ name: 'A', deck: STARTER_DECKS[0] }, { name: 'B', deck: STARTER_DECKS[1] }] });
const keep = { type: 'mulligan' as const, cards: [] };

describe('setup', () => {
  it('deals four cards and one cairn from each deck, the same for the same seed', () => {
    const a = newGame(5);
    expect(a).toEqual(newGame(5));
    expect(a.state.players.map((p) => [p.hand.length, p.deck.length, p.wickDeck.length])).toEqual([[4, 35, 12], [4, 35, 12]]);
    a.state.sites.forEach((x, i) => expect(STARTER_DECKS[i].sites).toContain(x.def));
  });
  it('swaps at most two cards, and the second player kindles one more on their first turn', () => {
    const { state } = newGame(3, 0), hand = state.players[0].hand.map((c) => c.uid);
    expect(() => applyAction(state, 0, { type: 'mulligan', cards: hand.slice(0, 3) })).toThrow(GameError);
    let s = applyAction(state, 0, { type: 'mulligan', cards: hand.slice(0, 2) }).state;
    s = applyAction(s, 1, keep).state;
    expect([s.turn, s.active, s.players[0].wicks.length, s.players[0].hand.length]).toEqual([1, 0, 2, 5]);
    s = applyAction(s, 0, { type: 'endTurn' }).state;
    expect([s.turn, s.active, s.players[1].wicks.length, s.players[1].hand.length]).toEqual([2, 1, 3, 5]);
    s = applyAction(applyAction(s, 1, { type: 'endTurn' }).state, 0, { type: 'endTurn' }).state;
    expect([s.players[0].wicks.length, s.players[1].wicks.length]).toEqual([4, 5]);
  });
});

describe('paying', () => {
  it('spends wicks for embers and returns them for glints; one wick can do both', () => {
    const t = table({ wardens: [KILN, KILN] }).wicks(0, 'kiln', 'kiln', 'tide', 'tide');
    const dog = put(t.s, 1, 0, 'peat-ox'), deck = t.s.players[0].wickDeck.length;
    t.play('open-the-kiln', { targets: [at(dog)] }); // 3 embers, 1 Fury Power
    expect([t.ready(0), t.s.players[0].wicks.length, t.s.players[0].wickDeck.length]).toEqual([1, 3, deck + 1]);
  });
  it('needs glints of the right order', () => {
    const t = table({ wardens: [KILN, KILN] }).wicks(0, 'tide', 'tide', 'tide', 'tide');
    const dog = put(t.s, 1, 0, 'peat-ox');
    expect(() => t.play('open-the-kiln', { targets: [at(dog)] })).toThrow(/pay/);
  });
  it('mixes either accepted domain when paying a multi-domain card', () => {
    const t = table({ wardens: [KILN, KILN] }).wicks(0, 'kiln', 'tide', 'tide', 'hush', 'hush', 'hush', 'hush', 'hush');
    const dog = put(t.s, 1, 0, 'peat-ox'), deck = t.s.players[0].wickDeck.length;
    t.play('the-long-spoon', { targets: Array.from({ length: 6 }, () => at(dog)) }); // 7 embers, 3 Fury or Mind Power
    expect([t.ready(0), t.s.players[0].wicks.length]).toEqual([1, 5]);
    expect(t.s.players[0].wickDeck.slice(deck).map((w) => w.order).sort()).toEqual(['kiln', 'tide', 'tide']);
  });
  it('loses unspent embers at the end of the turn', () => {
    const t = table();
    t.act({ type: 'wick', wick: t.s.players[0].wicks[0].uid, give: 'ember' });
    expect(t.s.players[0].embers).toBe(1);
    t.endTurn();
    expect(t.s.players[0].embers).toBe(0);
  });
});

describe('arriving and moving', () => {
  it('units arrive spent, at camp or a held cairn; eager costs more and arrives ready', () => {
    const t = table({ wardens: [KILN, KILN] });
    expect(() => t.play('causeway-dog', { place: 0 })).toThrow(/hold/);
    t.play('causeway-dog', { place: 'camp' });
    const dog = t.s.players[0].camp[0].uid;
    expect(() => t.move(0, dog)).toThrow(/spent/);
    const before = t.s.players[0].wicks.length;
    t.play('slag-boar', { place: 'camp', eager: true });
    expect([t.s.players[0].camp[1].spent, t.s.players[0].wicks.length]).toEqual([false, before - 1]);
  });
  it('moving spends; cairn to cairn needs roam; several may go together', () => {
    const t = table(), a = put(t.s, 0, 'camp', 'peat-ox'), b = put(t.s, 0, 'camp', 'causeway-dog');
    t.move(0, a, b).pass();
    expect([t.place(a), t.place(b), t.u(a).spent]).toEqual([0, 0, true]);
    const ox = put(t.s, 0, 0, 'peat-ox'), otter = put(t.s, 0, 0, 'reed-otter');
    expect(() => t.move(1, ox)).toThrow(/roam/);
    t.s.players[0].lore = 3; // Gustwalker gains Ganking at level 3.
    t.move(1, otter).pass();
    expect(t.s.sites[1].holder).toBe(0);
  });
});

describe('the stack', () => {
  it('resolves newest first, after both pass; plain cards cannot answer', () => {
    const t = table({ wardens: [KILN, KILN] }), dog = put(t.s, 1, 0, 'causeway-dog');
    t.play('stray-ember', { targets: [at(dog)] });
    expect([t.s.stack.length, t.s.active]).toEqual([1, 0]);
    t.act({ type: 'pass' });
    expect(() => t.play('last-coal', { targets: [at(dog)] })).toThrow(/instant/);
    t.play('bark-poultice', { targets: [at(dog)] });
    t.act({ type: 'pass' }).act({ type: 'pass' });
    expect(t.power(dog)).toBe(4);
    t.pass();
    expect([t.place(dog), t.u(dog).damage]).toEqual([0, 3]);
  });
  it('a stopped rite does nothing; an effect whose target is gone fizzles', () => {
    const t = table({ wardens: [KILN, KILN] }), dog = put(t.s, 1, 0, 'causeway-dog');
    t.play('stray-ember', { targets: [at(dog)] });
    new Game(t.s).stopItem(t.s.stack[0].id);
    expect([t.place(dog), t.u(dog).damage, t.s.players[0].discard.length]).toEqual([0, 0, 1]);

    const u = table({ wardens: [KILN, KILN] }), bounced = put(u.s, 1, 0, 'causeway-dog');
    u.play('stray-ember', { targets: [at(bounced)] }).act({ type: 'pass' });
    u.play('slip-the-mooring', { targets: [at(bounced)] }).pass();
    expect(u.place(bounced)).toBeUndefined();
    expect(u.s.players[1].hand.map((c) => c.uid)).toContain(bounced);
    expect(u.s.players.map((p) => p.discard.length)).toEqual([1, 1]);
  });
  it('asks for an Arrive target, and wary makes enemies pay for it', () => {
    const t = table({ wardens: [KILN, KILN] }), a = put(t.s, 1, 'camp', 'twice-fired-urn'), b = put(t.s, 1, 'camp', 'peat-ox');
    t.play('bellows-hand', { place: 'camp' });
    expect(t.s.pending).toMatchObject({ kind: 'target', seat: 0 });
    const n = t.s.players[0].wicks.length;
    t.act({ type: 'choose', target: at(a) }).pass();
    expect([t.power(a), t.power(b), t.s.players[0].wicks.length]).toEqual([4, 10, n - 1]);
  });
});

describe('standoffs and clashes', () => {
  it('taking an empty cairn gives 1 light after both pass', () => {
    const t = table({ wardens: [KILN, KILN] }), dog = put(t.s, 0, 'camp', 'causeway-dog');
    t.move(0, dog);
    expect(t.s.standoff).toMatchObject({ site: 0, mover: 0, focus: 0 });
    expect(() => t.play('causeway-dog', { place: 'camp' })).toThrow(/standoff/);
    t.pass();
    expect([t.light(), t.s.sites[0].holder]).toEqual([[1, 0], 0]);
  });
  it('both sides strike at once and survivors heal; attackers go home if a defender stands', () => {
    const t = table(), ox = put(t.s, 0, 'camp', 'peat-ox'), twins = put(t.s, 1, 0, 'tollgate-twins');
    t.move(0, ox).pass();
    expect([t.place(ox), t.place(twins), t.u(ox).damage, t.light()]).toEqual([0, undefined, 0, [1, 0]]);
    const u = table(), dog = put(u.s, 0, 'camp', 'tollgate-twins'), big = put(u.s, 1, 0, 'peat-ox', { dazed: true });
    u.move(0, dog).pass();
    expect([u.place(dog), u.place(big), u.u(big).damage, u.light(), u.s.sites[0].holder]).toEqual(['camp', 0, 0, [0, 0], 1]);
  });
  it('when all fall, nobody holds the cairn', () => {
    const t = table({ wardens: [KILN, KILN] }), a = put(t.s, 0, 'camp', 'tollgate-twins'), b = put(t.s, 1, 0, 'tollgate-twins');
    t.move(0, a).pass();
    expect([t.place(a), t.place(b), t.s.sites[0].holder, t.light()]).toEqual([undefined, undefined, null, [0, 0]]);
  });
  it('charge counts attacking, brace counts defending', () => {
    const t = table({ wardens: [KILN, KILN] }), hound = put(t.s, 0, 'camp', 'the-sexton-crow'), toad = put(t.s, 1, 0, 'thorn-hedge'); // 4+2 against 1+2
    expect([t.power(hound), t.power(toad)]).toEqual([4, 1]);
    t.move(0, hound);
    expect([t.power(hound), t.power(toad)]).toEqual([6, 3]);
    t.pass();
    expect([t.place(hound), t.place(toad)]).toEqual([0, undefined]);
  });
  it('the striker divides damage: guard first, lag last, one felled before the next', () => {
    const t = table({ wardens: [KILN, KILN] }), ox = put(t.s, 0, 'camp', 'peat-ox'); // 10
    const guard = put(t.s, 1, 0, 'tollgate-twins'), dog = put(t.s, 1, 0, 'causeway-dog'), mason = put(t.s, 1, 0, 'peat-ox', { dazed: true }), lag = put(t.s, 1, 0, 'bracken-ram');
    t.move(0, ox).pass();
    expect(t.s.pending).toMatchObject({ kind: 'assign', seat: 0, total: 10 });
    expect(() => t.act({ type: 'assign', order: [dog, guard, mason, lag] })).toThrow(/guard/);
    expect(() => t.act({ type: 'assign', order: [guard, lag, dog, mason] })).toThrow(/lag/);
    t.act({ type: 'assign', order: [guard, dog, mason, lag] }).pass();
    expect([guard, dog, mason, lag].map((u) => t.place(u))).toEqual([undefined, undefined, 0, 0]);
  });
  it('quick cards work in a standoff, and the other player acts next', () => {
    const t = table({ wardens: [KILN, HUSH] }), dog = put(t.s, 0, 'camp', 'causeway-dog'), twins = put(t.s, 1, 0, 'tollgate-twins');
    t.move(0, dog).play('last-coal', { targets: [at(dog)] }).act({ type: 'pass' }).act({ type: 'pass' });
    expect([t.s.stack.length, t.s.active, t.power(dog)]).toEqual([0, 1, 5]);
    t.play('rain-all-week', { targets: [at(dog)] }).pass();
    expect(t.place(twins)).toBe(0);
  });
});

describe('light', () => {
  it('holding pays at dawn, once per cairn and turn', () => {
    const t = table();
    put(t.s, 0, 0, 'peat-ox'); put(t.s, 0, 1, 'peat-ox');
    t.endTurn();
    expect(t.light()).toEqual([0, 0]);
    t.endTurn();
    expect(t.light()).toEqual([2, 0]);
  });
  it('the last light cannot come from one take: draw instead; scoring both cairns or holding wins', () => {
    const t = table(), dog = put(t.s, 0, 'camp', 'causeway-dog'), otter = put(t.s, 0, 'camp', 'causeway-dog');
    t.s.players[0].light = 7;
    t.move(0, dog).pass();
    expect([t.light()[0], t.s.players[0].hand.length, t.s.phase]).toEqual([7, 1, 'day']);
    t.move(1, otter).pass();
    expect(t.s).toMatchObject({ phase: 'over', winner: 0, endReason: 'light' });
    const u = table();
    put(u.s, 1, 0, 'peat-ox'); u.s.players[1].light = 7;
    expect(u.endTurn().s).toMatchObject({ phase: 'over', winner: 1 });
  });
  it('an empty deck shuffles the discard in and gives the opponent 1 light', () => {
    const t = table(), p = t.s.players[1];
    p.discard = p.deck; p.deck = [];
    t.endTurn();
    expect([t.light(), t.s.players[1].hand.length, t.s.players[1].discard.length]).toEqual([[1, 0], 1, 0]);
  });
});

describe('end of turn, buried cards, tools', () => {
  it('damage heals and turn effects end', () => {
    const t = table(), ox = put(t.s, 1, 'camp', 'peat-ox', { damage: 3, tempPower: 2, dazed: true });
    t.endTurn();
    expect(t.u(ox)).toMatchObject({ damage: 0, tempPower: 0, dazed: false });
  });
  it('a buried card is free and instant from the next turn, only there, and is lost with the cairn', () => {
    const t = table({ wardens: [HUSH, HUSH] });
    put(t.s, 0, 0, 'peat-ox');
    const card = give(t.s, 0, 'masked-mourner');
    t.act({ type: 'bury', card, site: 0, pay: 'hush' });
    expect(viewFor(t.s, 1).sites[0].buried).toEqual({ seat: 0, card: null, turn: 3 });
    expect(JSON.stringify(eventsFor(t.events, 1))).not.toContain('masked-mourner');
    expect(() => t.act({ type: 'play', card, place: 0 })).toThrow(/next turn/);
    t.endTurn();
    const foe = put(t.s, 1, 'camp', 'causeway-dog');
    t.move(0, foe).act({ type: 'pass' });
    const ready = t.ready(0);
    t.act({ type: 'play', card, place: 0 });
    expect([t.place(card), t.ready(0)]).toEqual([0, ready]);
    const u = table({ wardens: [HUSH, HUSH] }), dog = put(u.s, 0, 0, 'causeway-dog'), lost = give(u.s, 0, 'masked-mourner');
    u.act({ type: 'bury', card: lost, site: 0, pay: 'hush' }).move('camp', dog).pass();
    expect([u.s.sites[0].buried, u.s.sites[0].holder, u.s.players[0].discard.map((c) => c.uid)]).toEqual([null, null, [lost]]);
  });
  it('a fitted tool adds power and comes home when the unit falls', () => {
    const t = table({ wardens: [KILN, KILN] }), dog = put(t.s, 0, 0, 'walking-milestone');
    t.play('red-tongs');
    const tool = t.s.players[0].tools[0].uid;
    t.act({ type: 'fit', tool, unit: dog });
    expect([t.s.stack.length, t.power(dog)]).toEqual([1, 4]); // it can be answered
    t.pass();
    expect(t.power(dog)).toBe(5);
    t.play('stray-ember', { targets: [at(dog)] }).pass().play('stray-ember', { targets: [at(dog)] }).pass();
    expect([t.place(dog), t.s.players[0].tools.map((x) => x.uid)]).toEqual([undefined, [tool]]);
  });
});

describe('who may do what', () => {
  it('concede works at any time; then nothing is legal; time running out always has an answer', () => {
    const over = applyAction(newGame().state, 1, { type: 'concede' }).state;
    expect(over).toMatchObject({ phase: 'over', winner: 0, endReason: 'concede' });
    expect(legalActions(viewFor(over, 0))).toEqual([]);
    expect(() => forfeit(over, 0, 'timeout')).toThrow(GameError);
    const t = table();
    expect(() => t.act({ type: 'endTurn' }, 1)).toThrow(/not your turn/);
    expect(defaultAction(t.s, 0)).toEqual({ type: 'endTurn' });
  });
  it('views hide the foe hand, both decks, the wick deck and the rng', () => {
    const { state, events } = newGame(9, 0), v = viewFor(state, 0), text = JSON.stringify(v);
    for (const c of [...state.players[1].hand, ...state.players[1].deck, ...state.players[0].deck, ...state.players[0].wickDeck]) expect(text).not.toContain(`"uid":${c.uid},`);
    for (const k of ['rng', 'nextUid', 'players']) expect(Object.keys(v)).not.toContain(k);
    for (const k of ['hand', 'deck', 'wickDeck']) expect(Object.keys(v.foe)).not.toContain(k);
    expect(eventsFor(events, 0).filter((e) => e.t === 'draw' && e.seat === 1).every((e) => e.t === 'draw' && e.card === null)).toBe(true);
  });
  it('wardens: Lee Sin’s Buff notches and exhausts the legend', () => {
    const t = table({ wardens: [MOSS, MOSS] }), dog = put(t.s, 0, 0, 'causeway-dog');
    t.act({ type: 'power', targets: [at(dog)] }).pass();
    expect(t.power(dog)).toBe(3);
    expect(() => t.act({ type: 'power', targets: [at(dog)] })).toThrow(/exhausted/);
  });
});
