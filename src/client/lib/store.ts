/** Local persistence that keeps working (in memory) when localStorage is blocked. */
import type { Deck } from '../../shared/types.ts';
import { STARTER_DECKS, validateDeck } from '../../shared/decks.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { CARD } from '../../shared/cards.ts';
import { hash } from '../art/ink.ts';

const memory = new Map<string, string>();
/** ?p=2 gives a tab its own identity so two tabs can play each other. */
export const TAB = new URLSearchParams(location.search).get('p')?.replace(/\W/g, '').slice(0, 8) ?? '';

export function read(key: string): string | null {
  try { const v = localStorage.getItem('cairnlight.' + key); if (v !== null) return v; } catch { /* blocked */ }
  return memory.get(key) ?? null;
}
export function write(key: string, value: string): void {
  memory.set(key, value);
  try { localStorage.setItem('cairnlight.' + key, value); } catch { /* blocked or full */ }
}
export function erase(key: string): void {
  memory.delete(key);
  try { localStorage.removeItem('cairnlight.' + key); } catch { /* blocked */ }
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
export function customDecks(): SavedDeck[] {
  try {
    const raw: unknown = JSON.parse(read('decks') ?? '[]');
    if (!Array.isArray(raw)) return [];
    return raw.filter((d): d is SavedDeck => !!d && typeof d.id === 'string' && typeof d.name === 'string' && !!WARDEN[d.warden] && Array.isArray(d.cards))
      .map(d => ({ id: d.id, name: d.name, warden: d.warden, cards: d.cards.filter((c: unknown) => typeof c === 'string' && CARD[c] && !CARD[c].token) }));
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
export const plain = (d: Deck): Deck => ({ name: d.name, warden: d.warden, cards: [...d.cards] });

/* Deck codes: CL1.<warden hash>.<4-char card hash + count>*.<name> */
const short = (id: string) => (hash(id) % 1679616).toString(36).padStart(4, '0');
export function encodeDeck(d: Deck): string {
  const n = new Map<string, number>();
  for (const c of d.cards) n.set(c, (n.get(c) ?? 0) + 1);
  const cards = [...n].map(([id, k]) => short(id) + k).join('');
  return `CL1.${short(d.warden)}.${cards}.${encodeURIComponent(d.name).replace(/\./g, '%2E')}`;
}
export function decodeDeck(code: string): Deck | null {
  const m = /^CL1\.([0-9a-z]{4})\.((?:[0-9a-z]{4}[1-9]){0,40})\.(.{0,200})$/.exec(code.replace(/\s+/g, ''));
  if (!m) return null;
  const warden = Object.keys(WARDEN).find(w => short(w) === m[1]);
  if (!warden) return null;
  const by = new Map(Object.keys(CARD).map(id => [short(id), id]));
  const cards: string[] = [];
  for (let i = 0; i < m[2].length; i += 5) {
    const id = by.get(m[2].slice(i, i + 4));
    if (!id || CARD[id].token) return null;
    for (let k = 0; k < Number(m[2][i + 4]); k++) cards.push(id);
  }
  if (cards.length > 60) return null;
  let name = 'Imported deck';
  try { name = decodeURIComponent(m[3]).slice(0, 40) || name; } catch { /* keep default */ }
  return { name, warden, cards };
}
