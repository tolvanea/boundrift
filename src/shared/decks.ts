import { CARD } from './cards.ts';
import { RULES } from './rules.ts';
import type { Deck, Order } from './types.ts';
import { WARDEN } from './wardens.ts';

const twice = (s: string): string[] => s.trim().split(/\s+/).flatMap((id) => [id, id]);

export const STARTER_DECKS: Deck[] = [
  { name: 'Hot Hands', warden: 'marl-osterby', cards: twice(`kindling-wren bellows-hand crackle-hound twice-fired-urn anvil-sister slag-boar chimney-giant
    stray-ember last-coal hammer-chorus open-the-kiln causeway-dog tollgate-twins long-stick-drover peat-ox`) },
  { name: 'Slow Green', warden: 'wenna-loambridge', cards: twice(`hedge-sapling lichen-toad nut-hoarder spore-gatherer thorn-hedge bracken-ram late-bloomer
    hollow-oak-bear stag-of-seven-winters bark-poultice taproot a-wet-spring lamp-oil-seller causeway-dog cairn-mason`) },
  { name: 'Night Ferry', warden: 'tamsin-eelwright', cards: twice(`reed-otter reed-raft one-legged-heron shell-pedlar squall-gull lock-keeper undertow-eel
    sleepwalking-whale fair-crossing rain-all-week back-to-the-sea causeway-dog long-stick-drover night-surveyor peat-ox`) },
  { name: 'Low Bell', warden: 'ivo-duskwell', cards: twice(`tallow-moth wick-trimmer marrow-leech masked-mourner bier-crow fen-bellringer fog-shepherd
    the-uncounted pinch-the-wick crows-due call-them-home the-long-quiet causeway-dog tollgate-twins cairn-mason`) },
];

/** Orders a deck may still draw from, given the cards already in it. */
export function legalOrdersFor(cards: readonly string[], warden: string): Order[] {
  const w = WARDEN[warden];
  if (!w) return ['wayfarer'];
  const second = cards.map((id) => CARD[id]?.order).find((o) => o && o !== 'wayfarer' && o !== w.order);
  const all: Order[] = ['kiln', 'moss', 'tide', 'hush'];
  return [w.order, ...(second ? [second] : all.filter((o) => o !== w.order)), 'wayfarer'];
}

export function validateDeck(deck: unknown): { ok: true; deck: Deck } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  try {
    if (typeof deck !== 'object' || deck === null || Array.isArray(deck)) return no('That is not a deck.');
    const own = (k: string): unknown => (Object.hasOwn(deck, k) ? (deck as Record<string, unknown>)[k] : undefined);
    const name = own('name'), warden = own('warden'), cards = own('cards');
    if (typeof name !== 'string') return no('The deck needs a name.');
    if (typeof warden !== 'string' || !WARDEN[warden]) return no('Choose a warden.');
    if (!Array.isArray(cards) || cards.length !== RULES.deckSize) return no(`A deck has exactly ${RULES.deckSize} cards.`);
    const list: string[] = [], count = new Map<string, number>();
    for (let i = 0; i < RULES.deckSize; i++) {
      const id: unknown = cards[i];
      const def = typeof id === 'string' ? CARD[id] : undefined;
      if (!def || def.token) return no('The deck has an unknown card.');
      const n = (count.get(def.id) ?? 0) + 1;
      if (n > RULES.maxCopies) return no(`At most ${RULES.maxCopies} copies of ${def.name}.`);
      count.set(def.id, n);
      list.push(def.id);
    }
    const orders = legalOrdersFor(list, warden);
    if (list.some((id) => !orders.includes(CARD[id].order))) return no("Use the warden's order, one other order and wayfarers only.");
    const clean = Array.from(name.slice(0, 400).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim()).slice(0, RULES.maxDeckName).join('');
    return { ok: true, deck: { name: clean || 'Deck', warden, cards: list } };
  } catch {
    return no('That is not a deck.');
  }
}
