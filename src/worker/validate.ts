/** Pure checks on untrusted input. No Worker APIs, so vitest can run them directly. */
import type { Action, GameState } from '../shared/types.ts';
import { GameError, parseAction as readAction } from '../shared/engine.ts';
import { EMOTES, LIMITS } from '../shared/protocol.ts';
import type { EmoteId } from '../shared/protocol.ts';

/** 32 symbols, no look-alikes (I, O, 0, 1), so 5 random bits map to one symbol without bias. */
export const CODE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
export const CODE_RE = /^[A-HJ-NP-Z2-9]{6}$/;
const TOKEN_RE = /^[\x21-\x7e]{16,128}$/;

export function randomCode(): string {
  let code = '';
  for (const byte of crypto.getRandomValues(new Uint8Array(6))) code += CODE_ALPHABET[byte & 31];
  return code;
}

export function randomU32(): number {
  return crypto.getRandomValues(new Uint32Array(1))[0];
}

/** Fisher-Yates with crypto randomness (rejection sampling, no modulo bias). */
export function secretShuffle<T>(items: readonly T[]): T[] {
  const out = [...items];
  for (let i = out.length - 1; i > 0; i--) {
    const span = i + 1;
    const limit = 2 ** 32 - (2 ** 32 % span);
    let r = randomU32();
    while (r >= limit) r = randomU32();
    const j = r % span;
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
}

/** A new game whose wick decks are in an order that cannot be worked out from the 32-bit engine seed. */
export function hideWickOrder(state: GameState): GameState {
  const [a, b] = state.players;
  return { ...state, players: [{ ...a, wickDeck: secretShuffle(a.wickDeck) }, { ...b, wickDeck: secretShuffle(b.wickDeck) }] };
}

const isLocal = (hostname: string) =>
  hostname === 'localhost' || hostname === '127.0.0.1' || hostname === '[::1]' || hostname.endsWith('.localhost');

/** Same host only. When the server itself is local, any local origin is fine (vite on another port). */
export function originAllowed(origin: string | null, requestUrl: string): boolean {
  if (!origin) return false;
  let from: URL;
  try { from = new URL(origin); } catch { return false; }
  if (from.protocol !== 'http:' && from.protocol !== 'https:') return false;
  const to = new URL(requestUrl);
  return from.host === to.host || (isLocal(to.hostname) && isLocal(from.hostname));
}

export function cleanName(raw: string): string {
  const name = raw.slice(0, 200).normalize('NFC')
    .replace(/\s+/gu, ' ')
    .replace(/\p{C}/gu, '')             // control, bidi/format, unpaired surrogates
    .replace(/(\p{M}{2})\p{M}+/gu, '$1') // stacked accents that spill over the layout
    .trim();
  return [...name].slice(0, LIMITS.nameMax).join('').trim() || 'Wanderer';
}

export type ParsedMsg =
  | { type: 'join'; token: string; name: string; deck: unknown } // deck still needs validateDeck
  | { type: 'action'; seq: number; action: Action }
  | { type: 'rematch' }
  | { type: 'emote'; id: EmoteId }
  | { type: 'leave' };

type Obj = Record<string, unknown>;
const isObj = (v: unknown): v is Obj => typeof v === 'object' && v !== null && !Array.isArray(v);
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isSafeInteger(v) && v >= 0;
/** Rebuilds the action from known fields only, so nothing unexpected reaches the engine. The engine owns the shapes. */
export function parseAction(v: unknown): Action | null {
  try { return readAction(v); } catch (e) { if (e instanceof GameError) return null; throw e; }
}

/** null = malformed. The caller has already checked the size. */
export function parseMessage(text: string): ParsedMsg | null {
  let v: unknown;
  try { v = JSON.parse(text); } catch { return null; }
  if (!isObj(v)) return null;
  switch (v.type) {
    case 'join':
      if (typeof v.token !== 'string' || !TOKEN_RE.test(v.token) || typeof v.name !== 'string') return null;
      return { type: 'join', token: v.token, name: cleanName(v.name), deck: v.deck };
    case 'action': {
      const action = parseAction(v.action);
      return action && isInt(v.seq) ? { type: 'action', seq: v.seq, action } : null;
    }
    case 'rematch': return { type: 'rematch' };
    case 'leave': return { type: 'leave' };
    case 'emote':
      return typeof v.id === 'string' && Object.hasOwn(EMOTES, v.id) ? { type: 'emote', id: v.id as EmoteId } : null;
    default: return null;
  }
}

/** Token bucket. In memory only: an object that is being flooded never hibernates, so nothing is lost. */
export class Bucket {
  private tokens: number;
  private last: number;
  private readonly size: number;
  private readonly perSecond: number;
  constructor(size: number, perSecond: number, now: number) {
    this.size = size; this.perSecond = perSecond; this.tokens = size; this.last = now;
  }
  take(now: number): boolean {
    this.tokens = Math.min(this.size, this.tokens + Math.max(0, now - this.last) / 1000 * this.perSecond);
    this.last = now;
    if (this.tokens < 1) return false;
    this.tokens--;
    return true;
  }
  refund(): void { this.tokens = Math.min(this.size, this.tokens + 1); }
}
