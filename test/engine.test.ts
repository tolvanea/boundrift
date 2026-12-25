import { describe, expect, it } from 'vitest';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame, effectivePower, eventsFor, forecastSite, forfeit, GameError, legalActions, lightValue, viewFor } from '../src/shared/engine.ts';
import { RULES } from '../src/shared/rules.ts';
import { at, give, HUSH, KILN, MOSS, put, siteOf, table, TIDE } from './helpers.ts';

const newGame = (seed = 1, first?: 0 | 1) => createGame({ seed, first, players: [{ name: 'A', deck: STARTER_DECKS[0] }, { name: 'B', deck: STARTER_DECKS[1] }] });
const uids = (l: { uid: number }[]) => l.map((c) => c.uid).sort((a, b) => a - b);

describe('setup and mulligan', () => {
  it('deals five cards and three different sites, the same for the same seed', () => {
    const a = newGame(5), b = newGame(5);
    expect(a).toEqual(b);
    expect(newGame(6).state).not.toEqual(a.state);
    expect(a.state.players.map((p) => p.hand.length)).toEqual([5, 5]);
    expect(new Set(a.state.sites.map((s) => s.def)).size).toBe(3);
    expect(newGame(5, 1).state.first).toBe(1);
  });
  it('replaces chosen cards once, in any seat order, then starts round 1', () => {
    const { state } = newGame(3, 0);
    const all = uids([...state.players[1].hand, ...state.players[1].deck]);
    const swap = state.players[1].hand.slice(0, 3).map((c) => c.uid);
    const one = applyAction(state, 1, { type: 'mulligan', cards: swap }).state;
    expect(one.players[1].hand).toHaveLength(5);
    expect(one.players[1].hand.some((c) => swap.includes(c.uid))).toBe(false);
    expect(uids([...one.players[1].hand, ...one.players[1].deck])).toEqual(all);
    expect(() => applyAction(one, 1, { type: 'mulligan', cards: [] })).toThrow(GameError);
    expect(() => applyAction(one, 0, { type: 'pass' })).toThrow(GameError);
    const two = applyAction(one, 0, { type: 'mulligan', cards: [] }).state;
    expect([two.phase, two.round, two.active]).toEqual(['action', 1, 0]);
    expect(two.players.map((p) => p.hand.length)).toEqual([7, 7]);
    expect(two.players.map((p) => p.embers)).toEqual([1 + RULES.emberBase, 1 + RULES.emberBase + RULES.secondPlayerEmbers]);
  });
});

describe('the day', () => {
  it('alternates single actions; a pass does not lock you out; two in a row end the day', () => {
    const t = table();
    t.act({ type: 'pass' });
    expect([t.s.active, t.s.passes]).toEqual([1, 1]);
    t.play('causeway-dog', { site: 0 });
    expect([t.s.active, t.s.passes]).toEqual([0, 0]);
    t.play('causeway-dog', { site: 0 }).endDay();
    expect([t.s.round, t.s.first, t.s.active]).toEqual([2, 1, 1]);
  });
  it('carries at most two embers and grows income up to the cap', () => {
    const t = table({ embers: 5 });
    t.s.players[1].embers = 1;
    t.endDay();
    expect(t.s.players.map((p) => p.embers)).toEqual([2 + 2 + RULES.emberBase, 1 + 2 + RULES.emberBase]);
    const late = table({ round: 9, embers: 0 }).endDay();
    expect(late.s.players[0].embers).toBe(RULES.emberMax);
  });
  it('draws two, burns above nine, and does not punish an empty deck', () => {
    const t = table();
    for (let i = 0; i < 8; i++) give(t.s, 0, 'causeway-dog');
    t.s.players[1].deck = [];
    t.endDay();
    expect(t.s.players[0].hand).toHaveLength(9);
    expect(t.s.players[0].discard).toHaveLength(1);
    expect(t.events.filter((e) => e.t === 'burn')).toHaveLength(1);
    expect(t.s.players[1].hand).toHaveLength(0);
  });
  it('moves cost an ember, once a round, not on arrival; swift ignores cost and arrival', () => {
    const t = table({ wardens: [KILN, KILN] }), dog = put(t.s, 0, 0, 'causeway-dog');
    t.act({ type: 'move', unit: dog, to: 2 });
    expect(siteOf(t.s, dog)).toBe(2);
    expect(t.s.players[0].embers).toBe(19);
    t.act({ type: 'pass' });
    expect(() => t.act({ type: 'move', unit: dog, to: 1 })).toThrow(/already moved/);
    t.play('lamp-oil-seller', { site: 0 }).act({ type: 'pass' });
    const seller = t.s.sites[0].units[0][0].uid;
    expect(() => t.act({ type: 'move', unit: seller, to: 1 })).toThrow(/arrived/);
    t.play('reed-otter', { site: 0 }).act({ type: 'pass' });
    const before = t.s.players[0].embers;
    t.act({ type: 'move', unit: t.s.sites[0].units[0][1].uid, to: 1 });
    expect(t.s.players[0].embers).toBe(before);
    t.act({ type: 'pass' });
    expect(() => t.act({ type: 'move', unit: t.s.sites[1].units[0][0].uid, to: 2 })).toThrow(GameError);
  });
  it('allows four units per side and site', () => {
    const t = table();
    for (let i = 0; i < 4; i++) put(t.s, 0, 0, 'causeway-dog');
    const extra = put(t.s, 0, 1, 'causeway-dog');
    expect(() => t.play('causeway-dog', { site: 0 })).toThrow(/full/);
    expect(() => t.act({ type: 'move', unit: extra, to: 0 })).toThrow(/full/);
  });
  it('allows the warden power once a round', () => {
    const t = table({ wardens: [MOSS, MOSS] }), dog = put(t.s, 0, 0, 'causeway-dog');
    t.act({ type: 'power', target: at(dog) }).act({ type: 'pass' });
    expect(() => t.act({ type: 'power', target: at(dog) })).toThrow(/spent/);
    t.endDay();
    expect(t.s.players[0].powerUsed).toBe(false);
  });
});

describe('clash and keywords', () => {
  it('strikes at once and spills excess on to the next in line', () => {
    const t = table(), ox = put(t.s, 0, 0, 'peat-ox'); // 7 power
    const a = put(t.s, 1, 0, 'causeway-dog'), b = put(t.s, 1, 0, 'tollgate-twins', { keywords: [] }); // 3 and 6 health
    const full = t.u(ox).health;
    t.endDay();
    expect(t.gone(a)).toBe(true);
    expect(t.u(b).health).toBe(6 - (7 - 3));
    expect(t.u(ox).health).toBe(full - 3 - 2); // the fallen dog still struck
  });
  it('guard is struck first; pierce ignores it and starts at the back', () => {
    const t = table();
    put(t.s, 0, 0, 'causeway-dog');
    const front = put(t.s, 1, 0, 'causeway-dog', { power: 0 }), guard = put(t.s, 1, 0, 'tollgate-twins', { power: 0 });
    put(t.s, 0, 1, 'long-stick-drover');
    const guard2 = put(t.s, 1, 1, 'tollgate-twins', { power: 0 }), back = put(t.s, 1, 1, 'tollgate-twins', { power: 0, keywords: [] });
    t.endDay();
    expect([t.u(front).health, t.u(guard).health]).toEqual([3, 3]);
    expect([t.u(guard2).health, t.u(back).health]).toEqual([6, 3]);
  });
  it('ward prevents one whole strike', () => {
    const t = table(), stone = put(t.s, 0, 0, 'causeway-dog', { keywords: ['ward'] });
    put(t.s, 1, 0, 'peat-ox'); put(t.s, 1, 0, 'reed-raft', { keywords: [] }); // 7, then 1
    t.endDay();
    expect(t.u(stone).health).toBe(2);
    expect(t.u(stone).wardUp).toBe(false);
    expect(t.u(stone).keywords).not.toContain('ward');
  });
  it('regrow heals fully at dawn, other damage stays', () => {
    const t = table(), toad = put(t.s, 0, 0, 'lichen-toad', { health: 1 }), dog = put(t.s, 0, 1, 'causeway-dog', { health: 1 });
    t.endDay();
    expect([t.u(toad).health, t.u(dog).health]).toEqual([4, 1]);
  });
  it('temporary power ends with the round and never makes power negative', () => {
    const t = table(), dog = put(t.s, 0, 0, 'causeway-dog', { tempPower: -9 });
    expect(effectivePower(t.u(dog))).toBe(0);
    t.endDay();
    expect(t.u(dog).tempPower).toBe(0);
    expect(t.s.players[0].light).toBe(0);
  });
});

describe('light and victory', () => {
  it('pays 1, 2, 3 by round to whoever has more power left, nothing on ties', () => {
    expect([1, 3, 4, 6, 7, 10].map(lightValue)).toEqual([1, 1, 2, 2, 3, 3]);
    const t = table({ round: 4 });
    put(t.s, 0, 0, 'peat-ox'); put(t.s, 1, 1, 'causeway-dog');
    put(t.s, 0, 2, 'tollgate-twins'); put(t.s, 1, 2, 'tollgate-twins');
    t.endDay();
    expect(t.s.players.map((p) => p.light)).toEqual([2, 2]);
  });
  it('ends at 15 light, plays on when level, higher light wins when both arrive', () => {
    const near = (a: number, b: number) => {
      const t = table({ round: 5 });
      t.s.players[0].light = a; t.s.players[1].light = b;
      put(t.s, 0, 0, 'peat-ox'); put(t.s, 1, 1, 'peat-ox');
      return t.endDay().s;
    };
    expect(near(13, 5)).toMatchObject({ phase: 'over', winner: 0, endReason: 'light' });
    expect(near(13, 14)).toMatchObject({ phase: 'over', winner: 1 });
    expect(near(14, 14)).toMatchObject({ phase: 'action', winner: null });
  });
  it('after round 10 the higher light wins and equal light is a draw', () => {
    const t = table({ round: 10 });
    expect(table({ round: 10 }).endDay().s).toMatchObject({ winner: 'draw', endReason: 'rounds' });
    t.s.players[1].light = 1;
    expect(t.endDay().s).toMatchObject({ winner: 1, endReason: 'rounds' });
  });
  it('concede works out of turn and in the mulligan; forfeit by timeout too; then nothing is legal', () => {
    const over = applyAction(newGame().state, 1, { type: 'concede' });
    expect(over.state).toMatchObject({ phase: 'over', winner: 0, endReason: 'concede' });
    expect(forfeit(table().s, 0, 'timeout').state).toMatchObject({ winner: 1, endReason: 'timeout' });
    expect(() => applyAction(over.state, 0, { type: 'concede' })).toThrow(GameError);
    expect(() => forfeit(over.state, 0, 'timeout')).toThrow(GameError);
    expect(legalActions(viewFor(over.state, 0))).toEqual([]);
  });
});

describe('hidden information', () => {
  it('views and events carry no foe hand, no deck and no rng', () => {
    const { state, events } = newGame(9, 0);
    const v = viewFor(state, 0), text = JSON.stringify(v);
    const secret = [...state.players[1].hand, ...state.players[1].deck, ...state.players[0].deck];
    for (const c of secret) expect(text).not.toContain(`"uid":${c.uid},`);
    expect(Object.keys(v)).not.toContain('rng');
    expect(Object.keys(v)).not.toContain('nextUid');
    expect(Object.keys(v.foe).sort()).toEqual(['deckCount', 'discard', 'embers', 'handCount', 'light', 'mulliganed', 'name', 'powerUsed', 'warden']);
    const seen = eventsFor(events, 0).filter((e) => e.t === 'draw');
    expect(seen.filter((e) => e.seat === 0).every((e) => e.card)).toBe(true);
    expect(seen.filter((e) => e.seat === 1).every((e) => e.card === null)).toBe(true);
    v.sites[0].units[0].push(null as never);
    expect(state.sites[0].units[0]).toHaveLength(0);
  });
  it('a unit returning to hand is public, a card drawn by an effect is not', () => {
    const t = table({ wardens: [TIDE, HUSH] }), dog = put(t.s, 0, 0, 'causeway-dog');
    t.play('slip-the-mooring', { target: at(dog) });
    const seen = eventsFor(t.events, 1);
    expect(seen).toContainEqual({ t: 'bounce', uid: dog, def: 'causeway-dog', seat: 0 });
    expect(seen).toContainEqual({ t: 'draw', seat: 0, card: null });
  });
});

describe('forecast', () => {
  it('matches what really happens at dusk', () => {
    const t = table({ sites: ['whistling-arch', 'ash-pit', 'crooked-beacon'], wardens: [KILN, HUSH] });
    put(t.s, 0, 0, 'slag-boar'); put(t.s, 1, 0, 'fen-bellringer'); put(t.s, 1, 0, 'tallow-moth');
    put(t.s, 0, 1, 'crackle-hound'); put(t.s, 1, 1, 'marrow-leech');
    const v = viewFor(t.s, 0), f = ([0, 1, 2] as const).map((i) => forecastSite(v, i));
    t.endDay();
    f.forEach((x, i) => {
      expect(x.mineLeft).toEqual(t.s.sites[i].units[0].map((u) => u.uid));
      expect(x.foeLeft).toEqual(t.s.sites[i].units[1].map((u) => u.uid));
    });
  });
});
