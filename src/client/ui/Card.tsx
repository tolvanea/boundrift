import type { ComponentChildren } from 'preact';
import type { CardDef, Fee, Keywords, UnitInst } from '../../shared/types.ts';
import { CARD } from '../../shared/cards.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { cardArt, blockArt } from '../art/compose.ts';
import { KEYWORD_TEXT, keywordLabel, TRIGGER_TEXT } from '../match/text.ts';
import { Icon } from './Icon.tsx';

export const ORDER_NAME = { kiln: 'Kiln', moss: 'Moss', tide: 'Tide', hush: 'Hush', wayfarer: 'Wayfarer' } as const;

/** Trigger words are set in bold; everything stays plain text. */
export function RulesText({ text }: { text: string }) {
  const parts = text.split(/\b(Arrive|Last Light|Dawn|Dusk|Take|Hold|Attack|Defend|Chorus)(?=:)/);
  return <>{parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p))}</>;
}
const list = (k: Keywords | undefined): [string, number][] => Object.entries(k ?? {}).filter(([, n]) => n > 0);
const Keys = ({ keys }: { keys: [string, number][] }) => <span class="keys">{keys.map(([k, n]) => <span class="key" key={k}><Icon name={k} />{keywordLabel(k, n)}</span>)}</span>;
/** Marks of the card's order that must be paid with glints. */
export const Marks = ({ n, order }: { n: number; order: string }) => <>{Array.from({ length: n }, (_, i) => <i key={i} class={`mark o-${order}`} />)}</>;
const Price = ({ fee, order }: { fee: Fee; order: string }) => <span class="mini-cost">{fee.cost > 0 && <><Icon name="ember" />{fee.cost}</>}<Marks n={fee.marks} order={order} /></span>;
/** Keywords a tool passes on to the unit that carries it. */
const GIVEN = ['guard', 'lag', 'roam', 'charge', 'brace', 'wary', 'forage'];
const speeds = (def: CardDef): [string, number][] => (def.speed === 'plain' ? [] : [[def.speed, 1]]);

/** `power` is what a unit is worth right now; without it the printed number is shown. */
export function CardFace({ def, size = 'hand', power, dim }: { def: CardDef; size?: 'hand' | 'big' | 'list'; power?: number; dim?: boolean }) {
  const keys = [...speeds(def), ...list(def.keywords)];
  return (
    <div class={`card card-${size} o-${def.order} t-${def.type} ${dim ? 'dim' : ''}`}>
      <div class="card-art"><img src={cardArt(def.id, def.motif, def.order)} alt="" draggable={false} /></div>
      <span class="cost" aria-label={`Cost ${def.cost}${def.marks ? ` and ${def.marks} ${def.order} glint` : ''}`}><Icon name="ember" /><b>{def.cost}</b><Marks n={def.marks} order={def.order} /></span>
      <div class="card-name">{def.name}</div>
      <div class="card-body">
        {keys.length > 0 && <Keys keys={keys} />}
        {def.text && <p><RulesText text={def.text} /></p>}
        {def.stir && <p><b>Stir</b> <Price fee={def.stir} order={def.order} /></p>}
        {def.echo && <p><b>Echo</b> <Price fee={def.echo} order={def.order} /></p>}
        {def.ebb && <p><b>Ebb</b> <Price fee={def.ebb} order={def.order} /></p>}
        {def.fit && size !== 'hand' && <p><b>Fit</b> <Price fee={def.fit} order={def.order} />: +{def.power} power{Object.keys(def.keywords ?? {}).some(k => GIVEN.includes(k)) ? ' and its keywords' : ''}.</p>}
      </div>
      <div class="card-foot">
        {def.type === 'unit' ? <Stat v={power ?? def.power!} base={def.power!} /> : <span class="rite-tag">{def.type === 'tool' ? 'Tool' : 'Rite'}</span>}
        <span class="order-tag">{size === 'big' ? `${ORDER_NAME[def.order]}${def.token ? ' · token' : def.companionOf ? ' · companion' : def.keepsakeOf ? ' · keepsake' : ''}` : ''}</span>
      </div>
    </div>
  );
}
export function Stat({ v, base }: { v: number; base: number }) {
  return <span class={`stat stat-power ${v < base ? 'down' : v > base ? 'up' : ''}`} aria-label={`power ${v}`}><b>{v}</b></span>;
}

/** Big readable version with the meaning of every word on it. */
export function CardDetail({ def, unit, power, extra }: { def: CardDef; unit?: UnitInst; power?: number; extra?: ComponentChildren }) {
  const fees = (['stir', 'echo', 'ebb'] as const).flatMap((k): [string, number][] => (def[k] ? [[k, 1]] : []));
  const keys = [...speeds(def), ...list(def.keywords), ...list(unit?.tempKeywords), ...fees];
  const triggers = Object.keys(TRIGGER_TEXT).filter(t => def.text.includes(t + ':'));
  return (
    <div class="detail">
      <CardFace def={def} size="big" power={power} />
      {(keys.length > 0 || triggers.length > 0 || unit || def.keepsakeOf || extra) && <div class="detail-notes">
        {unit && <p><b>Now:</b> {power} power{unit.damage ? `, ${unit.damage} damage` : ''}{unit.notch ? ', notched' : ''}{unit.dazed ? ', dazed' : ''}{unit.stirred ? ', stirred' : ''}{unit.spent ? ', spent' : ', ready'}.</p>}
        {unit?.tools.map(t => <p key={t.uid}><b>{CARD[t.def].name}</b> fitted</p>)}
        {keys.map(([k, n]) => <p key={k}><b>{keywordLabel(k, n)}</b> {KEYWORD_TEXT[k]}</p>)}
        {triggers.map(t => <p key={t}><b>{t}</b> {TRIGGER_TEXT[t]}.</p>)}
        {def.keepsakeOf && <p><b>Keepsake</b> Only for {WARDEN[def.keepsakeOf].name}'s decks, 3 keepsakes in all.</p>}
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
      <p><b>{w.power.name}</b> <span class="mini-cost"><Icon name="ember" />{w.power.cost}</span> {w.power.speed === 'plain' ? '' : `${w.power.speed}, `}spends the warden. {w.power.text}</p>
      <p><b>{w.passive.name}</b> {w.passive.text}</p>
    </div>
  );
}
export function Portrait({ warden }: { warden: string }) {
  const w = WARDEN[warden];
  return w ? <img class="portrait" src={blockArt(w.id, w.motif, w.orders[0])} alt="" draggable={false} /> : null;
}
export const cardOf = (id: string): CardDef | undefined => CARD[id];
