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
    cards: list(`3 bellows-hand crackle-hound anvil-sister stray-ember squall-gull causeway-dog shell-pedlar
      2 kindling-wren slag-boar last-coal hammer-chorus open-the-kiln reed-otter red-tongs long-stick-drover back-to-the-sea`) },
  { name: 'Slow Green', warden: 'wenna-loambridge', companion: 'old-burdock', wicks: { moss: 8, hush: 4 }, sites: ['peat-hollow', 'shearers-fold', 'tumbled-cairn'],
    cards: list(`3 hedge-sapling lichen-toad nut-hoarder thorn-hedge spore-gatherer bracken-ram taproot
      2 late-bloomer hollow-oak-bear bark-poultice a-wet-spring wick-trimmer masked-mourner crows-due tollgate-twins hazel-crook`) },
  { name: 'Night Ferry', warden: 'tamsin-eelwright', companion: 'pilchard-and-oar', wicks: { tide: 8, moss: 4 }, sites: ['drowned-causeway', 'moth-gate', 'gossip-well'],
    cards: list(`3 reed-otter reed-raft one-legged-heron squall-gull lock-keeper lichen-toad causeway-dog
      2 undertow-eel fair-crossing turn-the-tide rain-all-week back-to-the-sea nut-hoarder bark-poultice cairn-mason peat-ox`) },
  { name: 'Low Bell', warden: 'ivo-duskwell', companion: 'the-sexton-crow', wicks: { hush: 8, kiln: 4 }, sites: ['quiet-acre', 'tumbled-cairn', 'ash-pit'],
    cards: list(`3 tallow-moth wick-trimmer marrow-leech masked-mourner fen-bellringer kindling-wren stray-ember
      2 bier-crow fog-shepherd pinch-the-wick crows-due hold-your-breath the-long-quiet crackle-hound tollgate-twins good-thick-coat`) },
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
    for (let i = 0; i < cards.length; i++) {
      const id: unknown = cards[i], def = typeof id === 'string' ? CARD[id] : undefined;
      if (!def || def.token) return no('The deck has an unknown card.');
      if (!orders.includes(def.order)) return no("Use the warden's two orders and wayfarers only.");
      if (def.companionOf && def.companionOf !== warden) return no(`${def.name} follows another warden.`);
      const n = (count.get(def.id) ?? 0) + 1;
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
