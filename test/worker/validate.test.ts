import { describe, expect, it } from 'vitest';
import { Bucket, CODE_RE, cleanName, originAllowed, parseAction, parseMessage, randomCode, secretShuffle } from '../../src/worker/validate.ts';

const token = 'a'.repeat(16);

describe('worker input checks', () => {
  it('makes valid room codes', () => {
    const codes = Array.from({ length: 500 }, randomCode);
    expect(codes.every((c) => CODE_RE.test(c))).toBe(true);
    expect(new Set(codes).size).toBe(500);
  });
  it('shuffles without losing cards', () => {
    const cards = Array.from({ length: 30 }, (_, i) => i);
    expect(secretShuffle(cards).sort((a, b) => a - b)).toEqual(cards);
  });
  it('checks origins', () => {
    expect(originAllowed('https://game.example', 'https://game.example/api/rooms')).toBe(true);
    expect(originAllowed('https://evil.example', 'https://game.example/api/rooms')).toBe(false);
    expect(originAllowed('http://localhost:5173', 'https://game.example/api/rooms')).toBe(false);
    expect(originAllowed('http://localhost:5173', 'http://127.0.0.1:8787/api/rooms')).toBe(true);
    expect(originAllowed('https://evil.example', 'http://localhost:8787/api/rooms')).toBe(false);
    for (const bad of [null, '', 'null', 'file://']) expect(originAllowed(bad, 'http://localhost/')).toBe(false);
  });
  it('cleans names', () => {
    expect(cleanName('  Ann\u0000\u202e \n Lee ')).toBe('Ann Lee');
    expect(cleanName('\u200b\u0007 ')).toBe('Wanderer');
    expect([...cleanName('🦊'.repeat(90))]).toHaveLength(20);
    expect(cleanName('e' + '\u0317'.repeat(50))).toBe('e\u0317\u0317');
  });
  it('rejects malformed messages', () => {
    const bad = ['', '{', 'null', '[]', '1', '{}', '{"type":"nope"}', '{"type":"join"}',
      JSON.stringify({ type: 'join', token: 'short', name: 'x', deck: {} }),
      JSON.stringify({ type: 'join', token, name: 5, deck: {} }),
      '{"type":"action","seq":1}', '{"type":"action","seq":-1,"action":{"type":"pass"}}',
      '{"type":"action","seq":"1","action":{"type":"pass"}}', '{"type":"emote","id":"toString"}'];
    for (const text of bad) expect(parseMessage(text), text).toBeNull();
  });
  it('keeps only known action fields', () => {
    expect(parseAction({ type: 'pass', auto: true })).toEqual({ type: 'pass' });
    expect(parseAction({ type: 'play', card: 3, place: 1, x: 1, targets: [{ kind: 'unit', uid: 4, y: 2 }] }))
      .toEqual({ type: 'play', card: 3, place: 1, targets: [{ kind: 'unit', uid: 4 }] });
    for (const bad of [null, [], { type: 'play', card: 1.5 }, { type: 'play', card: 1, place: 2 }, { type: 'move', unit: 1 },
      { type: 'power', targets: [{ kind: 'unit' }] }, { type: 'mulligan', cards: ['1'] }, { type: 'mulligan', cards: Array(21).fill(1) }])
      expect(parseAction(bad)).toBeNull();
  });
  it('limits floods', () => {
    const b = new Bucket(3, 1, 0);
    expect([b.take(0), b.take(0), b.take(0), b.take(0), b.take(1000), b.take(1000)]).toEqual([true, true, true, false, true, false]);
  });
});
