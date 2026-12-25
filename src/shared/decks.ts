import { CARD } from './cards.ts';
import { RULES } from './rules.ts';
import { SITE } from './sites.ts';
import type { Deck, Order, WickOrder } from './types.ts';
import { WARDEN } from './wardens.ts';

export const WICK_ORDERS: readonly WickOrder[] = ['kiln', 'moss', 'tide', 'hush'];
/** "3 id id 2 id": each number sets the copies for the ids after it. */
const list = (s: string): string[] => {
  let n = 1;
  return s.trim().split(/\s+/).flatMap((w) => (/^\d$/.test(w) ? ((n = Number(w)), []) : new Array<string>(n).fill(w)));
};

export const STARTER_DECKS: Deck[] = [
  { name: 'Hot Hands', warden: 'marl-osterby', companion: 'brindle-the-kiln-cat', wicks: { kiln: 8, tide: 4 }, sites: ['whistling-arch', 'ash-pit', 'crooked-beacon'],
    cards: list(`3 bellows-hand crackle-hound anvil-sister stray-ember squall-gull causeway-dog
      2 shell-pedlar kindling-wren slag-boar clinker-imp bank-the-fire hammer-chorus open-the-kiln the-long-spoon red-tongs road-tinker
      1 sparrow-bomb`) },
  { name: 'Slow Green', warden: 'wenna-loambridge', companion: 'old-burdock', wicks: { moss: 8, hush: 4 }, sites: ['peat-hollow', 'shearers-fold', 'tumbled-cairn'],
    cards: list(`3 lichen-toad berry-scout ring-oak thorn-hedge spore-gatherer bracken-ram
      2 hedge-sapling nut-hoarder taproot graft-upon-graft hollow-oak-bear bark-poultice masked-mourner crows-due tramping-scholar tollgate-twins
      1 the-old-growth`) },
  { name: 'Night Ferry', warden: 'tamsin-eelwright', companion: 'pilchard-and-oar', wicks: { tide: 8, moss: 4 }, sites: ['drowned-causeway', 'moth-gate', 'gossip-well'],
    cards: list(`3 reed-otter reed-raft marsh-pike squall-gull lock-keeper causeway-dog lichen-toad
      2 tide-reader undertow-eel shell-pedlar turn-the-tide back-to-the-sea cairn-mason peat-ox hollow-oak-bear
      1 last-ferry two-currents`) },
  { name: 'Low Bell', warden: 'ivo-duskwell', companion: 'the-sexton-crow', wicks: { hush: 8, kiln: 4 }, sites: ['quiet-acre', 'tumbled-cairn', 'ash-pit'],
    cards: list(`3 tallow-moth wick-trimmer marrow-leech masked-mourner fen-bellringer kindling-wren
      2 pall-bearer night-porter bier-crow fog-shepherd open-the-kiln stray-ember moth-eaten-psalm ninth-toll causeway-dog the-long-quiet
      1 peat-ox`) },
];

/** Orders a warden's deck may use. */
export const legalOrdersFor = (warden: string): Order[] => [...(WARDEN[warden]?.orders ?? []), 'wayfarer'];

export function validateDeck(deck: unknown): { ok: true; deck: Deck } | { ok: false; error: string } {
  const no = (error: string) => ({ ok: false as const, error });
  try {
    if (typeof deck !== 'object' || deck === null || Array.isArray(deck)) return no('That is not a deck.');
    const own = (o: object, k: string): unknown => (Object.hasOwn(o, k) ? (o as Record<string, unknown>)[k] : undefined);
    const name = own(deck, 'name'), warden = own(deck, 'warden'), companion = own(deck, 'companion'), cards = own(deck, 'cards'), wicks = own(deck, 'wicks'), sites = own(deck, 'sites');
    if (typeof name !== 'string') return no('The deck needs a name.');
    if (typeof warden !== 'string' || !WARDEN[warden]) return no('Choose a warden.');
    if (typeof companion !== 'string' || CARD[companion]?.companionOf !== warden) return no("Choose the warden's companion.");
    if (!Array.isArray(cards) || cards.length > RULES.deckMax - 1) return no(`A deck has at most ${RULES.deckMax} cards.`);
    if (cards.length + 1 < RULES.deckMin) return no(`A deck has at least ${RULES.deckMin} cards, companion included.`);
    const orders = legalOrdersFor(warden), clean: string[] = [], count = new Map<string, number>([[companion, 1]]);
    let keepsakes = 0;
    for (let i = 0; i < cards.length; i++) {
      const id: unknown = cards[i], def = typeof id === 'string' ? CARD[id] : undefined;
      if (!def || def.token) return no('The deck has an unknown card.');
      if (!orders.includes(def.order)) return no("Use the warden's two orders and wayfarers only.");
      if (def.keepsakeOf && def.keepsakeOf !== warden) return no(`${def.name} belongs to another warden.`);
      if (def.keepsakeOf && ++keepsakes > RULES.keepsakes) return no(`At most ${RULES.keepsakes} keepsakes in a deck.`);
      const n = (count.get(def.id) ?? 0) + 1;
      if (n > 1 && def.keywords?.singular) return no(`${def.name} is singular: one copy only.`);
      if (n > RULES.maxCopies) return no(`At most ${RULES.maxCopies} copies of ${def.name}.`);
      count.set(def.id, n);
      clean.push(def.id);
    }
    if (typeof wicks !== 'object' || wicks === null) return no('Choose your wicks.');
    const burn: Deck['wicks'] = {};
    let total = 0;
    for (const o of WICK_ORDERS) {
      const n = own(wicks, o) ?? 0;
      if (typeof n !== 'number' || !Number.isInteger(n) || n < 0 || n > RULES.wicks) return no('Choose your wicks.');
      if (n && !orders.includes(o)) return no("Wicks must be of the warden's orders.");
      if (n) burn[o] = n;
      total += n;
    }
    if (total !== RULES.wicks) return no(`A deck has exactly ${RULES.wicks} wicks.`);
    if (!Array.isArray(sites) || sites.length !== RULES.deckSites) return no(`Choose ${RULES.deckSites} cairns.`);
    const places = [0, 1, 2].map((i) => sites[i] as unknown);
    if (!places.every((x): x is string => typeof x === 'string' && !!SITE[x]) || new Set(places).size !== places.length) return no(`Choose ${RULES.deckSites} different cairns.`);
    const label = Array.from(name.slice(0, 400).replace(/[\p{C}\p{Zl}\p{Zp}]/gu, '').trim()).slice(0, RULES.maxDeckName).join('');
    return { ok: true, deck: { name: label || 'Deck', warden, companion, cards: clean, wicks: burn, sites: places } };
  } catch {
    return no('That is not a deck.');
  }
}
