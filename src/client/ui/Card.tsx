import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';
import type { CardDef, Fee, Keywords, UnitInst } from '../../shared/types.ts';
import { CARD } from '../../shared/cards.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { cardArt, blockArt, fullCard } from '../art/compose.ts';
import { KEYWORD_TEXT, keywordLabel, TRIGGER_TEXT } from '../match/text.ts';
import { Icon } from './Icon.tsx';
import { DOMAIN_NAME } from '../../shared/domains.ts';
import { useCardTextOverlay } from '../lib/cardText.ts';

export const ORDER_NAME = DOMAIN_NAME;

/** Trigger words are set in bold; everything stays plain text. */
export function RulesText({ text }: { text: string }) {
  const parts = text.split(/\b(Deathknell|Arrive|Last Light|Dawn|Dusk|Conquer|Take|Hold|Attack|Defend|Legion|Chorus)(?=:)/);
  return <>{parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p))}</>;
}
const list = (k: Keywords | undefined): [string, number][] => Object.entries(k ?? {}).filter(([, n]) => n > 0);
const Keys = ({ keys }: { keys: [string, number][] }) => <span class="keys">{keys.map(([k, n]) => <span class="key" key={k}><Icon name={k} />{keywordLabel(k, n)}</span>)}</span>;
/** Domain Power symbols that must be paid by recycling runes. */
export const Marks = ({ n, order }: { n: number; order: string }) => <>{Array.from({ length: n }, (_, i) => <i key={i} class={`mark o-${order}`} />)}</>;
const Price = ({ fee, order }: { fee: Fee; order: string }) => <span class="mini-cost">{fee.cost > 0 && <><Icon name="ember" />{fee.cost}</>}<Marks n={fee.marks} order={order} /></span>;
/** Keywords an Equipment card passes to its attached unit. */
const GIVEN = ['guard', 'lag', 'roam', 'charge', 'brace', 'wary', 'forage'];
const speeds = (def: CardDef): [string, number][] => (def.speed === 'plain' ? [] : [[def.speed, 1]]);

/** `power` is effective Might; without it the printed Might is shown. */
export function CardFace({ def, size = 'hand', power, dim }: { def: CardDef; size?: 'hand' | 'big' | 'list'; power?: number; dim?: boolean }) {
  const textOverlay = useCardTextOverlay();
  const keys = [...speeds(def), ...list(def.keywords)];
  const body = useRef<HTMLDivElement>(null);
  const [truncated, setTruncated] = useState(false);
  useLayoutEffect(() => {
    const el = body.current;
    if (!el) return;
    const check = () => setTruncated(el.scrollHeight > el.clientHeight + 1);
    check();
    const observer = new ResizeObserver(check);
    observer.observe(el);
    for (const child of Array.from(el.children)) observer.observe(child);
    return () => observer.disconnect();
  }, [def, size]);
  return (
    <div class={`card card-${size} o-${def.order} t-${def.type} ${dim ? 'dim' : ''}`}>
      <div class="card-art"><img class={textOverlay ? '' : 'full-card-image'} src={textOverlay ? cardArt(def.id, def.motif, def.order) : fullCard(def.id)} alt={textOverlay ? '' : `${def.name}. ${def.text}`} draggable={false} /></div>
      <span class="cost" aria-label={`${def.cost} Energy${def.marks ? ` and ${def.marks} ${ORDER_NAME[def.order]} Power` : ''}`}><Icon name="ember" /><b>{def.cost}</b><Marks n={def.marks} order={def.order} /></span>
      <div class="card-text">
        <div class="card-name">{def.name}</div>
        <div ref={body} class={`card-body${truncated ? ' truncated' : ''}`}>
          {keys.length > 0 && <Keys keys={keys} />}
          {def.text && <p><RulesText text={def.text} /></p>}
          {def.stir && <p><b>Empower</b> <Price fee={def.stir} order={def.order} /></p>}
          {def.echo && <p><b>Repeat</b> <Price fee={def.echo} order={def.order} /></p>}
          {def.ebb && <p><b>Flow</b> <Price fee={def.ebb} order={def.order} /></p>}
          {def.fit && size !== 'hand' && <p><b>Equip</b> <Price fee={def.fit} order={def.order} />: +{def.power} Might{Object.keys(def.keywords ?? {}).some(k => GIVEN.includes(k)) ? ' and its keywords' : ''}.</p>}
        </div>
        <div class="card-foot">
          {def.type === 'unit' ? <Stat v={power ?? def.power!} base={def.power!} /> : <span class="rite-tag">{def.type === 'tool' ? 'Gear' : 'Spell'}</span>}
          <span class="order-tag">{size === 'big' ? `${ORDER_NAME[def.order]}${def.code ? ` · ${def.code}` : ''}${def.token ? ' · token' : def.companionOf ? ' · chosen champion' : def.keepsakeOf ? ' · signature' : ''}` : ''}</span>
        </div>
      </div>
    </div>
  );
}
export function Stat({ v, base }: { v: number; base: number }) {
  return <span class={`stat stat-power ${v < base ? 'down' : v > base ? 'up' : ''}`} aria-label={`Might ${v}`}><b>{v}</b></span>;
}

/** The official scan plus live state and keyword explanations. */
export function CardDetail({ def, unit, power, extra }: { def: CardDef; unit?: UnitInst; power?: number; extra?: ComponentChildren }) {
  const fees = (['stir', 'echo', 'ebb'] as const).flatMap((k): [string, number][] => (def[k] ? [[k, 1]] : []));
  const keys = [...speeds(def), ...list(def.keywords), ...list(unit?.tempKeywords), ...fees];
  const triggers = Object.keys(TRIGGER_TEXT).filter(t => def.text.includes(t + ':') || def.text.includes(`[${t}]`));
  return (
    <div class="detail">
      <img class="official-full" src={fullCard(def.id)} alt={`${def.name}. ${def.text}`} draggable={false} />
      {(keys.length > 0 || triggers.length > 0 || unit || def.keepsakeOf || extra) && <div class="detail-notes">
        {unit && <p><b>Now:</b> {power} Might{unit.damage ? `, ${unit.damage} damage` : ''}{unit.notch > 0 ? `, ${unit.notch} buff${unit.notch === 1 ? '' : 's'}` : ''}{unit.dazed ? ', stunned' : ''}{unit.stirred ? ', empowered' : ''}{unit.spent ? ', exhausted' : ', ready'}.</p>}
        {unit?.tools.map(t => <p key={t.uid}><b>{CARD[t.def].name}</b> attached</p>)}
        {keys.map(([k, n]) => <p key={k}><b>{keywordLabel(k, n)}</b> {KEYWORD_TEXT[k]}</p>)}
        {triggers.map(t => <p key={t}><b>{t}</b> {TRIGGER_TEXT[t]}.</p>)}
        {def.keepsakeOf && <p><b>Signature</b> Only for {WARDEN[def.keepsakeOf].name}'s decks, 3 Signature cards in all.</p>}
        {extra}
      </div>}
    </div>
  );
}
export function WardenDetail({ id }: { id: string }) {
  const w = WARDEN[id];
  return (
    <div class={`warden-detail o-${w.orders[0]}`}>
      <div class="wd-head"><Portrait warden={id} /><div><h3>{w.name}</h3><span>{w.title} · {ORDER_NAME[w.orders[0]]} and {ORDER_NAME[w.orders[1]]}</span></div></div>
      {w.power && <p><b>{w.power.name}</b> <span class="mini-cost"><Icon name="ember" />{w.power.cost}</span> {w.power.speed === 'plain' ? '' : `${keywordLabel(w.power.speed, 1)}, `}exhaust the legend. {w.power.text}</p>}
      {w.passive && <p><b>{w.passive.name}</b> {w.passive.text}</p>}
    </div>
  );
}
export function Portrait({ warden }: { warden: string }) {
  const w = WARDEN[warden];
  return w ? <img class="portrait" src={blockArt(w.id, w.motif, w.orders[0])} alt={w.name} draggable={false} /> : null;
}
export const cardOf = (id: string): CardDef | undefined => CARD[id];
