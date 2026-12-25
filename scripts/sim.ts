/**
 * Balance simulation: normal bot vs normal bot, every pair of starter decks in both seats.
 * npm run sim -- [games per ordered pairing = 100]
 */
import { fork } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { chooseBotAction } from '../src/shared/bot.ts';
import { CARD } from '../src/shared/cards.ts';
import { STARTER_DECKS } from '../src/shared/decks.ts';
import { applyAction, createGame, viewFor } from '../src/shared/engine.ts';
import type { GameState, Seat } from '../src/shared/types.ts';

interface Row { a: number; b: number; first: Seat; winner: Seat; rounds: number; light: [number, number]; lead3: Seat | null; denied: number; played: [string[], string[]]; sites: string[] }

function rng(seed: number): () => number {
  let s = seed >>> 0;
  return () => { s = (Math.imul(s, 1664525) + 1013904223) >>> 0; return s / 2 ** 32; };
}
function play(a: number, b: number, seed: number, slow: { ms: number }): Row {
  const first = (seed % 2) as Seat, rand = rng(seed * 7919 + 13);
  let s: GameState = createGame({ seed: Math.imul(seed, 2654435761) >>> 0, first, players: [{ name: 'A', deck: STARTER_DECKS[a] }, { name: 'B', deck: STARTER_DECKS[b] }] }).state;
  const played: [Set<string>, Set<string>] = [new Set(), new Set()];
  let lead3: Seat | null = null, denied = 0;
  for (let step = 0; s.phase !== 'over'; step++) {
    if (step > 6000) throw new Error(`game ${a}-${b}#${seed} does not end`);
    const seat: Seat = s.phase === 'mulligan' ? (s.players[0].mulliganed ? 1 : 0) : s.active;
    const t = performance.now();
    const action = chooseBotAction(viewFor(s, seat), rand, 'normal');
    slow.ms = Math.max(slow.ms, performance.now() - t);
    const r = applyAction(s, seat, action);
    for (const e of r.events) {
      if (e.t === 'play') played[e.seat].add(e.def);
      if (e.t === 'lightDenied') denied++;
      if (e.t === 'turnStart' && e.turn === 7) {
        const [x, y] = [r.state.players[0].light, r.state.players[1].light];
        lead3 = x === y ? null : x > y ? 0 : 1;
      }
    }
    s = r.state;
  }
  return { a, b, first, winner: s.winner!, rounds: s.turn, denied, light: [s.players[0].light, s.players[1].light], lead3, played: [[...played[0]], [...played[1]]], sites: s.sites.map((x) => x.def) };
}

const WORKERS = 4, me = fileURLToPath(import.meta.url);
if (process.argv[2] === '--worker') {
  const part = Number(process.argv[3]), games = Number(process.argv[4]), rows: Row[] = [], slow = { ms: 0 };
  let n = 0;
  const count = STARTER_DECKS.length;
  for (let a = 0; a < count; a++) for (let b = 0; b < count; b++) for (let i = 0; i < games; i++) if (n++ % WORKERS === part) rows.push(play(a, b, 1 + i + games * (a * count + b), slow));
  process.send!({ rows, slow: slow.ms }, () => process.exit(0));
} else {
  const games = Math.max(2, Number(process.argv[2]) || 100), t0 = performance.now();
  const parts = await Promise.all(Array.from({ length: WORKERS }, (_, i) => new Promise<{ rows: Row[]; slow: number }>((ok, bad) => {
    const child = fork(me, ['--worker', String(i), String(games)]);
    let got = false;
    child.on('message', (m) => { got = true; ok(m as { rows: Row[]; slow: number }); });
    child.on('exit', () => { if (!got) bad(new Error('sim worker failed')); });
  })));
  report(parts.flatMap((p) => p.rows), Math.max(...parts.map((p) => p.slow)), (performance.now() - t0) / 1000);
}

function report(rows: Row[], slowest: number, seconds: number): void {
  const pct = (w: number, n: number): string => (n ? `${((100 * w) / n).toFixed(1)}%` : '–').padStart(6);
  const tally = new Map<string, [number, number]>();
  const add = (key: string, won: number): void => { const t = tally.get(key) ?? [0, 0]; t[0] += won; t[1]++; tally.set(key, t); };
  const value = (r: Row, seat: Seat): number => (r.winner === seat ? 1 : 0);
  let denied = 0, rounds = 0, margin = 0, lead = 0, leads = 0;
  const lengths: Record<number, number> = {};
  for (const r of rows) {
    denied += r.denied;
    rounds += r.rounds; lengths[r.rounds] = (lengths[r.rounds] ?? 0) + 1;
    margin += Math.abs(r.light[0] - r.light[1]);
    if (r.lead3 !== null) { leads++; lead += value(r, r.lead3); }
    add('first', value(r, r.first));
    if (r.a !== r.b) {
      add(`w${r.a}`, value(r, 0)); add(`w${r.b}`, value(r, 1));
      add(`m${r.a}${r.b}`, value(r, 0)); add(`m${r.b}${r.a}`, value(r, 1));
    }
    for (const seat of [0, 1] as const) for (const id of r.played[seat]) add(`c${id}`, value(r, seat));
  }
  const get = (k: string): string => { const t = tally.get(k) ?? [0, 0]; return pct(t[0], t[1]); };
  console.log(`${rows.length} games in ${seconds.toFixed(1)} s, slowest bot choice ${slowest.toFixed(1)} ms`);
  console.log(`first player ${get('first')}   last light denied ${(denied / rows.length).toFixed(2)} a game   turns ${(rounds / rows.length).toFixed(2)}   light margin ${(margin / rows.length).toFixed(2)}   leader after turn 6 wins ${pct(lead, leads)} of ${leads}`);
  console.log('game length:', Object.entries(lengths).map(([k, v]) => `${k}: ${pct(v, rows.length).trim()}`).join('  '));
  console.log('\nwarden (no mirrors)          total    vs ' + STARTER_DECKS.map((d) => d.name.padEnd(10)).join(' '));
  STARTER_DECKS.forEach((d, i) => console.log(`${`${d.name} (${d.warden})`.padEnd(29)}${get(`w${i}`)}     ${STARTER_DECKS.map((_, j) => (i === j ? '     –' : get(`m${i}${j}`)).padEnd(10)).join(' ')}`));
  console.log('\ncard: win rate when played (times)');
  const cards = [...tally].filter(([k]) => k[0] === 'c').map(([k, [w, n]]) => ({ d: CARD[k.slice(1)], w, n }));
  cards.sort((x, y) => x.d.order.localeCompare(y.d.order) || y.w / y.n - x.w / x.n);
  for (const { d, w, n } of cards) console.log(`  ${d.order.padEnd(9)} ${String(d.cost)} ${d.name.padEnd(23)} ${pct(w, n)} (${n})`);
}
