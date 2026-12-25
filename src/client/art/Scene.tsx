import { useMemo } from 'preact/hooks';
import { G, P, rng, rough } from './ink.ts';

/** Sky stops from dawn-grey to deep blue night, one per round (index = round, clamped). */
const SKY: [string, string, string, string][] = [ // top, bottom, far hills, near hills
  ['#a9b0b3', '#d5d2c6', '#8c979c', '#46535d'],
  ['#a3adb3', '#d3cfc3', '#87949b', '#434f5a'],
  ['#94a3ae', '#c9c8c2', '#7a8a95', '#3c4955'],
  ['#8196a6', '#bcc0bf', '#6c7f8e', '#364350'],
  ['#6d869a', '#a9b4b9', '#5d7385', '#303d4b'],
  ['#587489', '#92a3ae', '#4e6679', '#2a3745'],
  ['#456178', '#7a90a0', '#41596d', '#253140'],
  ['#354f67', '#627b8e', '#364d61', '#202b39'],
  ['#283f57', '#4d667b', '#2c4155', '#1b2532'],
  ['#1d3148', '#3b5369', '#243649', '#17202c'],
  ['#152539', '#2d4358', '#1d2d3f', '#131b26'],
];

export function Moor({ round = 1 }: { round?: number }) {
  const c = SKY[Math.max(0, Math.min(10, round))];
  const art = useMemo(() => {
    const r = rng(77);
    let cuts = '', stars = '', grass = '', mist = '';
    for (let y = 30; y < 470; y += 17 + r() * 9) { let x = -r() * 200; while (x < 1600) { const l = 90 + r() * 230; cuts += G(x, y, x + l, y + (r() - 0.5) * 8, 1.6 + r() * 1.6, '#fff'); x += l + 40 + r() * 160; } }
    for (let i = 0; i < 46; i++) { const x = r() * 1600, y = r() * 360, s = 3 + r() * 5; stars += G(x - s, y, x + s, y, 1.3, '#eef0ea') + G(x, y - s, x, y + s, 1.3, '#eef0ea'); }
    const ridge = (y: number, a: number, f: number, p: number) => `M0 900L0 ${y}${rough(r, 0, 1600, x => y + Math.sin(x / f + p) * a + Math.sin(x / (f * 0.37) + p) * a * 0.3, 15, 6)}L1600 900Z`;
    const far = ridge(470, 46, 210, 1), mid = ridge(590, 38, 170, 3.4), near = ridge(760, 26, 230, 5);
    for (let i = 0; i < 90; i++) { const x = r() * 1600, y = 780 + r() * 110; grass += G(x, y, x + (r() - 0.5) * 16, y - 22 - r() * 20, 1.8, '#0f1721'); }
    for (let i = 0; i < 13; i++) { const x = r() * 1700 - 100, y = 500 + r() * 210; mist += G(x, y, x + 320 + r() * 420, y + (r() - 0.5) * 12, 7 + r() * 9, '#dfe3e2'); }
    return { cuts, stars, grass, mist, far, mid, near };
  }, []);
  const night = Math.max(0, Math.min(1, (round - 4) / 5));
  return (
    <div class="moor" aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice">
        <defs><linearGradient id="moorsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={c[0]} /><stop offset=".62" stop-color={c[1]} /></linearGradient></defs>
        <rect width="1600" height="900" fill="url(#moorsky)" />
        <g opacity={0.2 - night * 0.13} dangerouslySetInnerHTML={{ __html: art.cuts }} />
        <g class="moor-fade" opacity={night} dangerouslySetInnerHTML={{ __html: art.stars }} />
        <circle class="moor-moon" cx="1210" cy="0" r="58" fill={round > 5 ? '#e4e6df' : '#eee9d9'} style={{ transform: `translateY(${330 - Math.min(10, round) * 21}px)` }} opacity=".9" />
        <path class="moor-ink" d={art.far} fill={c[2]} opacity=".72" />
        <path class="moor-ink" d={art.mid} fill={c[2]} />
        <g class="moor-mist" opacity={0.34 - night * 0.2} dangerouslySetInnerHTML={{ __html: art.mist }} />
        <path class="moor-ink" d={art.near} fill={c[3]} />
        <g dangerouslySetInnerHTML={{ __html: art.grass }} />
      </svg>
    </div>
  );
}

const STONES = (() => {
  const r = rng(9);
  const slab = (cx: number, cy: number, w: number, h: number) => {
    let d = ''; const n = 11;
    for (let i = 0; i < n; i++) { const a = (i / n) * Math.PI * 2, q = 0.9 + r() * 0.18; d += `${i ? 'L' : 'M'}${(cx + Math.cos(a) * w * q).toFixed(1)} ${(cy + Math.sin(a) * h * q).toFixed(1)}`; }
    return d + 'Z';
  };
  const rows: [number, number, number, number][] = [[50, 88, 40, 10], [48, 71, 31, 9.5], [53, 55, 24, 8.5], [49, 41, 17, 7.5], [51, 29, 10.5, 6]];
  return rows.map(([x, y, w, h]) => P(slab(x, y, w, h), 'var(--stone)') + G(x - w * 0.6, y - h * 0.35, x + w * 0.45, y - h * 0.45, 1.7, 'var(--stone-cut)', -1) + G(x - w * 0.2, y + h * 0.35, x + w * 0.65, y + h * 0.3, 1.2, 'var(--stone-cut)')).join('');
})();
const GLOW = (() => { let s = ''; for (let i = 0; i < 17; i++) { const a = (-196 + i * 13.2) * Math.PI / 180, q = i % 2 ? 50 : 60; s += G(50 + Math.cos(a) * 24, 28 + Math.sin(a) * 20, 50 + Math.cos(a) * q, 28 + Math.sin(a) * q * 0.8, 2.7, 'var(--glow)'); } return s; })();

/** The stacked stones in the middle of a site. `lit` picks whose light burns on it. */
export function Cairn({ lit }: { lit: 'me' | 'foe' | null }) {
  return (
    <svg class={`cairn ${lit ? `lit-${lit}` : ''}`} viewBox="-12 -24 124 126" aria-hidden="true">
      <g class="cairn-glow" dangerouslySetInnerHTML={{ __html: GLOW }} />
      <g dangerouslySetInnerHTML={{ __html: STONES }} />
      <path class="cairn-flame" d="M50 -4C53 5 62 9 61 17C60 23 56 26 50 26C44 26 40 23 40 17C40 10 47 7 50 -4Z" fill="var(--glow)" />
    </svg>
  );
}
