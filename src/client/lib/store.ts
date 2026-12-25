/** Local persistence that keeps working (in memory) when localStorage is blocked. */
import type { Deck } from '../../shared/types.ts';
import { STARTER_DECKS, validateDeck, WICK_ORDERS } from '../../shared/decks.ts';
import { CARDS } from '../../shared/cards.ts';
import { SITE } from '../../shared/sites.ts';
import { RULES } from '../../shared/rules.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { CARD } from '../../shared/cards.ts';
import { hash } from '../art/ink.ts';

const memory = new Map<string, string>();
/** ?p=2 gives a tab its own identity so two tabs can play each other. */
export const TAB = new URLSearchParams(location.search).get('p')?.replace(/\W/g, '').slice(0, 8) ?? '';

const PREFIX = 'riftbound.', LEGACY_PREFIX = 'cairnlight.';
export function read(key: string): string | null {
  try {
    const current = localStorage.getItem(PREFIX + key);
    if (current !== null) return current;
    const legacy = localStorage.getItem(LEGACY_PREFIX + key);
    if (legacy !== null) { write(key, legacy); localStorage.removeItem(LEGACY_PREFIX + key); return legacy; }
  } catch { /* blocked */ }
  return memory.get(key) ?? null;
}
export function write(key: string, value: string): void {
  memory.set(key, value);
  try { localStorage.setItem(PREFIX + key, value); } catch { /* blocked or full */ }
}
export function erase(key: string): void {
  memory.delete(key);
  try { localStorage.removeItem(PREFIX + key); localStorage.removeItem(LEGACY_PREFIX + key); } catch { /* blocked */ }
}
const mine = (key: string) => (TAB ? `${key}.${TAB}` : key);

export function token(): string {
  const old = read(mine('token'));
  if (old && old.length >= 16) return old;
  const bytes = crypto.getRandomValues(new Uint8Array(18));
  const t = Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
  write(mine('token'), t);
  return t;
}
export const getName = () => read(mine('name')) ?? '';
export const setName = (n: string) => write(mine('name'), n);
export const markJoined = (code: string) => write(mine('joined'), code);
export const wasJoined = (code: string) => read(mine('joined')) === code;
export const clearJoined = () => erase(mine('joined'));

export interface SavedDeck extends Deck { id: string }
export const starters: SavedDeck[] = STARTER_DECKS.map((d, i) => ({ ...d, id: `starter-${i}` }));
/** Fills what is missing with the warden's defaults, so old or half-made decks can still be edited. */
export function repair(d: { name: string; warden: string; cards: string[] } & Partial<Deck>): Deck {
  const w = WARDEN[d.warden], [a, b] = w.orders;
  const total = WICK_ORDERS.reduce((n, o) => n + (Number(d.wicks?.[o]) || 0), 0), fits = WICK_ORDERS.every(o => !d.wicks?.[o] || w.orders.includes(o));
  const sites = (Array.isArray(d.sites) ? d.sites : []).filter((x, i, l) => typeof x === 'string' && SITE[x] && l.indexOf(x) === i).slice(0, RULES.deckSites);
  return {
    name: d.name, warden: d.warden, companion: CARD[d.companion ?? '']?.companionOf === d.warden ? d.companion! : CARDS.find(c => c.companionOf === d.warden)!.id,
    cards: d.cards.filter(c => typeof c === 'string' && CARD[c] && !CARD[c].token), wicks: total === RULES.wicks && fits ? { ...d.wicks } : { [a]: 8, [b]: 4 },
    sites: sites.length ? sites : [...STARTER_DECKS.find(x => x.warden === d.warden)!.sites],
  };
}
export function customDecks(): SavedDeck[] {
  try {
    const raw: unknown = JSON.parse(read('decks') ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((d): d is SavedDeck => !!d && typeof d.id === 'string' && typeof d.name === 'string' && !!WARDEN[d.warden] && Array.isArray(d.cards)).map(d => ({ ...repair(d), id: d.id }));
  } catch { return []; }
}
export const saveDecks = (d: SavedDeck[]) => write('decks', JSON.stringify(d));
export const allDecks = () => [...starters, ...customDecks()];
export function chosenDeck(): SavedDeck {
  const id = read(mine('deck')), all = allDecks();
  const d = all.find(x => x.id === id);
  return d && validateDeck(plain(d)).ok ? d : all[0];
}
export const chooseDeck = (id: string) => write(mine('deck'), id);
export const plain = (d: Deck): Deck => ({ name: d.name, warden: d.warden, companion: d.companion, cards: [...d.cards], wicks: { ...d.wicks }, sites: [...d.sites] });

/* Deck codes: RB1.<legend>.<chosen champion>.<runes of the first domain, base 36>.<3 battlefields>.<card hash + count>*.<name>; ids are 4-char hashes */
const short = (id: string) => (hash(id) % 1679616).toString(36).padStart(4, '0');
export function encodeDeck(d: Deck): string {
  const n = new Map<string, number>();
  for (const c of d.cards) n.set(c, (n.get(c) ?? 0) + 1);
  const cards = [...n].map(([id, k]) => short(id) + k).join('');
  return `RB1.${short(d.warden)}.${short(d.companion)}.${(d.wicks[WARDEN[d.warden].orders[0]] ?? 0).toString(36)}.${d.sites.map(short).join('')}.${cards}.${encodeURIComponent(d.name).replace(/\./g, '%2E')}`;
}
export function decodeDeck(code: string): Deck | null {
  const m = /^(?:RB1|CL2)\.([0-9a-z]{4})\.([0-9a-z]{4})\.([0-9a-c])\.((?:[0-9a-z]{4}){0,3})\.((?:[0-9a-z]{4}[1-9]){0,120})\.(.{0,200})$/.exec(code.replace(/\s+/g, ''));
  if (!m) return null;
  const warden = Object.keys(WARDEN).find(w => short(w) === m[1]);
  if (!warden) return null;
  const by = new Map([...Object.keys(CARD), ...Object.keys(SITE)].map(id => [short(id), id]));
  const cards: string[] = [];
  for (let i = 0; i < m[5].length; i += 5) {
    const id = by.get(m[5].slice(i, i + 4));
    if (!id || !CARD[id] || CARD[id].token) return null;
    for (let k = 0; k < Number(m[5][i + 4]); k++) cards.push(id);
  }
  if (cards.length >= RULES.deckMax) return null;
  let name = 'Imported deck';
  try { name = decodeURIComponent(m[6]).slice(0, 40) || name; } catch { /* keep default */ }
  const [a, b] = WARDEN[warden].orders, first = parseInt(m[3], 36);
  return repair({ name, warden, companion: by.get(m[2]), cards, wicks: { [a]: first, [b]: RULES.wicks - first }, sites: (m[4].match(/.{4}/g) ?? []).map(x => by.get(x) ?? '') });
}
