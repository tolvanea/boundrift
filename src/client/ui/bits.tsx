import type { ComponentChildren } from 'preact';
import { useEffect, useRef, useState } from 'preact/hooks';
import { CARD } from '../../shared/cards.ts';
import { validateDeck } from '../../shared/decks.ts';
import { DOMAIN_NAME } from '../../shared/domains.ts';
import { WARDEN } from '../../shared/wardens.ts';
import { allDecks, chooseDeck, chosenDeck, getName, plain, setName, type SavedDeck } from '../lib/store.ts';
import { isMuted, setMuted } from '../lib/sound.ts';
import { setTheme, THEMES, useTheme } from '../lib/theme.ts';
import { Portrait } from './Card.tsx';
import { Icon } from './Icon.tsx';

/** Modal sheet: Escape closes, focus moves in and returns. */
export function Sheet({ title, onClose, children, wide }: { title: string; onClose: () => void; children: ComponentChildren; wide?: boolean }) {
  const ref = useRef<HTMLDivElement>(null);
  const close = useRef(onClose); close.current = onClose;
  useEffect(() => {
    const before = document.activeElement as HTMLElement | null;
    ref.current?.focus();
    const key = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { e.stopPropagation(); close.current(); }
      if (e.key === 'Tab' && ref.current) {
        const f = [...ref.current.querySelectorAll<HTMLElement>('button:not(:disabled),a[href],input,select,textarea')];
        if (!f.length) return;
        const i = f.indexOf(document.activeElement as HTMLElement);
        if (e.shiftKey ? i <= 0 : i === f.length - 1) { e.preventDefault(); f[e.shiftKey ? f.length - 1 : 0].focus(); }
      }
    };
    addEventListener('keydown', key, true);
    return () => { removeEventListener('keydown', key, true); before?.focus?.(); };
  }, []);
  return (
    <div class="veil" onClick={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div class={`sheet ${wide ? 'wide' : ''}`} role="dialog" aria-modal="true" aria-label={title} tabIndex={-1} ref={ref}>
        <header><h2>{title}</h2><button class="icon-btn" onClick={onClose} aria-label="Close"><Icon name="close" /></button></header>
        <div class="sheet-body">{children}</div>
      </div>
    </div>
  );
}
export function MuteButton() {
  const [m, set] = useState(isMuted());
  return <button class="icon-btn" aria-pressed={m} aria-label={m ? 'Turn sound on' : 'Turn sound off'} title={m ? 'Turn sound on' : 'Turn sound off'} onClick={() => { setMuted(!m); set(!m); }}><Icon name={m ? 'mute' : 'sound'} /></button>;
}
export function ThemePicker() {
  const now = useTheme();
  return (
    <fieldset class="themes"><legend>Colours</legend>
      <div class="theme-options">{THEMES.map(([id, name]) => <button key={id} class="theme-option" data-theme={id} aria-pressed={id === now} onClick={() => setTheme(id)}><i /><span>{name}</span></button>)}</div>
    </fieldset>
  );
}
export function NameField({ onChange }: { onChange?: (n: string) => void }) {
  const [n, set] = useState(getName());
  return <label class="field"><span>Your name</span><input value={n} maxLength={20} placeholder="Player" autocomplete="nickname" spellcheck={false} onInput={e => { const v = e.currentTarget.value; set(v); setName(v.trim()); onChange?.(v.trim()); }} /></label>;
}
export const playerName = () => getName().trim().slice(0, 20) || 'Player';
const STARTER_PLAYSTYLES: Record<string, string> = {
  'starter-0': 'Quick units, removal, and early pressure.',
  'starter-1': 'A unit-heavy deck built around buffs and growing stronger.',
  'starter-2': 'Defensive units, card draw, and spells for longer games.',
  'starter-3': 'Extra draws from a small hand, Trash recursion, and direct damage.',
  'starter-4': 'Recruit tokens, flexible spells, and a wide board of units.',
};
function deckHover(d: SavedDeck): string {
  const w = WARDEN[d.warden], cards = [d.companion, ...d.cards].map(id => CARD[id]);
  const units = cards.filter(c => c.type === 'unit').length, spells = cards.filter(c => c.type === 'rite').length, gear = cards.filter(c => c.type === 'tool').length;
  const runes = Object.values(d.wicks).reduce((n, x) => n + (x ?? 0), 0);
  return [STARTER_PLAYSTYLES[d.id], `${DOMAIN_NAME[w.orders[0]]} + ${DOMAIN_NAME[w.orders[1]]} · ${cards.length} main-deck cards`,
    `${units} units · ${spells} spells · ${gear} gear`, `Chosen Champion: ${CARD[d.companion].name}`, `${runes} runes · ${d.sites.length} battlefields`].filter(Boolean).join('\n');
}
export function DeckPicker({ onChange }: { onChange?: (d: SavedDeck) => void }) {
  const [id, set] = useState(chosenDeck().id);
  return (
    <fieldset class="deck-picker"><legend>Your deck</legend>
      <div class="deck-options">{allDecks().map(d => {
        const ok = validateDeck(plain(d)).ok, w = WARDEN[d.warden];
        return <button key={d.id} class={`deck-option o-${w.orders[0]}`} disabled={!ok} aria-pressed={d.id === id} title={deckHover(d)} onClick={() => { chooseDeck(d.id); set(d.id); onChange?.(d); }}>
          <Portrait warden={d.warden} /><span><b>{d.name}</b><small>{ok ? w.name : 'Not finished'}</small></span></button>;
      })}</div>
    </fieldset>
  );
}
export function CopyButton({ text, label }: { text: string; label: string }) {
  const [done, set] = useState('');
  return <button class="btn" onClick={async () => {
    try { await navigator.clipboard.writeText(text); set('Copied'); } catch { set('Select the text and copy it'); }
    setTimeout(() => set(''), 2200);
  }}><Icon name={done === 'Copied' ? 'check' : 'copy'} />{done || label}</button>;
}
