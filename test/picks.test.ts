import { describe, expect, it } from 'vitest';
import { legalActions, viewFor } from '../src/shared/engine.ts';
import { matching, progress, type Pick } from '../src/client/match/text.ts';
import { at, give, KILN, put, table } from './helpers.ts';

describe('repeated-target card picker', () => {
  it('builds any six-target mix interactively without enumerating complete plans', () => {
    const t = table({ wardens: [KILN, KILN] }), a = put(t.s, 1, 'camp', 'crackle-hound'), b = put(t.s, 1, 'camp', 'peat-ox'), card = give(t.s, 0, 'the-long-spoon'), view = viewFor(t.s, 0), legal = legalActions(view);
    const got = [at(a), at(a), at(b), at(b), at(a), at(b)], pick: Pick = { kind: 'card', uid: card, repeat: 6, got };
    expect(progress(legal, pick).ready).toEqual({ type: 'play', card, targets: got });
    expect(progress(legal, { ...pick, got: got.slice(0, 5) })).toMatchObject({ ready: null, more: true });
    expect(matching(legal, pick).every(a => a.type === 'play' && a.card === card)).toBe(true);
  });
});
