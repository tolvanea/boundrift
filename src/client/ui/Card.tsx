import type { ComponentChildren } from 'preact';
import type { CardDef, UnitInst } from '../../shared/types.ts';
import { CARD } from '../../shared/cards.ts';
import { effectivePower } from '../../shared/engine.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { cardArt, blockArt } from '../art/compose.ts';
import { KEYWORD_TEXT, TRIGGER_TEXT } from '../match/text.ts';
import { Icon } from './Icon.tsx';

export const ORDER_NAME = { kiln: 'Kiln', moss: 'Moss', tide: 'Tide', hush: 'Hush', wayfarer: 'Wayfarer' } as const;

/** Trigger words are set in bold; everything stays plain text. */
export function RulesText({ text }: { text: string }) {
  const parts = text.split(/\b(Arrive|Last Light|Dawn|Dusk|Hold)(?=:)/);
  return <>{parts.map((p, i) => (i % 2 ? <b key={i}>{p}</b> : p))}</>;
}
const Keys = ({ list }: { list: readonly string[] }) => <span class="keys">{list.map(k => <span class="key" key={k}><Icon name={k} />{k}</span>)}</span>;

export function CardFace({ def, size = 'hand', unit, dim }: { def: CardDef; size?: 'hand' | 'big' | 'list'; unit?: UnitInst; dim?: boolean }) {
  const pw = unit ? effectivePower(unit) : def.power, hp = unit ? unit.health : def.health;
  const keys = unit ? unit.keywords : def.keywords ?? [];
  return (
    <div class={`card card-${size} o-${def.order} t-${def.type} ${dim ? 'dim' : ''}`}>
      <div class="card-art"><img src={cardArt(def.id, def.motif, def.order)} alt="" draggable={false} /></div>
      <span class="cost" aria-label={`Cost ${def.cost}`}><Icon name="ember" /><b>{def.cost}</b></span>
      <div class="card-name">{def.name}</div>
      <div class="card-body">
        {keys.length > 0 && <Keys list={keys} />}
        {def.text && <p><RulesText text={def.text} /></p>}
      </div>
      <div class="card-foot">
        {def.type === 'unit' ? <Stat kind="power" v={pw!} base={def.power!} /> : <span class="rite-tag">Rite</span>}
        <span class="order-tag">{size === 'big' ? `${ORDER_NAME[def.order]}${def.token ? ' · token' : ''}` : ''}</span>
        {def.type === 'unit' && <Stat kind="health" v={hp!} base={def.health!} hurt={!!unit && unit.health < unit.maxHealth} />}
      </div>
    </div>
  );
}
export function Stat({ kind, v, base, hurt }: { kind: 'power' | 'health'; v: number; base: number; hurt?: boolean }) {
  return <span class={`stat stat-${kind} ${hurt || v < base ? 'down' : v > base ? 'up' : ''}`} aria-label={`${kind} ${v}`}><b>{v}</b></span>;
}

/** Big readable version with the meaning of every word on it. */
export function CardDetail({ def, unit, extra }: { def: CardDef; unit?: UnitInst; extra?: ComponentChildren }) {
  const keys = unit ? unit.keywords : def.keywords ?? [];
  const triggers = Object.keys(TRIGGER_TEXT).filter(t => def.text.includes(t + ':'));
  return (
    <div class="detail">
      <CardFace def={def} size="big" unit={unit} />
      {(keys.length > 0 || triggers.length > 0 || unit || extra) && <div class="detail-notes">
        {unit && <p><b>Now:</b> {effectivePower(unit)} power{unit.tempPower ? ` (${unit.tempPower > 0 ? '+' : '−'}${Math.abs(unit.tempPower)} this round)` : ''}, {unit.health} of {unit.maxHealth} health.</p>}
        {keys.map(k => <p key={k}><b>{k}</b> {KEYWORD_TEXT[k]}{k === 'ward' && unit && !unit.wardUp ? ' (spent)' : ''}</p>)}
        {triggers.map(t => <p key={t}><b>{t}</b> {TRIGGER_TEXT[t]}.</p>)}
        {extra}
      </div>}
    </div>
  );
}
export function WardenDetail({ id }: { id: string }) {
  const w = WARDEN[id];
  return (
    <div class={`warden-detail o-${w.order}`}>
      <div class="wd-head"><Portrait warden={id} /><div><h3>{w.name}</h3><span>{w.title}</span></div></div>
      <p><b>{w.power.name}</b> <span class="mini-cost"><Icon name="ember" />{w.power.cost}</span> once a round. {w.power.text}</p>
      <p><b>{w.passive.name}</b> {w.passive.text}</p>
    </div>
  );
}
export function Portrait({ warden }: { warden: string }) {
  const w = WARDEN[warden];
  return w ? <img class="portrait" src={blockArt(w.id, w.motif, w.order)} alt="" draggable={false} /> : null;
}
export const cardOf = (id: string): CardDef | undefined => CARD[id];
