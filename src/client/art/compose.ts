/** Composes a motif into a printed block: card art, warden portrait or site print. Output is a data URI for <img>. */
import type { Motif, Order } from '../../shared/types.ts';
import { C, G, P, hash, rays, rng, rough, type Inks } from './ink.ts';
import { MOTIFS } from './motifs.ts';

export const ORDER_INKS: Record<Order, Inks & { sky: string; far: string }> = {
  kiln: { k: '#2a1a1c', m: '#c5432a', t: '#eda376', p: '#f0e9dc', sky: '#e2b79a', far: '#a8583f' },
  moss: { k: '#1b2a22', m: '#55803b', t: '#b3c67f', p: '#eeecdc', sky: '#c3cfae', far: '#6f8a5c' },
  tide: { k: '#152639', m: '#2f719c', t: '#92c0cf', p: '#e8ecea', sky: '#b2ccd2', far: '#5a8aa3' },
  hush: { k: '#271a2c', m: '#86446d', t: '#cf9fb6', p: '#ece5e4', sky: '#c9b3c1', far: '#8a6484' },
  wayfarer: { k: '#2b2823', m: '#b2884e', t: '#ddc592', p: '#efebdf', sky: '#d6ccb4', far: '#978769' },
};

const cache = new Map<string, string>();
const W = 160, H = 112;

function backdrop(r: () => number, c: Inks & { sky: string; far: string }): string {
  let s = P(`M0 0H${W}V${H}H0Z`, c.sky);
  const dx = 28 + r() * 104, dy = 22 + r() * 24, dr = 13 + r() * 13, kind = Math.floor(r() * 4);
  if (kind === 0) s += rays(dx, dy, dr + 6, 190, 26, 2.6, c.p);
  else if (kind === 1) for (let y = 6; y < 74; y += 6 + r() * 3) {
    let x = -10 - r() * 30;
    while (x < W) { const l = 26 + r() * 56; s += G(x, y, x + l, y + (r() - 0.5) * 3, 1.5, c.p); x += l + 5 + r() * 12; }
  } else if (kind === 2) for (let a = 1; a < 9; a++) {
    const q = dr + a * 11, off = r() * 40;
    for (let d = off; d < 360 + off; d += 46) {
      const u = (d * Math.PI) / 180, v = ((d + 34) * Math.PI) / 180;
      s += G(dx + Math.cos(u) * q, dy + Math.sin(u) * q, dx + Math.cos(v) * q, dy + Math.sin(v) * q, 1.5, c.p, -q * 0.17);
    }
  } else for (let x = -30; x < W + 20; x += 7 + r() * 4) for (let y = -6; y < 80; y += 24 + r() * 8) s += G(x + y * 0.3, y, x + 7 + y * 0.3, y + 18, 1.3, c.p);
  s += C(dx, dy, dr, r() < 0.5 ? c.p : c.m);
  if (r() < 0.4) s += C(dx + dr * 0.42, dy - dr * 0.12, dr * 0.86, c.sky);
  const f1 = r() * 6, f2 = r() * 6, h1 = 68 + r() * 8;
  s += P(`M0 ${H}L0 ${h1}${rough(r, 0, W, x => h1 + Math.sin(x / 27 + f1) * 8, 7, 3)}L${W} ${H}Z`, c.far);
  for (let i = 0; i < 9; i++) { const x = r() * W; s += G(x, 84 + r() * 8, x + 14 + r() * 16, 82 + r() * 8, 1, c.sky, -2); }
  const h2 = 94 + r() * 4;
  s += P(`M0 ${H}L0 ${h2}${rough(r, 0, W, x => h2 + Math.sin(x / 34 + f2) * 4, 5, 3)}L${W} ${H}Z`, c.k);
  for (let i = 0; i < 12; i++) { const x = r() * W; s += G(x, 110, x + (r() - 0.5) * 8, 100 + r() * 4, 0.8, r() < 0.5 ? c.m : c.t); }
  return s;
}

function wrap(body: string, w: number, h: number, seed: number, grain: number, bite = 1.6): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}" width="${w * 2}" height="${h * 2}"><defs>` +
    `<filter id="f" x="0" y="0" width="1" height="1"><feTurbulence type="fractalNoise" baseFrequency=".11" numOctaves="2" seed="${seed % 97}" result="n"/>` +
    `<feDisplacementMap in="SourceGraphic" in2="n" scale="${bite}" xChannelSelector="R" yChannelSelector="G" result="d"/>` +
    `<feTurbulence type="fractalNoise" baseFrequency=".62" numOctaves="2" seed="${seed % 53}"/>` +
    `<feColorMatrix values="0 0 0 0 .93  0 0 0 0 .91  0 0 0 0 .85  0 0 0 -9 ${grain}" result="s"/><feComposite in="s" in2="d" operator="in" result="q"/>` +
    `<feMerge><feMergeNode in="d"/><feMergeNode in="q"/></feMerge></filter></defs><g filter="url(#f)">${body}</g></svg>`;
  return 'data:image/svg+xml,' + encodeURIComponent(svg);
}

/** Card art: same motif, different sky, placement, flip and companions for every id. */
export function cardArt(id: string, motif: Motif, order: Order): string {
  const key = `c:${id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const seed = hash(id), r = rng(seed), c = ORDER_INKS[order], draw = MOTIFS[motif];
  let s = backdrop(r, c);
  const layout = Math.floor(r() * 4), flip = r() < 0.5, tilt = (r() - 0.5) * 10;
  const put = (cx: number, base: number, size: number, f: boolean, deg: number, inks: Inks) =>
    `<g transform="translate(${cx.toFixed(1)} ${base.toFixed(1)}) rotate(${deg.toFixed(1)}) scale(${(f ? -size : size).toFixed(3)} ${size.toFixed(3)}) translate(-50 -94)">${draw(inks)}</g>`;
  const ghost: Inks = { k: c.far, m: c.far, t: c.sky, p: c.sky };
  // A paper-coloured cut around the figure keeps it readable over the busy sky.
  const halo = (g: string) => `<g stroke="${c.sky}" stroke-width="6" stroke-linejoin="round" opacity=".9">${g}</g>${g}`;
  if (layout === 1) { s += put(28 + r() * 14, 92, 0.42, !flip, -tilt, ghost); s += halo(put(96 + r() * 8, 106, 0.98, flip, tilt, c)); }
  else if (layout === 2) { s += put(126 + r() * 12, 92, 0.42, !flip, -tilt, ghost); s += halo(put(62 - r() * 8, 106, 0.98, flip, tilt, c)); }
  else if (layout === 3) { s += put(22, 90, 0.34, flip, 0, ghost) + put(138, 91, 0.4, !flip, 0, ghost); s += halo(put(80, 107, 1, flip, tilt * 0.6, c)); }
  else s += halo(put(80 + (r() - 0.5) * 18, 110, 1.08, flip, tilt * 0.7, c));
  const uri = wrap(s, W, H, seed, 3.05);
  cache.set(key, uri);
  return uri;
}

/** Square print for wardens and sites. */
export function blockArt(id: string, motif: Motif, order: Order): string {
  const key = `b:${id}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const seed = hash(id), r = rng(seed), c = ORDER_INKS[order];
  let s = P('M0 0H120V120H0Z', c.m) + rays(60, 60, 44, 96, 30, 2.6, c.t, r() * 12, 360 + r() * 12 - 6) + C(60, 60, 49, c.k) + C(60, 60, 45.5, c.p);
  s += `<g transform="translate(26 25) scale(.68)">${MOTIFS[motif](c)}</g>`;
  const uri = wrap(s, 120, 120, seed, 3.0);
  cache.set(key, uri);
  return uri;
}

/** A wobbly printed frame, used as a CSS border-image so panels get rough edges without live filters. */
function frame(fill: string, seed: number): string {
  const r = rng(seed), S = 120, w = 8;
  const out = `M1.5 1.5${rough(r, 1.5, S - 1.5, () => 1.6, 6, 2.4)}` + vert(r, S - 1.6, 1.5, S - 1.5) + rough(r, S - 1.5, 1.5, () => S - 1.6, 6, 2.4) + vert(r, 1.6, S - 1.5, 1.5) + 'Z';
  const inn = `M${w} ${w}` + vert(r, w, w, S - w) + rough(r, w, S - w, () => S - w, 6, 1.8) + vert(r, S - w, S - w, w) + rough(r, S - w, w, () => w, 6, 1.8) + 'Z';
  return `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 120" width="120" height="120"><path d="${out}${inn}" fill="${fill}" fill-rule="evenodd"/></svg>`)}")`;
}
function vert(r: () => number, x: number, y0: number, y1: number): string {
  let s = ''; const d = y1 > y0 ? 1 : -1;
  for (let y = y0; d * (y1 - y) > 0; y += d * 6 * (0.6 + r() * 0.8)) s += `L${(x + (r() - 0.5) * 2.2).toFixed(1)} ${y.toFixed(1)}`;
  return s;
}
export function installFrames(): void {
  const set = document.documentElement.style;
  const f: Record<string, string> = { ink: '#1b2430', paper: '#e6e4db', amber: '#f0b13c', foe: '#9ccbe0', red: '#c5432a', faint: '#8b9099' };
  Object.entries(f).forEach(([name, fill], i) => set.setProperty(`--frame-${name}`, frame(fill, 40 + i)));
  const grain = `<svg xmlns="http://www.w3.org/2000/svg" width="220" height="220"><filter id="g"><feTurbulence type="fractalNoise" baseFrequency=".55" numOctaves="3" stitchTiles="stitch"/><feColorMatrix values="0 0 0 0 .1 0 0 0 0 .12 0 0 0 0 .16 0 0 0 -2.2 1.12"/></filter><rect width="220" height="220" filter="url(#g)" opacity=".24"/></svg>`;
  set.setProperty('--grain', `url("data:image/svg+xml,${encodeURIComponent(grain)}")`);
}
