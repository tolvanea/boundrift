import { useMemo, useRef, useState } from 'preact/hooks';
import type { CardDef, Order } from '../../shared/types.ts';
import { CARD, CARDS } from '../../shared/cards.ts';
import { cardFits, legalOrdersFor, validateDeck } from '../../shared/decks.ts';
import { RULES } from '../../shared/rules.ts';
import { SITES } from '../../shared/sites.ts';
import type { Deck } from '../../shared/types.ts';
import { WARDEN, WARDENS } from '../../shared/wardens.ts';
import { Moor } from '../art/Scene.tsx';
import { go } from '../lib/router.ts';
import { chooseDeck, customDecks, decodeDeck, encodeDeck, plain, repair, saveDecks, starters, type SavedDeck } from '../lib/store.ts';
import { CardDetail, CardFace, ORDER_NAME, Portrait, WardenDetail } from '../ui/Card.tsx';
import { CopyButton, Sheet } from '../ui/bits.tsx';
import { Icon } from '../ui/Icon.tsx';

const ORDERS: Order[] = ['kiln', 'moss', 'tide', 'hush', 'body', 'order', 'wayfarer'];
const POOL = CARDS.filter(c => !c.token);
const newId = () => 'd' + Date.now().toString(36) + Math.floor(Math.random() * 1296).toString(36);
const byCost = (a: string, b: string) => CARD[a].cost - CARD[b].cost || CARD[a].name.localeCompare(CARD[b].name);

export function Decks() {
  const [mine, setMine] = useState<SavedDeck[]>(customDecks);
  const [id, setId] = useState(() => customDecks()[0]?.id ?? starters[0].id);
  const [order, setOrder] = useState<Order | 'legal'>('legal'), [cost, setCost] = useState(-1), [type, setType] = useState(''), [q, setQ] = useState('');
  const [sheet, setSheet] = useState<'import' | 'export' | 'delete' | 'warden' | null>(null), [look, setLook] = useState<CardDef | null>(null);
  const [say, setSay] = useState(''), [tab, setTab] = useState<'cards' | 'deck'>('cards');
  const timer = useRef(0);
  const tell = (s: string) => { setSay(s); clearTimeout(timer.current); timer.current = window.setTimeout(() => setSay(''), 2800); };
  const deck = [...starters, ...mine].find(d => d.id === id) ?? starters[0];
  const locked = deck.id.startsWith('starter-');
  const put = (list: SavedDeck[]) => { setMine(list); saveDecks(list); };
  const edit = (change: Partial<SavedDeck>) => put(mine.map(d => (d.id === deck.id ? { ...d, ...change } : d)));
  const add = (d: Parameters<typeof repair>[0]) => { const n = { ...repair(d), id: newId() }; put([...mine, n]); setId(n.id); return n; };
  const copy = () => { add({ ...deck, name: `${deck.name} copy`.slice(0, RULES.maxDeckName) }); tell('Copied. This one is yours to change.'); };
  const count = useMemo(() => { const m = new Map<string, number>(); for (const c of deck.cards) m.set(c, (m.get(c) ?? 0) + 1); return m; }, [deck]);
  const size = deck.cards.length + 1;
  const legal = legalOrdersFor(deck.warden), valid = validateDeck(plain(deck));
  const list = POOL.filter(c => (order === 'legal' ? cardFits(c, legal) : c.order === order) && (cost < 0 || (cost === 7 ? c.cost >= 7 : c.cost === cost)) && (!type || c.type === type) && (!q || `${c.name} ${c.text} ${Object.keys(c.keywords ?? {}).join(' ')} ${c.speed}`.toLowerCase().includes(q.toLowerCase())))
    .sort((a, b) => ORDERS.indexOf(a.order) - ORDERS.indexOf(b.order) || byCost(a.id, b.id));
  const plus = (c: CardDef) => {
    if (locked) return tell('Starter decks stay as they are. Copy it to make changes.');
    if (!cardFits(c, legal)) return tell(`${WARDEN[deck.warden].name} uses ${ORDER_NAME[legal[0]]}, ${ORDER_NAME[legal[1]]} and Colorless cards.`);
    if (c.keepsakeOf && c.keepsakeOf !== deck.warden) return tell(`${c.name} belongs to ${WARDEN[c.keepsakeOf].name}.`);
    if (c.keepsakeOf && deck.cards.filter(x => CARD[x].keepsakeOf).length >= RULES.keepsakes) return tell(`At most ${RULES.keepsakes} Signature cards in a deck.`);
    if (c.keywords?.singular && count.get(c.id)) return tell(`${c.name} is Unique: one copy only.`);
    if ((count.get(c.id) ?? 0) + (c.id === deck.companion ? 1 : 0) >= RULES.maxCopies) return tell(`At most ${RULES.maxCopies} copies of each card.`);
    if (size >= RULES.deckMax) return tell(`The deck is full (${RULES.deckMax} cards).`);
    edit({ cards: [...deck.cards, c.id] });
  };
  const minus = (cid: string) => { if (locked) return tell('Starter decks stay as they are. Copy it to make changes.'); const i = deck.cards.lastIndexOf(cid); if (i >= 0) edit({ cards: deck.cards.filter((_, k) => k !== i) }); };
  const curve = Array.from({ length: 8 }, (_, i) => deck.cards.filter(c => (i === 7 ? CARD[c].cost >= 7 : CARD[c].cost === i)).length).slice(1), top = Math.max(4, ...curve);
  return (
    <div class="page decks"><Moor round={2} />
      <header class="deck-head"><button class="btn" onClick={() => go('/')}><Icon name="back" />Start</button><h1>Decks</h1>
        <div class="seg phone-only"><button aria-pressed={tab === 'cards'} onClick={() => setTab('cards')}>Cards</button><button aria-pressed={tab === 'deck'} onClick={() => setTab('deck')}>Deck {size}/{RULES.deckMin}</button></div></header>
      <div class={`deck-grid tab-${tab}`}>
        <section class="panel collection">
          <div class="filters">
            <div class="seg" role="group" aria-label="Domain"><button aria-pressed={order === 'legal'} onClick={() => setOrder('legal')}>Allowed</button>{ORDERS.map(o => <button key={o} class={`o-${o}`} aria-pressed={order === o} onClick={() => setOrder(o)}>{ORDER_NAME[o]}</button>)}</div>
            <select aria-label="Type" value={type} onChange={e => setType(e.currentTarget.value)}><option value="">All types</option><option value="unit">Units</option><option value="rite">Spells</option><option value="tool">Gear</option></select>
            <select aria-label="Cost" value={cost} onChange={e => setCost(Number(e.currentTarget.value))}><option value={-1}>Any cost</option>{[1, 2, 3, 4, 5, 6].map(n => <option key={n} value={n}>Cost {n}</option>)}<option value={7}>Cost 7 or more</option></select>
            <input type="search" placeholder="Search name or text" aria-label="Search" value={q} onInput={e => setQ(e.currentTarget.value)} />
          </div>
          <div class="cards">{list.map(c => {
            const n = count.get(c.id) ?? 0;
            return <div class={`pool ${n ? 'has' : ''} ${cardFits(c, legal) ? '' : 'off'}`} key={c.id}>
              <button class="pool-card" aria-label={`Add ${c.name}`} onClick={() => plus(c)} onContextMenu={e => { e.preventDefault(); setLook(c); }}><CardFace def={c} size="list" /></button>
              <div class="pool-foot"><button class="step" aria-label={`Remove one ${c.name}`} disabled={!n} onClick={() => minus(c.id)}>−</button><span>{n} of {c.keywords?.singular ? 1 : RULES.maxCopies}</span><button class="step" aria-label={`Add one ${c.name}`} onClick={() => plus(c)}>+</button><button class="step look" aria-label={`Read ${c.name}`} onClick={() => setLook(c)}><Icon name="book" /></button></div></div>;
          })}{!list.length && <p class="soft">No card matches these filters.</p>}</div>
        </section>
        <aside class="panel deck-side">
          <label class="field"><span>Deck</span><select value={deck.id} onChange={e => setId(e.currentTarget.value)}><optgroup label="Starter decks">{starters.map(d => <option key={d.id} value={d.id}>{d.name}</option>)}</optgroup>{mine.length > 0 && <optgroup label="Your decks">{mine.map(d => <option key={d.id} value={d.id}>{d.name || 'Unnamed'}</option>)}</optgroup>}</select></label>
          <div class="row tight"><button class="btn small" onClick={copy}>{locked ? 'Copy to edit' : 'Copy'}</button><button class="btn small" onClick={() => add({ name: 'New deck', warden: deck.warden, companion: deck.companion, cards: [] })}>New</button><button class="btn small" onClick={() => setSheet('import')}>Import</button><button class="btn small" onClick={() => setSheet('export')}>Export</button>{!locked && <button class="btn small danger" onClick={() => setSheet('delete')}>Delete</button>}</div>
          {!locked && <label class="field"><span>Name</span><input value={deck.name} maxLength={RULES.maxDeckName} onInput={e => edit({ name: e.currentTarget.value })} /></label>}
          <button class={`warden-pick o-${WARDEN[deck.warden].orders[0]}`} onClick={() => setSheet('warden')}><Portrait warden={deck.warden} /><span><b>{WARDEN[deck.warden].name}</b><small>{locked ? 'Read about this legend' : 'Change legend'}</small></span></button>
          <div class="extra sites"><small>Chosen Champion</small>{CARDS.filter(x => x.companionOf === deck.warden && (!locked || x.id === deck.companion)).map(x => <button key={x.id} class={`site-chip ${x.id === deck.companion ? 'on' : ''}`} aria-pressed={x.id === deck.companion} title={x.text} onClick={() => { if (locked || x.id === deck.companion) return setLook(x); if ((count.get(x.id) ?? 0) >= RULES.maxCopies) return tell(`Take one ${x.name} out of the deck first.`); edit({ companion: x.id }); tell(x.text || x.name); }}>{x.name}</button>)}</div>
          <div class="extra"><small>Runes</small>{WARDEN[deck.warden].orders.map((o, k) => <span key={o} class={`o-${o} wick-count`}><i class={`mark o-${o}`} />{ORDER_NAME[o]} {deck.wicks[o] ?? 0}{!locked && <button class="step" aria-label={`One more ${ORDER_NAME[o]} rune`} disabled={(deck.wicks[o] ?? 0) >= RULES.wicks} onClick={() => { const n = (deck.wicks[o] ?? 0) + 1, b = WARDEN[deck.warden].orders[1 - k]; edit({ wicks: { [o]: n, [b]: RULES.wicks - n } }); }}>+</button>}</span>)}</div>
          <div class="extra sites"><small>Battlefields: {deck.sites.length} of {RULES.deckSites}</small>{SITES.filter(x => !locked || deck.sites.includes(x.id)).map(x => { const on = deck.sites.includes(x.id); return <button key={x.id} class={`site-chip ${on ? 'on' : ''}`} aria-pressed={on} title={x.text} onClick={() => { if (locked) return tell(x.text); if (!on && deck.sites.length >= RULES.deckSites) return tell('Take one battlefield out first.'); edit({ sites: on ? deck.sites.filter(y => y !== x.id) : [...deck.sites, x.id] }); if (!on) tell(x.text); }}>{x.name}</button>; })}</div>
          <div class="curve" role="img" aria-label={`Cards by cost: ${curve.map((n, i) => `${i + 1}${i === 6 ? ' or more' : ''}: ${n}`).join(', ')}`}>{curve.map((n, i) => <span key={i}><i>{n || ''}</i><b style={{ height: `${(n / top) * 34}px` }} /><small>{i + 1}{i === 6 ? '+' : ''}</small></span>)}</div>
          <ul class="deck-list">{[...count.keys()].sort(byCost).map(c => <li key={c} class={`o-${CARD[c].order} ${cardFits(CARD[c], legal) ? '' : 'bad'}`}><button class="dl-name" onClick={() => setLook(CARD[c])}><i>{CARD[c].cost}</i>{CARD[c].name}</button><span>×{count.get(c)}</span><button class="step" aria-label={`Remove one ${CARD[c].name}`} disabled={locked} onClick={() => minus(c)}>−</button></li>)}{!deck.cards.length && <li class="soft">Click cards to add them.</li>}</ul>
          <div class={`validity ${valid.ok ? 'good' : ''}`} role="status"><b>{size}/{RULES.deckMin}</b> {valid.ok ? 'Ready to play.' : valid.error}</div>
          <button class="btn go" disabled={!valid.ok} onClick={() => { chooseDeck(deck.id); go('/'); }}>Play with this deck</button>
        </aside>
      </div>
      {say && <div class="toast" role="status">{say}</div>}
      {look && <Sheet title={look.name} onClose={() => setLook(null)}><CardDetail def={look} /></Sheet>}
      {sheet === 'warden' && <Sheet title="Champion Legends" onClose={() => setSheet(null)} wide><div class="warden-grid">{WARDENS.map(w => <div key={w.id} class={`warden-choice ${w.id === deck.warden ? 'on' : ''}`}><WardenDetail id={w.id} /><button class="btn small" disabled={locked || w.id === deck.warden} onClick={() => { edit(repair({ name: deck.name, warden: w.id, cards: deck.cards })); setSheet(null); }}>{w.id === deck.warden ? 'Chosen' : 'Choose'}</button></div>)}</div>{locked && <p class="soft">Copy this starter deck to change its legend.</p>}</Sheet>}
      {sheet === 'delete' && <Sheet title={`Delete ${deck.name}?`} onClose={() => setSheet(null)}><p>The deck is removed from this browser. This cannot be undone.</p><div class="row"><button class="btn danger" onClick={() => { put(mine.filter(d => d.id !== deck.id)); setId(starters[0].id); setSheet(null); }}>Delete</button><button class="btn" onClick={() => setSheet(null)}>Keep it</button></div></Sheet>}
      {sheet === 'export' && <Sheet title="Deck code" onClose={() => setSheet(null)}><p>Anyone can paste this into Import.</p><textarea class="code" readOnly rows={4} value={encodeDeck(deck)} onFocus={e => e.currentTarget.select()} /><CopyButton text={encodeDeck(deck)} label="Copy code" /></Sheet>}
      {sheet === 'import' && <Import onClose={() => setSheet(null)} onDeck={d => { add(d); setSheet(null); tell('Deck imported.'); }} />}
    </div>
  );
}
function Import({ onClose, onDeck }: { onClose: () => void; onDeck: (d: Deck) => void }) {
  const [code, setCode] = useState(''), [bad, setBad] = useState(false);
  return <Sheet title="Import a deck" onClose={onClose}><p>Paste a deck code. It starts with RB1.</p><textarea class="code" rows={4} value={code} aria-label="Deck code" onInput={e => { setCode(e.currentTarget.value); setBad(false); }} />
    {bad && <p class="error" role="alert">That code cannot be read. Check that all of it was copied.</p>}
    <button class="btn go" disabled={!code.trim()} onClick={() => { const d = decodeDeck(code); if (d) onDeck(d); else setBad(true); }}>Import</button></Sheet>;
}
