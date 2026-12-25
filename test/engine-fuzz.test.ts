import { describe, expect, it } from 'vitest';
import { chooseBotAction } from '../src/shared/bot.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame, GameError, legalActions, viewFor } from '../src/shared/engine.ts';
import type { Action, GameState, Seat, SiteIndex, Target } from '../src/shared/types.ts';

const lcg = (seed: number) => { let s = seed >>> 0; return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; }; };
const start = (seed: number): GameState => createGame({
  seed, players: [{ name: 'A', deck: STARTER_DECKS[seed % 4] }, { name: 'B', deck: STARTER_DECKS[(seed >> 2) % 4] }],
}).state;
const seatToAct = (s: GameState): Seat => (s.phase === 'mulligan' ? (s.players[0].mulliganed ? 1 : 0) : s.active);
function freeze<T>(o: T): T {
  if (typeof o === 'object' && o !== null && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); }
  return o;
}
function check(s: GameState): void {
  const seen = new Set<number>();
  for (const seat of [0, 1] as const) {
    const p = s.players[seat];
    expect(p.embers).toBeGreaterThanOrEqual(0);
    expect(p.hand.length).toBeLessThanOrEqual(9);
    for (const c of [...p.deck, ...p.hand, ...p.discard]) { expect(seen.has(c.uid)).toBe(false); seen.add(c.uid); }
    for (const x of s.sites) {
      expect(x.units[seat].length).toBeLessThanOrEqual(4);
      for (const u of x.units[seat]) {
        expect(seen.has(u.uid)).toBe(false); seen.add(u.uid);
        expect(u.owner).toBe(seat);
        expect(u.health).toBeGreaterThan(0);
        expect(u.health).toBeLessThanOrEqual(u.maxHealth);
        expect(Number.isInteger(u.power + u.tempPower)).toBe(true);
      }
    }
  }
}

describe('hostile input', () => {
  const s = start(2), ready = [0, 1].reduce((x, seat) => applyAction(x, seat as Seat, { type: 'mulligan', cards: [] }).state, s);
  const uid = ready.players[ready.active].hand[0].uid, foeUid = ready.players[ready.active === 0 ? 1 : 0].hand[0].uid;
  const odd: unknown[] = [undefined, null, 0, -1, 1.5, NaN, Infinity, '', '0', 'x', '__proto__', 'constructor', true, [], [0], {}, { kind: 'unit' }, { kind: 'unit', uid: NaN },
    { kind: 'unit', uid: '__proto__' }, { kind: 'site', site: 3 }, { kind: 'site', site: '0' }, { kind: '__proto__' }, 2 ** 60, uid, foeUid, () => 1, Symbol('x')];
  it('throws GameError, and only that, for every malformed action', () => {
    freeze(ready);
    const tries: unknown[] = [...odd, ...odd.map((type) => ({ type })), JSON.parse('{"__proto__":{"type":"pass"}}'), Object.create({ type: 'pass' }), [{ type: 'pass' }]];
    for (const a of odd) for (const b of odd) {
      tries.push({ type: 'play', card: a, site: b }, { type: 'play', card: uid, site: a, target: b }, { type: 'move', unit: a, to: b });
      tries.push({ type: 'power', target: a }, { type: 'mulligan', cards: a }, { type: 'mulligan', cards: [a, b] });
    }
    const legal = new Set(legalActions(viewFor(ready, ready.active)).map((a) => JSON.stringify(a)));
    for (const a of tries) {
      try {
        applyAction(ready, ready.active, a as Action);
        expect(legal).toContain(JSON.stringify(a)); // some combinations happen to be fine
      } catch (e) {
        if (!(e instanceof GameError)) throw e;
      }
    }
    for (const seat of [2, -1, '0', null, '__proto__']) expect(() => applyAction(ready, seat as Seat, { type: 'pass' })).toThrow(GameError);
  });
  it('rejects bad mulligans', () => {
    const [a, b] = s.players[0].hand.map((c) => c.uid);
    for (const cards of [null, 'x', [a, a], [a, NaN], ['__proto__'], [s.players[1].hand[0].uid], [s.players[0].deck[0].uid], [a, b, 0], new Array(1e6)]) {
      expect(() => applyAction(s, 0, { type: 'mulligan', cards } as Action)).toThrow(GameError);
    }
  });
  it("rejects acting out of turn and playing the foe's cards", () => {
    const foe: Seat = ready.active === 0 ? 1 : 0;
    expect(() => applyAction(ready, foe, { type: 'pass' })).toThrow(/turn/);
    expect(() => applyAction(ready, ready.active, { type: 'play', card: foeUid, site: 0 })).toThrow(GameError);
  });
});

describe('random play', () => {
  it('legalActions is exactly what applyAction accepts, and input is never mutated', () => {
    let tried = 0, allowed = 0;
    for (let seed = 1; seed <= 24; seed++) {
      const rand = lcg(seed);
      let s = start(seed);
      while (s.phase === 'mulligan') s = applyAction(s, seatToAct(s), { type: 'mulligan', cards: [] }).state;
      for (let step = 0; s.phase !== 'over'; step++) {
        expect(step).toBeLessThan(1500);
        check(s);
        const list = legalActions(viewFor(s, s.active)), keys = new Set(list.map((a) => JSON.stringify(a)));
        expect(keys.size).toBe(list.length);
        expect(legalActions(viewFor(s, s.active === 0 ? 1 : 0))).toEqual([]);
        if (step % 6 === 0) {
          freeze(s);
          const sites: (SiteIndex | undefined)[] = [undefined, 0, 1, 2], units = s.sites.flatMap((x) => [...x.units[0], ...x.units[1]]);
          const targets: (Target | undefined)[] = [undefined, ...([0, 1, 2] as const).map((site) => ({ kind: 'site' as const, site })), ...units.map((u) => ({ kind: 'unit' as const, uid: u.uid }))];
          const all: Action[] = [{ type: 'pass' }];
          for (const target of targets) {
            all.push({ type: 'power', ...(target ? { target } : {}) });
            for (const c of s.players[s.active].hand) for (const site of sites) {
              all.push({ type: 'play', card: c.uid, ...(site === undefined ? {} : { site }), ...(target ? { target } : {}) });
            }
          }
          for (const u of units) for (const to of [0, 1, 2] as const) all.push({ type: 'move', unit: u.uid, to });
          let ok = 0;
          for (const a of all) {
            let legal = true;
            try { applyAction(s, s.active, a); } catch (e) { if (!(e instanceof GameError)) throw e; legal = false; }
            if (legal !== keys.has(JSON.stringify(a))) throw new Error(`disagree on ${JSON.stringify(a)}: applyAction ${legal}`);
            if (legal) ok++;
          }
          expect(ok).toBe(list.length);
          tried += all.length; allowed += ok;
        }
        s = applyAction(s, s.active, list[Math.floor(rand() * list.length)]).state;
      }
    }
    expect(allowed).toBeGreaterThan(1000);
    expect(tried).toBeGreaterThan(allowed);
  }, 50_000);

  it('300 bot games all end, with bots that answer quickly', () => {
    let slowest = 0;
    for (let seed = 1; seed <= 300; seed++) {
      const rand = lcg(seed * 31);
      let s = start(seed), step = 0;
      while (s.phase !== 'over') {
        if (++step > 1000) throw new Error(`seed ${seed} does not end`);
        const seat = seatToAct(s);
        let action: Action;
        if (seed % 3 || s.phase === 'mulligan') {
          const view = viewFor(s, seat), t = performance.now();
          action = chooseBotAction(view, rand, seed % 2 ? 'easy' : 'normal');
          slowest = Math.max(slowest, performance.now() - t);
        } else {
          const l = legalActions(viewFor(s, seat));
          action = l[Math.floor(rand() * l.length)];
        }
        s = applyAction(s, seat, action).state;
      }
      expect(s.round).toBeLessThanOrEqual(10);
      expect(s.winner).not.toBeNull();
    }
    expect(slowest).toBeLessThan(200); // typical is a few ms; the slack is for busy machines
  }, 50_000);

  it('normal beats easy', () => {
    let wins = 0;
    for (let i = 0; i < 60; i++) {
      const rand = lcg(i + 99), deck = STARTER_DECKS[i % 4], strong = (i >> 2) % 2;
      let s = createGame({ seed: i + 1, players: [{ name: 'A', deck }, { name: 'B', deck }] }).state;
      while (s.phase !== 'over') {
        const seat = seatToAct(s);
        s = applyAction(s, seat, chooseBotAction(viewFor(s, seat), rand, seat === strong ? 'normal' : 'easy')).state;
      }
      if (s.winner === strong) wins++;
    }
    expect(wins).toBeGreaterThan(38);
  }, 50_000);
});
