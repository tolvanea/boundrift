/** Small drawing vocabulary for linocut-style SVG strings. */
export interface Inks { k: string; m: string; t: string; p: string } // key ink, main colour, tint, paper

export function hash(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); }
  h ^= h >>> 13; h = Math.imul(h, 0x5bd1e995); return (h ^ (h >>> 15)) >>> 0;
}
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const n = (v: number) => Math.round(v * 10) / 10;
export const P = (d: string, fill: string) => `<path d="${d}" fill="${fill}"/>`;
export const L = (d: string, stroke: string, w: number) =>
  `<path d="${d}" fill="none" stroke="${stroke}" stroke-width="${w}" stroke-linecap="round" stroke-linejoin="round"/>`;
export const C = (x: number, y: number, r: number, fill: string) => `<circle cx="${n(x)}" cy="${n(y)}" r="${n(r)}" fill="${fill}"/>`;
export const O = (x: number, y: number, rx: number, ry: number, fill: string, rot = 0) =>
  `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}"${rot ? ` transform="rotate(${rot} ${x} ${y})"` : ''}/>`;
/** A gouge mark: thin at both ends, widest in the middle, like a V-tool cut. */
export function G(x1: number, y1: number, x2: number, y2: number, w: number, fill: string, bend = 0): string {
  const dx = x2 - x1, dy = y2 - y1, len = Math.hypot(dx, dy) || 1;
  const nx = -dy / len, ny = dx / len, mx = (x1 + x2) / 2 + nx * bend, my = (y1 + y2) / 2 + ny * bend;
  return `<path d="M${n(x1)} ${n(y1)}Q${n(mx + nx * w)} ${n(my + ny * w)} ${n(x2)} ${n(y2)}Q${n(mx - nx * w)} ${n(my - ny * w)} ${n(x1)} ${n(y1)}Z" fill="${fill}"/>`;
}
export const mirror = (s: string, axis = 50) => `${s}<g transform="matrix(-1 0 0 1 ${axis * 2} 0)">${s}</g>`;
export const turn = (s: string, deg: number, x = 50, y = 50) => `<g transform="rotate(${deg} ${x} ${y})">${s}</g>`;
export const rays = (x: number, y: number, r1: number, r2: number, count: number, w: number, fill: string, from = 0, to = 360) => {
  let s = '';
  for (let i = 0; i < count; i++) {
    const a = ((from + ((to - from) * i) / (to - from === 360 ? count : Math.max(1, count - 1))) * Math.PI) / 180;
    const k = i % 2 ? 0.86 : 1;
    s += G(x + Math.cos(a) * r1, y + Math.sin(a) * r1, x + Math.cos(a) * r2 * k, y + Math.sin(a) * r2 * k, w, fill);
  }
  return s;
};
/** Torn or hand-cut horizontal edge from x0 to x1, as path commands continuing from the current point. */
export function rough(r: () => number, x0: number, x1: number, y: (x: number) => number, step: number, amp: number): string {
  let s = '';
  const dir = x1 > x0 ? 1 : -1;
  for (let x = x0; dir * (x1 - x) > 0; x += dir * step * (0.6 + r() * 0.8)) s += `L${n(x)} ${n(y(x) + (r() - 0.5) * amp)}`;
  return s + `L${n(x1)} ${n(y(x1))}`;
}
