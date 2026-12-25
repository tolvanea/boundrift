import { describe, expect, it } from 'vitest';
import { CARD, CARDS } from '../src/shared/cards.ts';
import { STARTER_DECKS, validateDeck } from '../src/shared/decks.ts';
import { FX, SITE_FX, WARDEN_FX } from '../src/shared/effects.ts';
import { SITES } from '../src/shared/sites.ts';
import { WARDENS } from '../src/shared/wardens.ts';
import { at, cairn, HUSH, KILN, MOSS, put, table, TIDE } from './helpers.ts';

describe('content', () => {
  it('has unique ids, and text exactly where there is an effect', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    for (const c of CARDS) expect(!!FX[c.id], c.id).toBe(c.text !== '');
    for (const s of SITES) expect(SITE_FX[s.id], s.id).toBeDefined();
    for (const w of WARDENS) { expect(WARDEN_FX[w.id], w.id).toBeDefined(); expect(CARDS.filter((c) => c.companionOf === w.id)).toHaveLength(2); }
  });
  it('trigger words in the text match the triggers in code', () => {
    const words = { Arrive: 'arrive', 'Last Light': 'lastLight', Dawn: 'dawn', Dusk: 'dusk', Take: 'take', Hold: 'hold', Attack: 'attack', Defend: 'defend' } as const;
    for (const c of CARDS) for (const [word, name] of Object.entries(words)) expect(!!FX[c.id]?.on?.[name], `${c.id} ${word}`).toBe(c.text.includes(`${word}:`));
  });
  it('wayfarers cost no marks', () => { for (const c of CARDS) if (c.order === 'wayfarer') expect(c.marks).toBe(0); });
});

describe('decks', () => {
  const ok = STARTER_DECKS[0];
  it('starter decks are legal', () => { for (const d of STARTER_DECKS) expect(validateDeck(d)).toMatchObject({ ok: true }); });
  it('rejects broken decks', () => {
    const bad: unknown[] = [null, [], {}, { ...ok, warden: '__proto__' }, { ...ok, companion: 'old-burdock' }, { ...ok, cards: ok.cards.slice(1) }, { ...ok, cards: [...ok.cards.slice(1), 'lichen-toad'] },
      { ...ok, cards: [...ok.cards, 'stray-ember'] }, { ...ok, cards: [...ok.cards, 'capling'] }, { ...ok, wicks: { kiln: 11 } }, { ...ok, wicks: { kiln: 6, moss: 6 } }, { ...ok, wicks: { kiln: 12.5 } },
      { ...ok, sites: ['ash-pit', 'ash-pit', 'moth-gate'] }, { ...ok, sites: ['ash-pit'] }, { ...ok, cards: { length: 39 } }];
    for (const d of bad) expect(validateDeck(d), JSON.stringify(d)?.slice(0, 80)).toMatchObject({ ok: false });
  });
});

describe('card effects', () => {
  it('kiln', () => {
    const t = table({ wardens: [KILN, HUSH] }), sister = put(t.s, 0, 'camp', 'anvil-sister'), dog = put(t.s, 0, 'camp', 'tollgate-twins'), foe = put(t.s, 1, 0, 'peat-ox');
    t.move(0, sister, dog).act({ type: 'pass' }).act({ type: 'pass' });
    expect([t.power(sister), t.power(dog)]).toEqual([4, 4]);
    t.play('smoke-them-out', { targets: [cairn(0)] }).settle();
    expect([sister, dog, foe].map((u) => t.u(u).damage)).toEqual([2, 2, 2]);
    expect(t.s.players[0].hand).toHaveLength(1); // Well Fired, once
  });
  it('kindling-wren burns a chosen enemy as it dies', () => {
    const t = table({ wardens: [HUSH, HUSH] }), wren = put(t.s, 0, 'camp', 'kindling-wren'), foe = put(t.s, 1, 'camp', 'lamp-oil-seller');
    t.play('pinch-the-wick', { targets: [at(wren)] }).pass();
    if (t.s.pending) t.act({ type: 'choose', target: at(foe) });
    t.pass();
    expect([t.place(wren), t.place(foe), t.s.players[0].hand.length, t.s.players[0].embers]).toEqual([undefined, undefined, 2, 1]);
  });
  it('moss', () => {
    const t = table({ wardens: [MOSS, HUSH], wicks: 12 }), a = put(t.s, 0, 0, 'causeway-dog');
    t.play('bracken-ram', { place: 0 }).pass();
    expect(t.u(a).notch).toBe(true);
    const n = t.s.players[0].wicks.length;
    t.play('spore-gatherer', { place: 'camp' }).pass();
    expect(t.s.players[0].camp.map((u) => u.def)).toEqual(['spore-gatherer', 'capling']);
    t.play('taproot').pass();
    expect([t.s.players[0].wicks.length, t.s.players[0].hand.length]).toEqual([n + 1, 1]);
  });
  it('tide', () => {
    const t = table({ wardens: [TIDE, KILN] }), otter = put(t.s, 0, 'camp', 'reed-otter'), ox = put(t.s, 1, 0, 'peat-ox'), dog = put(t.s, 1, 0, 'causeway-dog');
    t.play('undertow-eel', { place: 'camp' });
    expect(() => t.act({ type: 'choose', target: at(ox) })).toThrow(/legal/);
    t.act({ type: 'choose', target: at(dog) }).pass();
    expect(t.s.players[1].hand.map((c) => c.uid)).toEqual([dog]);
    t.move(1, otter).pass();
    t.act({ type: 'power', targets: [at(otter)] }).pass();
    expect([t.place(otter), t.u(otter).spent, t.s.sites[1].holder]).toEqual(['camp', false, null]);
  });
  it('hush', () => {
    const t = table({ wardens: [HUSH, KILN] }), trimmer = put(t.s, 0, 'camp', 'wick-trimmer'), moth = put(t.s, 0, 'camp', 'tallow-moth');
    t.play('pinch-the-wick', { targets: [at(moth)] }).pass();
    expect([t.u(trimmer).notch, t.s.players[0].hand.length]).toEqual([true, 3]);
    t.play('fen-bellringer', { place: 'camp' });
    expect(t.s.players[0].camp.at(-1)!.notch).toBe(true); // chorus
    const crow = table({ wardens: [HUSH, KILN] });
    crow.s.players[0].discard.push({ uid: 9001, def: 'causeway-dog' });
    crow.play('call-them-home', { targets: [{ kind: 'card', uid: 9001 }] }).pass();
    expect(crow.s.players[0].camp.map((u) => [u.uid, u.spent])).toEqual([[9001, true]]);
  });
  it('cairns', () => {
    const t = table({ sites: ['whistling-arch', 'ash-pit'], wardens: [KILN, KILN] }), dog = put(t.s, 0, 'camp', 'peat-ox'), foe = put(t.s, 1, 1, 'reed-otter');
    t.move(1, dog).settle();
    expect([t.place(foe), t.u(dog).damage]).toEqual([undefined, 1]);
    expect(CARD['peat-ox'].power).toBe(7);
  });
});
