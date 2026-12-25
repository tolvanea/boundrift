/** Colour themes. The colours are in styles/themes.css; here are the names, the choice and the battlefield. */
import { useEffect, useState } from 'preact/hooks';
import { installFrames } from '../art/compose.ts';
import { read, write } from './store.ts';

export const THEMES = [['plum', 'Plum'], ['midnight', 'Midnight'], ['coal', 'Coal'], ['paper', 'Paper']] as const;
export type Theme = (typeof THEMES)[number][0];

const listeners = new Set<(t: Theme) => void>();
const saved = read('theme');
let current: Theme = THEMES.find(([id]) => id === saved)?.[0] ?? 'plum';

/** Puts the theme on the page. The frames are images, so they are printed again in its line colour. */
export function applyTheme(): void {
  const root = document.documentElement;
  root.dataset.theme = current;
  const css = getComputedStyle(root);
  installFrames(css.getPropertyValue('--line').trim());
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', css.getPropertyValue('--block').trim());
}
export function setTheme(t: Theme): void {
  current = t; write('theme', t); applyTheme();
  listeners.forEach(f => f(t));
}
export function useTheme(): Theme {
  const [t, set] = useState(current);
  useEffect(() => { set(current); listeners.add(set); return () => { listeners.delete(set); }; }, []);
  return t;
}

type Ground = [ground: string, path: string, rock: string, bush: string];
/** Dark themes: the battlefield in the first round and in the last; rounds between are mixed. */
const DUSK: Record<Exclude<Theme, 'paper'>, [Ground, Ground]> = {
  plum: [['#2b1b47', '#6b4a86', '#47315f', '#21152f'], ['#0f0819', '#2b1a42', '#1d122d', '#0d0716']],
  midnight: [['#152a45', '#446a8c', '#2b4662', '#121e2f'], ['#070d17', '#182b43', '#101d2f', '#070c14']],
  coal: [['#29272a', '#6a5a53', '#454040', '#1c1b1d'], ['#0c0b0d', '#2b2526', '#1c1a1b', '#0b0a0b']],
};
const mix = (a: string, b: string, t: number) => '#' + [1, 3, 5].map(i => { const x = parseInt(a.slice(i, i + 2), 16), y = parseInt(b.slice(i, i + 2), 16); return Math.round(x + (y - x) * t).toString(16).padStart(2, '0'); }).join('');
export function darkGround(theme: Exclude<Theme, 'paper'>, t: number): Ground {
  const [a, b] = DUSK[theme];
  return a.map((x, i) => mix(x, b[i], t)) as Ground;
}
