import { describe, expect, it } from 'vitest';
import { CARD, CARDS } from '../src/shared/cards.ts';
import { legalOrdersFor, STARTER_DECKS, validateDeck } from '../src/shared/decks.ts';
import { FX, SITE_FX, WARDEN_FX } from '../src/shared/effects.ts';
import { legalActions, viewFor } from '../src/shared/engine.ts';
import { SITES } from '../src/shared/sites.ts';
import type { SiteIndex } from '../src/shared/types.ts';
import { WARDENS } from '../src/shared/wardens.ts';
import { at, give, HUSH, KILN, MOSS, place, put, siteOf, table, Table, TIDE } from './helpers.ts';

describe('content', () => {
  it('is complete and consistent', () => {
    expect(new Set(CARDS.map((c) => c.id)).size).toBe(CARDS.length);
    expect(new Set(CARDS.map((c) => c.name)).size).toBe(CARDS.length);
    const real = CARDS.filter((c) => !c.token), n = (o: string) => real.filter((c) => c.order === o).length;
    expect([n('kiln'), n('moss'), n('tide'), n('hush'), n('wayfarer')]).toEqual([12, 12, 12, 12, 10]);
    expect(WARDENS.map((w) => w.order).sort()).toEqual(['hush', 'kiln', 'moss', 'tide']);
    expect(SITES).toHaveLength(10);
    for (const c of CARDS) {
      expect(c.id).toMatch(/^[a-z]+(-[a-z]+)*$/);
      expect(c.text.length).toBeLessThan(90);
      expect(!!FX[c.id], `${c.id}: text and effect go together`).toBe(c.text !== '');
      if (c.type === 'unit') { expect(c.power).toBeGreaterThanOrEqual(0); expect(c.health).toBeGreaterThan(0); } else expect(c.power).toBeUndefined();
    }
    for (const s of SITES) expect(SITE_FX[s.id]).toBeDefined();
    for (const w of WARDENS) expect(WARDEN_FX[w.id]).toBeDefined();
  });
});

describe('decks', () => {
  const good = STARTER_DECKS[0];
  it('accepts the starter decks', () => {
    expect(STARTER_DECKS.map((d) => d.warden).sort()).toEqual(WARDENS.map((w) => w.id).sort());
    for (const d of STARTER_DECKS) expect(validateDeck(d)).toEqual({ ok: true, deck: d });
  });
  it('rejects broken rules', () => {
    const swap = (...ids: string[]) => ({ ...good, cards: [...ids, ...good.cards.slice(ids.length)] });
    expect(validateDeck(swap('capling'))).toMatchObject({ ok: false });
    expect(validateDeck(swap('peat-ox'))).toMatchObject({ ok: false }); // third copy
    expect(validateDeck(swap('reed-otter', 'hedge-sapling'))).toMatchObject({ ok: false }); // two extra orders
    expect(validateDeck(swap('reed-otter', 'reed-otter'))).toMatchObject({ ok: true });
    expect(validateDeck({ ...good, cards: good.cards.slice(1) })).toMatchObject({ ok: false });
  });
  it('survives hostile values', () => {
    const cards30 = (v: unknown) => new Array(30).fill(v);
    const bad: unknown[] = [undefined, null, 1, 'x', [], {}, { ...good, warden: '__proto__' }, { ...good, warden: 'constructor' }, { ...good, warden: {} }, { ...good, name: 5 },
      { ...good, cards: 'x'.repeat(30) }, { ...good, cards: { length: 30 } }, { ...good, cards: new Array(1e6) }, JSON.parse('{"__proto__":{"name":"x"}}'),
      ...[null, NaN, {}, [], '__proto__', 'toString', ['peat-ox']].map((v) => ({ ...good, cards: cards30(v) })),
      { get name() { throw new Error('boo'); } }];
    for (const d of bad) expect(validateDeck(d)).toMatchObject({ ok: false });
    const r = validateDeck({ ...good, name: `\u0000<b>${'y'.repeat(999)}`, extra: 1 });
    expect(r.ok && r.deck.name.length).toBe(40);
    expect(r.ok && Object.keys(r.deck).sort()).toEqual(['cards', 'name', 'warden']);
  });
  it('names the orders still open', () => {
    expect(legalOrdersFor([], 'marl-osterby').sort()).toEqual(['hush', 'kiln', 'moss', 'tide', 'wayfarer']);
    expect(legalOrdersFor(['peat-ox', 'reed-otter'], 'marl-osterby')).toEqual(['kiln', 'tide', 'wayfarer']);
  });
});

describe('every card can be played and changes the game', () => {
  for (const def of CARDS.filter((c) => !c.token)) it(def.name, () => {
    const s = table({ wardens: [MOSS, MOSS] }).s;
    put(s, 0, 0, 'tollgate-twins', { health: 3 }); put(s, 0, 1, 'causeway-dog'); put(s, 1, 0, 'causeway-dog'); put(s, 1, 0, 'peat-ox'); put(s, 1, 2, 'causeway-dog');
    s.players[0].discard.push({ uid: s.nextUid++, def: 'causeway-dog' });
    const card = give(s, 0, def.id);
    const options = legalActions(viewFor(s, 0)).filter((a) => a.type === 'play' && a.card === card);
    expect(options.length).toBeGreaterThan(0);
    for (const a of options) {
      const t = new Table(s).act(a);
      expect(t.events[0]).toMatchObject({ t: 'play', def: def.id });
      expect(t.events.length).toBeGreaterThan(1);
      expect(t.s.players[0].embers).toBe(20 - def.cost);
      t.endDay().endDay();
    }
  });
});

describe('kiln', () => {
  const kiln = () => table({ wardens: [KILN, HUSH] });
  it('Stoke and Well Fired', () => {
    const t = kiln(), dog = put(t.s, 0, 0, 'causeway-dog'), frail = put(t.s, 0, 1, 'causeway-dog', { health: 1 });
    t.act({ type: 'power', target: at(dog) });
    expect(t.u(dog)).toMatchObject({ health: 2, power: 4, tempPower: 2 });
    t.act({ type: 'pass' }).play('stray-ember', { target: at(frail) });
    expect(t.gone(frail)).toBe(true);
  });
  it('Kindling Wren, Slag Boar: Last Light burns the front enemy', () => {
    const t = kiln(), ox = put(t.s, 1, 0, 'peat-ox', { power: 1 });
    put(t.s, 0, 0, 'kindling-wren'); const big = put(t.s, 1, 1, 'peat-ox', { health: 20, maxHealth: 20 }); put(t.s, 0, 1, 'slag-boar');
    const full = t.u(ox).health;
    t.endDay();
    expect(t.u(ox).health).toBe(full - 2 - 1);
    expect(t.u(big).health).toBe(20 - CARD['slag-boar'].power! - 3);
  });
  it('Bellows Hand, Last Coal', () => {
    const t = kiln(), dog = put(t.s, 0, 0, 'causeway-dog');
    t.play('bellows-hand', { site: 1, target: at(dog) }).act({ type: 'pass' });
    expect(t.u(dog).tempPower).toBe(2);
    t.play('last-coal', { target: at(dog) }).act({ type: 'pass' });
    expect(t.u(dog)).toMatchObject({ power: 5, health: 3 });
    t.s.players[1].light = 1;
    t.play('last-coal', { target: at(dog) });
    expect(t.u(dog)).toMatchObject({ power: 7, health: 6 });
  });
  it('Crackle Hound answers damage outside clashes only', () => {
    const t = kiln(), hound = put(t.s, 0, 0, 'crackle-hound'), ox = put(t.s, 1, 0, 'peat-ox', { power: 1 }), full = t.u(ox).health;
    t.play('stray-ember', { target: at(hound) });
    expect(t.u(ox).health).toBe(full - 2);
    const p = t.u(hound).power;
    t.endDay();
    expect(t.u(ox).health).toBe(full - 2 - p);
  });
  it('Twice-Fired Urn and Anvil Sister gain power at dusk', () => {
    const t = kiln();
    put(t.s, 0, 0, 'twice-fired-urn', { health: 3 }); put(t.s, 0, 1, 'causeway-dog'); put(t.s, 0, 1, 'anvil-sister');
    t.endDay();
    const temp = t.events.filter((e) => e.t === 'buff' && e.temp).map((e) => (e.t === 'buff' ? e.power : 0));
    expect(temp).toEqual([4, 2]);
  });
  it('Chimney Giant, Hammer Chorus, Smoke Them Out, Open the Kiln', () => {
    const t = kiln(), a = put(t.s, 1, 0, 'causeway-dog'), b = put(t.s, 1, 0, 'peat-ox'), mine = put(t.s, 0, 0, 'tollgate-twins'), full = t.u(b).health;
    t.play('chimney-giant', { site: 0 }).act({ type: 'pass' });
    expect([t.u(a).health, t.u(b).health]).toEqual([1, full - 2]);
    t.play('hammer-chorus', { target: place(0) }).act({ type: 'pass' });
    expect(t.u(mine)).toMatchObject({ health: 5, tempPower: 2, power: 3 });
    t.play('smoke-them-out', { target: place(0) }).act({ type: 'pass' });
    expect(t.gone(a)).toBe(true);
    expect([t.u(b).health, t.u(mine).health]).toEqual([full - 4, 2]); // the dog's death tolls for one more
    const fresh = put(t.s, 1, 1, 'peat-ox');
    t.play('open-the-kiln', { target: at(fresh) });
    expect(t.u(fresh).health).toBe(full - 5);
  });
});

describe('moss', () => {
  const moss = () => table({ wardens: [MOSS, HUSH] });
  it('Graft, Patient Ground, Hedge Sapling, Nut Hoarder', () => {
    const t = moss(), dog = put(t.s, 0, 0, 'causeway-dog', { health: 1 }), tree = put(t.s, 0, 1, 'hedge-sapling');
    put(t.s, 0, 1, 'nut-hoarder');
    t.act({ type: 'power', target: at(dog) }).endDay();
    expect(t.u(dog)).toMatchObject({ power: 4, health: 3, maxHealth: 4 });
    expect(t.u(tree).power).toBe(CARD['hedge-sapling'].power! + 1);
    expect(t.s.players[0].embers).toBe(t.s.players[1].embers + 1);
  });
  it('Spore Gatherer needs room; Bracken Ram and Stag lift the others', () => {
    const t = moss();
    t.play('spore-gatherer', { site: 0 }).act({ type: 'pass' });
    expect(t.s.sites[0].units[0].map((u) => u.def)).toEqual(['spore-gatherer', 'capling']);
    const cap = t.s.sites[0].units[0][1].uid;
    t.play('bracken-ram', { site: 0 }).act({ type: 'pass' }).play('stag-of-seven-winters', { site: 1 }).act({ type: 'pass' });
    expect(t.u(cap)).toMatchObject({ power: 3, health: 4 });
    expect(t.s.sites[1].units[0][0].power).toBe(CARD['stag-of-seven-winters'].power);
    t.play('spore-gatherer', { site: 0 });
    expect(t.s.sites[0].units[0]).toHaveLength(4);
  });
  it('Late Bloomer grows only when behind', () => {
    const t = moss(), base = CARD['late-bloomer'];
    t.play('late-bloomer', { site: 0 }).act({ type: 'pass' });
    t.s.players[1].light = 2;
    t.play('late-bloomer', { site: 0 });
    expect(t.s.sites[0].units[0].map((u) => u.power - base.power!)).toEqual([0, 2]);
  });
  it('Thorn Hedge, Bark Poultice, Taproot, A Wet Spring', () => {
    const t = moss(), hedge = put(t.s, 0, 0, 'thorn-hedge', { health: 2 }), dog = put(t.s, 1, 0, 'causeway-dog', { power: 0 });
    t.play('bark-poultice', { target: at(hedge) }).act({ type: 'pass' });
    expect(t.u(hedge)).toMatchObject({ health: 8, maxHealth: 8 });
    t.play('taproot', { target: at(hedge) }).act({ type: 'pass' });
    expect(t.u(hedge).power).toBe(8);
    expect(() => t.play('taproot', { target: at(hedge) })).toThrow(/legal target/);
    t.play('a-wet-spring', { target: place(0) });
    expect(t.u(hedge)).toMatchObject({ power: 9, health: 10 });
    t.endDay();
    expect(t.events).toContainEqual({ t: 'damage', uid: dog, amount: 1, health: 2 });
  });
});

describe('tide', () => {
  const tide = () => table({ wardens: [TIDE, HUSH] });
  it('Cast Off lets a unit move again, even on arrival, and moving adds power', () => {
    const t = tide();
    t.play('causeway-dog', { site: 0 }).act({ type: 'pass' });
    const dog = t.s.sites[0].units[0][0].uid;
    t.act({ type: 'power', target: at(dog) }).act({ type: 'pass' }).act({ type: 'move', unit: dog, to: 1 });
    expect(t.u(dog)).toMatchObject({ power: 3, tempPower: 1, moved: true });
    expect(siteOf(t.s, dog)).toBe(1);
  });
  it('Reed Raft pulls the front unit along; Lock Keeper greets movers; Heron draws', () => {
    const t = tide(), heron = put(t.s, 0, 0, 'one-legged-heron'), raft = put(t.s, 0, 0, 'reed-raft'), keeper = put(t.s, 0, 2, 'lock-keeper');
    t.act({ type: 'move', unit: raft, to: 2 });
    expect([siteOf(t.s, heron), siteOf(t.s, raft)]).toEqual([2, 2]);
    expect(t.u(keeper).power).toBe(CARD['lock-keeper'].power! + 2);
    expect(t.u(heron)).toMatchObject({ power: CARD['one-legged-heron'].power! + 1, tempPower: 1 });
    expect(t.s.players[0].hand).toHaveLength(1);
    expect(t.u(heron).moved).toBe(false);
  });
  it('Shell Pedlar draws one, or two when behind; Squall Gull burns on moving', () => {
    const t = tide(), dog = put(t.s, 1, 1, 'causeway-dog');
    t.play('shell-pedlar', { site: 0 }).act({ type: 'pass' });
    expect(t.s.players[0].hand).toHaveLength(1);
    t.s.players[1].light = 1;
    t.play('shell-pedlar', { site: 0 }).act({ type: 'pass' }).play('squall-gull', { site: 0 }).act({ type: 'pass' });
    expect(t.s.players[0].hand).toHaveLength(3);
    t.act({ type: 'move', unit: t.s.sites[0].units[0][2].uid, to: 1 });
    expect(t.u(dog).health).toBe(2);
  });
  it('Undertow Eel takes only cheap enemies, and goes without when there are none', () => {
    const t = tide(), ox = put(t.s, 1, 0, 'peat-ox');
    t.play('undertow-eel', { site: 0 }).act({ type: 'pass' });
    const dog = put(t.s, 1, 0, 'causeway-dog', { power: 9, health: 1 });
    expect(() => t.play('undertow-eel', { site: 1 })).toThrow(/Choose/);
    expect(() => t.play('undertow-eel', { site: 1, target: at(ox) })).toThrow(/legal target/);
    t.play('undertow-eel', { site: 1, target: at(dog) });
    expect(t.s.players[1].hand).toEqual([{ uid: dog, def: 'causeway-dog' }]);
  });
  it('Whale, Slip the Mooring, Back to the Sea return units; tokens fade', () => {
    const t = tide(), dog = put(t.s, 1, 0, 'causeway-dog'), ox = put(t.s, 1, 0, 'peat-ox'), cap = put(t.s, 1, 0, 'capling'), own = put(t.s, 0, 1, 'causeway-dog');
    t.play('sleepwalking-whale', { site: 0 }).act({ type: 'pass' });
    expect([t.gone(dog), t.gone(cap), t.gone(ox)]).toEqual([true, true, false]);
    expect(t.s.players[1].hand).toHaveLength(1);
    t.play('back-to-the-sea', { target: at(ox) }).act({ type: 'pass' });
    expect(t.s.players[1].hand).toHaveLength(2);
    t.play('slip-the-mooring', { target: at(own) });
    expect(t.s.players[0].hand).toHaveLength(2);
  });
  it('Fair Crossing and Rain All Week', () => {
    const t = tide(), dog = put(t.s, 0, 0, 'causeway-dog'), foe = put(t.s, 1, 0, 'peat-ox');
    t.play('fair-crossing', { target: at(dog) }).act({ type: 'pass' });
    expect(t.u(dog)).toMatchObject({ power: 4, keywords: ['swift'] });
    t.play('rain-all-week', { target: place(0) });
    expect([t.u(foe).tempPower, t.u(dog).tempPower]).toEqual([-2, 0]);
  });
});

describe('hush', () => {
  const hush = () => table({ wardens: [HUSH, MOSS] });
  it('Hush Now and Answering Toll', () => {
    const t = hush(), dog = put(t.s, 1, 0, 'causeway-dog'), moth = put(t.s, 0, 0, 'tallow-moth');
    t.act({ type: 'power', target: at(dog) }).act({ type: 'pass' });
    expect(t.u(dog).tempPower).toBe(-2);
    t.play('pinch-the-wick', { target: at(moth) });
    expect(t.u(dog).health).toBe(2);
    expect(t.s.players[0].hand).toHaveLength(3); // two, and one from the moth
  });
  it('Wick Trimmer counts allies anywhere, Fen Bellringer any death here', () => {
    const t = hush(), wick = put(t.s, 0, 1, 'wick-trimmer'), bell = put(t.s, 0, 0, 'fen-bellringer');
    const moth = put(t.s, 0, 0, 'tallow-moth'), ox = put(t.s, 1, 0, 'peat-ox'), full = t.u(ox).health;
    t.play('pinch-the-wick', { target: at(moth) });
    expect(t.u(wick)).toMatchObject({ power: 3, health: 4 });
    expect(t.u(ox).health).toBe(full - 2); // toll and bell
    expect(t.gone(bell)).toBe(false);
  });
  it('Marrow Leech and Fog Shepherd work at dusk', () => {
    const t = hush(), leech = put(t.s, 0, 0, 'marrow-leech'), foe = put(t.s, 1, 0, 'peat-ox', { power: 1 });
    put(t.s, 0, 0, 'fog-shepherd');
    t.endDay();
    expect(t.events).toContainEqual({ t: 'buff', uid: foe, power: -1, health: 0, temp: true });
    expect(t.u(leech).health).toBe(CARD['marrow-leech'].health! + 1);
  });
  it('Masked Mourner, Crow’s Due, The Long Quiet', () => {
    const t = hush(), ox = put(t.s, 1, 0, 'peat-ox'), p = t.u(ox).power, h = t.u(ox).health;
    t.play('masked-mourner', { site: 0, target: at(ox) }).act({ type: 'pass' });
    expect(t.u(ox).power).toBe(p - 2);
    t.play('crows-due', { target: at(ox) }).act({ type: 'pass' });
    expect(t.u(ox).health).toBe(h - 2);
    t.s.players[1].light = 1;
    t.play('crows-due', { target: at(ox) }).act({ type: 'pass' });
    expect(t.u(ox).health).toBe(h - 6);
    t.play('the-long-quiet', { target: at(ox) });
    expect(t.gone(ox)).toBe(true);
  });
  it('Bier Crow, Call Them Home and The Uncounted use the discard', () => {
    const t = hush();
    expect(() => t.play('call-them-home', { target: place(0) })).toThrow(GameErrorText);
    t.s.players[0].discard.push({ uid: 901, def: 'causeway-dog' }, { uid: 902, def: 'peat-ox' }, { uid: 903, def: 'stray-ember' });
    t.play('the-uncounted', { site: 2 }).act({ type: 'pass' });
    expect(t.s.sites[2].units[0][0].power).toBe(CARD['the-uncounted'].power! + 2);
    t.play('bier-crow', { site: 0 }).act({ type: 'pass' });
    expect(siteOf(t.s, 901)).toBe(0);
    t.play('call-them-home', { target: place(1) });
    expect(siteOf(t.s, 902)).toBe(1);
    expect(t.s.players[0].discard.map((c) => c.def)).toEqual(['stray-ember', 'call-them-home']);
  });
});
const GameErrorText = /no legal target|not a legal target/;

describe('wayfarers', () => {
  it('Map Mender, Night Surveyor, Good Thick Coat, Cairn Mason', () => {
    const t = table(), dog = put(t.s, 0, 0, 'causeway-dog'), cat = put(t.s, 0, 0, 'causeway-dog');
    put(t.s, 0, 1, 'cairn-mason');
    t.play('map-mender', { site: 0 }).act({ type: 'pass' });
    expect(t.s.players[0].hand).toHaveLength(1);
    t.play('night-surveyor', { site: 0, target: at(dog) }).act({ type: 'pass' }).play('good-thick-coat', { target: at(cat) });
    expect(t.u(dog)).toMatchObject({ wardUp: true, power: 3 });
    expect(t.u(cat)).toMatchObject({ wardUp: true, power: 4, keywords: ['ward'] });
    t.endDay();
    expect(t.s.players[0].light).toBe(3);
  });
});

describe('sites', () => {
  const on = (def: string, wardens: [number, number] = [KILN, HUSH]) => table({ sites: [def], wardens });
  it('Peat Hollow, Ash Pit, Whistling Arch', () => {
    let t = on('peat-hollow'), dog = put(t.s, 0, 0, 'tollgate-twins', { health: 1 });
    expect(t.endDay().u(dog).health).toBe(3);
    t = on('ash-pit', [TIDE, HUSH]); dog = put(t.s, 0, 0, 'causeway-dog');
    expect(t.endDay().u(dog).health).toBe(2);
    t = on('whistling-arch'); dog = put(t.s, 0, 0, 'causeway-dog');
    expect(t.endDay().events).toContainEqual({ t: 'buff', uid: dog, power: 2, health: 0, temp: true });
  });
  it('Crooked Beacon, Gossip Well', () => {
    let t = on('crooked-beacon'); put(t.s, 0, 0, 'causeway-dog');
    expect(t.endDay().s.players[0].light).toBe(2);
    t = on('gossip-well'); put(t.s, 0, 0, 'causeway-dog');
    expect(t.endDay().s.players.map((p) => p.hand.length)).toEqual([3, 2]);
  });
  it('Drowned Causeway, Moth Gate, Shearers’ Fold, Tumbled Cairn', () => {
    let t = on('drowned-causeway'), dog = put(t.s, 0, 1, 'causeway-dog');
    expect(t.act({ type: 'move', unit: dog, to: 0 }).u(dog).power).toBe(4);
    t = on('moth-gate'); dog = put(t.s, 0, 0, 'causeway-dog');
    expect(t.act({ type: 'move', unit: dog, to: 1 }).s.players[0].embers).toBe(20);
    t = on('shearers-fold').play('causeway-dog', { site: 0 });
    expect(t.s.sites[0].units[0][0].health).toBe(5);
    t = on('tumbled-cairn'); dog = put(t.s, 1, 0, 'causeway-dog', { health: 1 });
    t.play('stray-ember', { target: at(dog) });
    expect(t.s.players[1].embers).toBe(21);
  });
  it('Quiet Acre keeps rites out but not Arrive effects or powers', () => {
    const t = on('quiet-acre'), dog = put(t.s, 0, 0 as SiteIndex, 'causeway-dog');
    expect(() => t.play('stray-ember', { target: at(dog) })).toThrow(/legal target/);
    expect(() => t.play('hammer-chorus', { target: place(0) })).toThrow(/legal target/);
    t.play('bellows-hand', { site: 1, target: at(dog) }).act({ type: 'pass' }).act({ type: 'power', target: at(dog) });
    expect(t.u(dog).tempPower).toBe(4);
  });
});
