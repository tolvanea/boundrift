/** Pure checks on untrusted input. No Worker APIs, so vitest can run them directly. */
import type { Action, SiteIndex, Target } from '../shared/types.ts';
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
const isSite = (v: unknown): v is SiteIndex => v === 0 || v === 1 || v === 2;

function parseTarget(v: unknown): Target | null {
  if (!isObj(v)) return null;
  if (v.kind === 'unit' && isInt(v.uid)) return { kind: 'unit', uid: v.uid };
  if (v.kind === 'site' && isSite(v.site)) return { kind: 'site', site: v.site };
  return null;
}

/** Rebuilds the action from known fields only, so nothing unexpected reaches the engine. */
export function parseAction(v: unknown): Action | null {
  if (!isObj(v)) return null;
  switch (v.type) {
    case 'pass': return { type: 'pass' };
    case 'concede': return { type: 'concede' };
    case 'mulligan':
      if (!Array.isArray(v.cards) || v.cards.length > 20 || !v.cards.every(isInt)) return null;
      return { type: 'mulligan', cards: [...v.cards] };
    case 'move':
      return isInt(v.unit) && isSite(v.to) ? { type: 'move', unit: v.unit, to: v.to } : null;
    case 'play':
    case 'power': {
      let target: Target | undefined;
      if (v.target !== undefined && v.target !== null) {
        const parsed = parseTarget(v.target);
        if (!parsed) return null;
        target = parsed;
      }
      if (v.type === 'power') return target ? { type: 'power', target } : { type: 'power' };
      if (!isInt(v.card)) return null;
      if (v.site !== undefined && v.site !== null && !isSite(v.site)) return null;
      return { type: 'play', card: v.card, ...(isSite(v.site) ? { site: v.site } : {}), ...(target ? { target } : {}) };
    }
    default: return null;
  }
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
