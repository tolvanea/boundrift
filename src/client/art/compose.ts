/** Official Riftbound card images, bundled locally by scripts/sync-riftbound-art.ts. */
import type { Motif, Order } from '../../shared/types.ts';
import { rough, rng } from './ink.ts';

/** A cropped, text-free-enough portion of the official card illustration for small play pieces. */
export function cardArt(id: string, _motif: Motif, _order: Order): string {
  return `/cards/${id}-art.webp`;
}

/** Legends and battlefields use the same local artwork crop. */
export function blockArt(id: string, _motif: Motif, _order: Order): string {
  return `/cards/${id}-art.webp`;
}

/** The complete official card scan used in the readable detail view. */
export function fullCard(id: string): string {
  return `/cards/${id}.webp`;
}

/** A wobbly printed frame, used as a CSS border-image so panels get rough edges without live filters. */
function frame(fill: string, seed: number): string {
  const r = rng(seed), S = 120, w = 8;
  const out = `M1.5 1.5${rough(r, 1.5, S - 1.5, () => 1.6, 6, 2.4)}` + vert(r, S - 1.6, 1.5, S - 1.5) + rough(r, S - 1.5, 1.5, () => S - 1.6, 6, 2.4) + vert(r, 1.6, S - 1.5, 1.5) + 'Z';
  const inn = `M${w} ${w}` + vert(r, w, w, S - w) + rough(r, w, S - w, () => S - w, 6, 1.8) + vert(r, S - w, S - w, w) + rough(r, w, S - w, () => w, 6, 1.8) + 'Z';
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><path d="${out}${inn}" fill="${fill}" fill-rule="evenodd"/></svg>`)}")`;
}
function vert(r: () => number, x: number, y0: number, y1: number): string {
  let s = ''; const d = y1 > y0 ? 1 : -1;
  for (let y = y0; d * (y1 - y) > 0; y += d * 6 * (0.6 + r() * 0.8)) s += `L${(x + (r() - 0.5) * 2.2).toFixed(1)} ${y.toFixed(1)}`;
  return s;
}
export function installFrames(ink: string): void {
  const set = document.documentElement.style;
  const f: Record<string, string> = { ink, paper: '#e6e4db', amber: '#f0b13c', foe: '#9ccbe0', red: '#c5432a', faint: '#8b9099' };
  Object.entries(f).forEach(([name, fill], i) => set.setProperty(`--frame-${name}`, frame(fill, 40 + i)));
  const grain = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .1 0 0 0 .12 0 0 0 .16 0 0 0 -2.2 1.12"/></filter><rect width="220" height="220" filter="url(#g)" opacity=".24"/></svg>`;
  set.setProperty('--grain', `url("data:image/svg+xml,${encodeURIComponent(grain)}")`);
}
