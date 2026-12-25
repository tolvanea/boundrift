import { darkGround, useTheme } from '../lib/theme.ts';
import { G, O, P, rng } from './ink.ts';

/** Paper theme: ground colours from dawn-grey to deep blue night, one per round (index = round, clamped). */
const DAY: [string, string, string, string][] = [ // ground, path, rock, bush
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

// The ground's colours are CSS variables on the svg, so the drawing itself is made once and only recoloured.
const GROUND = 'var(--g-ground)', PATH = 'var(--g-path)', ROCK = 'var(--g-rock)', BUSH = 'var(--g-bush)';
const STONE = 'color-mix(in srgb, var(--g-path) 55%, var(--g-bush))', SHADE = 'color-mix(in srgb, var(--g-path) 22%, var(--g-bush))';
type Pt = [x: number, y: number];
/** Things lower on the screen are nearer, so they are bigger. */
const near = (y: number) => 0.62 + (y / 900) * 0.55;

/** Points along a smooth curve through `via`. */
function curve(via: Pt[]): Pt[] {
  const out: Pt[] = [], at = (i: number) => via[Math.max(0, Math.min(via.length - 1, i))];
  for (let i = 0; i < via.length - 1; i++) for (let t = 0; t < 1; t += 0.05) {
    const [a, b, c, d] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    out.push([0, 1].map(k => 0.5 * (2 * b[k] + (c[k] - a[k]) * t + (2 * a[k] - 5 * b[k] + 4 * c[k] - d[k]) * t * t + (3 * b[k] - a[k] - 3 * c[k] + d[k]) * t ** 3)) as Pt);
  }
  return [...out, via[via.length - 1]];
}
/** Three lanes from one camp to the other, and a track that joins them. */
const LANES: Pt[][] = ([
  [[-80, 900], [110, 700], [250, 500], [215, 300], [120, 130], [190, -40]],
  [[600, 960], [760, 730], [835, 520], [770, 320], [830, 130], [790, -40]],
  [[1680, 860], [1470, 710], [1350, 500], [1400, 300], [1490, 130], [1420, -40]],
  [[-60, 300], [245, 395], [520, 372], [800, 410], [1090, 385], [1368, 400], [1660, 290]],
] as Pt[][]).map(curve);
const offPath = (x: number, y: number) => Math.min(...LANES.flat().map(([px, py]) => Math.hypot(px - x, (py - y) * 1.3)));

function trail(r: () => number, line: Pt[], width: number): string {
  const a = r() * 6, b = r() * 6;
  const left: string[] = [], right: string[] = [];
  line.forEach(([x, y], i) => {
    const [ax, ay] = line[Math.max(0, i - 1)], [bx, by] = line[Math.min(line.length - 1, i + 1)], len = Math.hypot(bx - ax, by - ay) || 1;
    const side = (k: number) => { const w = k * (width * near(y) * (1 + Math.sin(i * 0.43 + (k > 0 ? a : b)) * 0.16) + (r() - 0.5) * 5); return `${(x - ((by - ay) / len) * w).toFixed(1)} ${(y + ((bx - ax) / len) * w).toFixed(1)}`; };
    left.push(side(1)); right.unshift(side(-1));
  });
  return `M${[...left, ...right].join('L')}Z`;
}
/** Cut boulders: dark body, lit left shoulder, shaded right face, and a small stone or two at the foot. */
function rock(r: () => number, x: number, y: number, size: number, alone = false): string {
  const w = size * near(y), h = w * (0.8 + r() * 0.35), lean = (r() - 0.5) * 0.3;
  const at = (a: number, b: number) => `${(x + (a + lean * b + (r() - 0.5) * 0.14) * w).toFixed(1)} ${(y - (b + (b ? (r() - 0.5) * 0.12 : 0)) * h).toFixed(1)}`;
  const footL = at(-1, 0), shoulderL = at(-0.84, 0.5), topL = at(-0.4, 0.92), topR = at(0.22, 1), shoulderR = at(0.76, 0.58), footR = at(1, 0), chin = at(0.3, -0.07), heart = at(0.08, 0.56), cheek = at(-0.42, 0.4);
  const small = alone ? '' : rock(r, x + w * (r() < 0.5 ? -1.05 : 1.1), y + w * 0.16, size * (0.3 + r() * 0.14), true);
  return O(Math.round(x + w * 0.14), Math.round(y), Math.round(w * 1.25), Math.round(w * 0.2), BUSH)
    + P(`M${[footL, shoulderL, topL, topR, shoulderR, footR, chin].join('L')}Z`, STONE)
    + P(`M${[shoulderL, topL, topR, heart, cheek].join('L')}Z`, PATH) + P(`M${[topR, shoulderR, footR, chin, heart].join('L')}Z`, SHADE)
    + G(x - w * 0.5, y - h * 0.3, x - w * 0.62, y - h * 0.06, w * 0.045, SHADE) + G(x - w * 0.12, y - h * 0.4, x - w * 0.16, y - h * 0.1, w * 0.045, SHADE) + small;
}
/** A round bush: leafy outline, leaves cut out in the rock colour. */
function bush(r: () => number, x: number, y: number, size: number): string {
  const w = size * near(y), h = w * 0.66; let d = `M${x - w} ${y}`, cuts = '';
  for (let i = 0; i <= 22; i++) { const a = Math.PI * (1 - i / 22), q = (i % 2 ? 0.86 : 1.04) + (r() - 0.5) * 0.1 + Math.sin(i * 0.9) * 0.05; d += `L${(x + Math.cos(a) * w * q).toFixed(1)} ${(y - Math.sin(a) * h * q).toFixed(1)}`; }
  for (let i = 0; i < 17; i++) { const a = Math.PI * r(), q = 0.2 + r() * 0.6, cx = x + Math.cos(a) * w * q, cy = y - Math.sin(a) * h * q, l = w * 0.13; cuts += G(cx, cy, cx + Math.cos(a) * l, cy - (0.4 + Math.sin(a)) * l * 0.8, w * 0.034, ROCK); }
  return P(`${d}L${(x + w * 0.5).toFixed(1)} ${(y + h * 0.13).toFixed(1)}L${(x - w * 0.6).toFixed(1)} ${(y + h * 0.12).toFixed(1)}Z`, BUSH) + cuts;
}
/** A patch of tall grass to hide in. */
function brush(r: () => number, x: number, y: number, size: number): string {
  const w = size * near(y); let s = O(Math.round(x), Math.round(y), Math.round(w * 0.92), Math.round(w * 0.1), BUSH);
  for (let i = 0; i < 54; i++) { const at = x + (r() * 2 - 1) * w * 0.94, h = w * (0.34 + r() * 0.3), lean = (r() - 0.5) * w * 0.26; s += G(at, y + w * 0.08, at + lean, y - h, w * 0.055, i % 6 === 5 ? ROCK : BUSH, lean * 0.2); }
  return s;
}

const FIELD = (() => {
  const r = rng(77);
  let turf = '', ruts = '', dust = '';
  for (let i = 0; i < 230; i++) { const x = r() * 1600, y = r() * 900, l = (26 + r() * 60) * near(y); if (offPath(x + l / 2, y) > 66) turf += G(x, y, x + l, y + (r() - 0.5) * 5, 1.5 + r(), r() < 0.5 ? PATH : BUSH); }
  for (let i = 0; i < 120; i++) { const x = r() * 1600, y = 20 + r() * 880, h = 11 * near(y); if (offPath(x, y) > 58) for (let k = -1; k < 2; k++) turf += G(x + k * 3, y, x + k * 8, y - h * (k ? 0.8 : 1.2), 1.4, BUSH); }
  LANES.forEach((line, n) => line.forEach(([x, y]) => { // short level scuffs and pebbles; long ruts would look like bark
    const z = near(y), wide = (n < 3 ? 62 : 30) * z, u = x + (r() - 0.5) * wide, v = y + (r() - 0.5) * 24, l = (8 + r() * 16) * z;
    if (r() < 0.6) ruts += G(u - l, v, u + l, v + (r() - 0.5) * 3, 1.5, BUSH);
    if (r() < 0.35) ruts += O(Math.round(x + (r() - 0.5) * wide), Math.round(y + (r() - 0.5) * 20), Math.round((3 + r() * 4) * z), Math.round(2.4 * z), BUSH);
  }));
  for (let i = 0; i < 9; i++) { const x = r() * 1700 - 100, y = 120 + r() * 700; dust += G(x, y, x + 320 + r() * 420, y + (r() - 0.5) * 12, 5 + r() * 7, PATH); }
  // Placed by hand: thick at the edges and between the lanes, where neither cards nor text sit.
  const things: [typeof rock, number, number, number][] = [
    [bush, 30, 120, 70], [rock, 70, 215, 44], [brush, 330, 90, 70], [bush, 40, 520, 84], [rock, 120, 560, 40], [brush, 215, 760, 70], [rock, 330, 700, 58], [bush, 270, 860, 88], [rock, 400, 725, 32],
    [bush, 530, 90, 72], [rock, 610, 120, 48], [bush, 545, 480, 78], [rock, 625, 505, 40], [brush, 520, 640, 72], [bush, 470, 890, 80], [brush, 690, 215, 54], [rock, 900, 70, 34],
    [brush, 960, 850, 84], [rock, 900, 660, 46], [bush, 1080, 110, 78], [rock, 1160, 135, 42], [rock, 1050, 480, 56], [bush, 1130, 505, 70], [brush, 1050, 640, 66], [rock, 1140, 830, 70], [bush, 1240, 870, 86],
    [brush, 1330, 110, 60], [bush, 1575, 230, 74], [rock, 1520, 250, 38], [bush, 1560, 560, 90], [rock, 1470, 555, 46], [brush, 1400, 850, 80], [rock, 1540, 880, 52], [bush, 720, 60, 46],
  ];
  const props = things.sort((a, b) => a[2] - b[2]).map(([draw, x, y, size]) => draw(r, x, y, size)).join('');
  return { turf, ruts, dust, props, rim: LANES.map((l, i) => trail(r, l, i < 3 ? 58 : 34)).join(''), path: LANES.map((l, i) => trail(r, l, i < 3 ? 46 : 24)).join('') };
})();

/** Simple rune signs: strokes in a box from -1 to 1. */
const RUNES: [number, number, number, number][][] = [
  [[0, -1, 0, 1], [0, -0.7, 0.6, -0.1], [0.6, -0.1, 0, 0.4]],
  [[-0.5, -1, -0.5, 1], [0.5, -1, 0.5, 1], [-0.5, 0.3, 0.5, -0.3]],
  [[0, -1, 0, 1], [-0.6, -0.4, 0, -1], [0.6, -0.4, 0, -1], [-0.45, 0.5, 0.45, 0.5]],
  [[-0.5, -1, 0.5, 0], [0.5, 0, -0.5, 1], [-0.5, -0.35, -0.5, 0.35]],
  [[0, -1, 0.6, 0], [0.6, 0, 0, 1], [0, 1, -0.6, 0], [-0.6, 0, 0, -1], [0, -0.35, 0, 0.35]],
  [[-0.5, 1, 0, -1], [0, -1, 0.5, 1], [-0.7, 0.1, 0.7, 0.1]],
  [[-0.4, -1, -0.4, 1], [-0.4, -1, 0.5, -0.5], [-0.4, -0.1, 0.5, 0.4]],
];
const rune = (i: number, x: number, y: number, w: number, h: number, fill: string, cut = w * 0.3) =>
  RUNES[i % RUNES.length].map(([x1, y1, x2, y2]) => G(x + x1 * w, y + y1 * h, x + x2 * w, y + y2 * h, cut, fill)).join('');
/** A hand-cut slab seen at a slant. */
const disc = (r: () => number, x: number, y: number, w: number, h: number, fill: string, rough = 0.012) =>
  P(`M${Array.from({ length: 72 }, (_, i) => { const t = (i / 72) * Math.PI * 2, q = 1 + (r() - 0.5) * rough; return `${(x + Math.cos(t) * w * q).toFixed(1)} ${(y + Math.sin(t) * h * q).toFixed(1)}`; }).join('L')}Z`, fill);
/** The near side of a round wall, `tall` high, under a slab of the same size. */
const drum = (x: number, y: number, w: number, h: number, tall: number, fill: string) => P(`M${x - w} ${y}A${w} ${h} 0 0 0 ${x + w} ${y}L${x + w} ${y + tall}A${w} ${h} 0 0 1 ${x - w} ${y + tall}Z`, fill);
const PALE = 'color-mix(in srgb, var(--g-path) 78%, #fff)', FLOOR = 'color-mix(in srgb, var(--g-path) 42%, var(--g-rock))'; // the bare rock colour is blue in two themes and would look like water
/** A standing stone with runes down its face, w = half its width at the foot. */
function menhir(r: () => number, x: number, foot: number, w: number, h: number, first: number, signs: number): string {
  const j = () => (r() - 0.5) * w * 0.16, u = w * 0.74, top = foot - h, edge = x + w * 0.5;
  let s = O(x, foot, Math.round(w * 1.3), Math.round(w * 0.24), BUSH)
    + P(`M${x - w} ${foot}L${x - w * 0.9 + j()} ${foot - h * 0.5}L${x - u} ${top + w * 0.3}L${x - u * 0.2 + j()} ${top - w * 0.2}L${x + u} ${top + w * 0.36}L${x + w * 0.92 + j()} ${foot - h * 0.45}L${x + w} ${foot}L${edge} ${foot + w * 0.12}Z`, STONE)
    + P(`M${edge} ${foot + w * 0.12}L${edge - w * 0.06} ${foot - h * 0.5}L${x + w * 0.36} ${top + w * 0.5}L${x + u} ${top + w * 0.36}L${x + w * 0.92} ${foot - h * 0.45}L${x + w} ${foot}Z`, SHADE)
    + P(`M${x - u} ${top + w * 0.3}L${x - u * 0.2} ${top - w * 0.2}L${x + u} ${top + w * 0.36}L${x + w * 0.36} ${top + w * 0.5}Z`, PATH);
  for (let i = 0; i < signs; i++) s += rune(first + i, x - w * 0.2, top + w * 1.25 + i * w * 1.35, w * 0.3, w * 0.44, PALE, w * 0.09);
  return s;
}

const FOUNTAIN = (() => {
  const r = rng(41), X = 1090, Y = 590; // right of the title, so the bowl stands clear of the text
  let sky = '', turf = '', basin = '', signs = '';
  for (let y = 24; y < 350; y += 20 + r() * 10) { let x = -r() * 200; while (x < 1600) { const l = 90 + r() * 230; sky += G(x, y, x + l, y + (r() - 0.5) * 8, 1.6 + r() * 1.4, PATH); x += l + 60 + r() * 220; } }
  for (let i = 0; i < 150; i++) { const x = r() * 1600, y = 372 + r() * 525, h = 16 * near(y); for (let k = -1; k < 2; k++) turf += G(x + k * 3, y, x + k * 9, y - h * (k ? 0.8 : 1.2), 1.7, i % 3 ? BUSH : PATH); }
  // The dry basin: a step, a round wall, and a bare floor with carved rings.
  basin += drum(X, 622, 1082, 252, 20, BUSH) + disc(r, X, 622, 1082, 252, SHADE, 0.006) + drum(X, Y, 1000, 225, 56, STONE) + disc(r, X, Y, 1000, 225, PATH, 0.006) + disc(r, X, Y, 936, 202, SHADE, 0.006) + disc(r, X, Y + 22, 916, 178, FLOOR, 0.006);
  const at = (t: number, q: number): Pt => [X + Math.cos(t) * 916 * q, Y + 22 + Math.sin(t) * 178 * q];
  for (const q of [0.88, 0.6, 0.55]) basin += `<ellipse cx="${X}" cy="${Y + 22}" rx="${916 * q}" ry="${178 * q}" fill="none" stroke="${SHADE}" stroke-width="${q > 0.8 ? 5 : 3}"/>`;
  for (let i = 0; i < 28; i++) { const t = (i / 28) * Math.PI * 2, [x1, y1] = at(t, 0.61), [x2, y2] = at(t, 0.87); basin += G(x1, y1, x2, y2, 2.4, SHADE); const [x, y] = at(t + Math.PI / 28, 0.74); signs += rune(i * 3, x, y, 20, 10, i % 3 ? SHADE : PALE, 3); }
  // Cracks in the dry floor.
  for (let i = 0; i < 26; i++) { let [x, y] = at(r() * Math.PI * 2, 0.2 + r() * 0.72), a = r() * 6; for (let k = 0; k < 4; k++) { const l = 14 + r() * 24, u = x + Math.cos(a) * l, v = y + Math.sin(a) * l * 0.35; basin += G(x, y, u, v, 2.6 - k * 0.4, SHADE); [x, y] = [u, v]; a += (r() - 0.5) * 2; } }
  // Joints between the blocks of the wall, and a rune on every block.
  for (let i = 0; i < 31; i++) { const t = Math.PI * (i + 0.5) / 31, x = X + Math.cos(t) * 1000, y = Y + Math.sin(t) * 225, m = t + Math.PI / 62, u = X + Math.cos(m) * 1000, v = Y + Math.sin(m) * 225; basin += G(x, y + 2, x, y + 55, 2.6, SHADE) + G(x, y - 2, X + Math.cos(t) * 940, Y + Math.sin(t) * 204, 2.6, STONE); signs += rune(i * 2 + 1, u, v + 29, 13 * Math.max(0.35, Math.sin(m)), 17, i % 4 === 2 ? SHADE : PALE, 3.4); }
  // The middle: steps, a column and an empty bowl.
  const steps = drum(X, 612, 250, 50, 22, SHADE) + disc(r, X, 612, 250, 50, STONE) + drum(X, 584, 170, 34, 22, SHADE) + disc(r, X, 584, 170, 34, PATH);
  const column = P(`M${X - 74} 584L${X - 44} 540L${X - 38} 300L${X + 38} 300L${X + 44} 540L${X + 74} 584Q${X} 602 ${X - 74} 584Z`, STONE) + P(`M${X + 40} 592L${X + 20} 540L${X + 16} 300L${X + 38} 300L${X + 44} 540L${X + 74} 584Z`, SHADE)
    + [350, 415, 480].map((y, i) => rune(i + 3, X - 10, y, 13, 20, PALE, 4)).join('');
  const bowl = P(`M${X - 142} 226C${X - 128} 274 ${X - 74} 288 ${X - 42} 316L${X + 42} 316C${X + 74} 288 ${X + 128} 274 ${X + 142} 226Z`, STONE) + P(`M${X + 60} 240C${X + 56} 274 ${X + 26} 292 ${X + 16} 316L${X + 42} 316C${X + 74} 288 ${X + 128} 274 ${X + 142} 226Z`, SHADE)
    + disc(r, X, 226, 144, 25, PATH, 0.03) + disc(r, X, 228, 118, 17, SHADE, 0.03) + G(X - 84, 222, X - 52, 234, 3, BUSH) + G(X - 52, 234, X - 34, 231, 2, BUSH) + G(X + 40, 214, X + 58, 229, 3, BUSH) + G(X + 58, 229, X + 82, 231, 2, BUSH) + G(X - 104, 262, X - 40, 292, 4, SHADE);
  // The rune stone that stands in the bowl, where the water would have risen.
  const heart = O(X + 4, 232, 66, 9, BUSH) + P(`M${X - 4} 42L${X + 36} 78L${X + 50} 230L${X + 18} 239L${X - 50} 231L${X - 38} 82Z`, STONE) + P(`M${X - 4} 42L${X + 36} 78L${X + 18} 90L${X - 38} 82Z`, PATH) + P(`M${X + 36} 78L${X + 50} 230L${X + 18} 239L${X + 18} 90Z`, SHADE) + rune(4, X - 13, 152, 22, 38, PALE, 6);
  const back = [[1500, 402, 46, 262, 1, 3], [1335, 384, 38, 214, 4, 3], [840, 376, 34, 84, 0, 0], [150, 500, 56, 330, 2, 4]].map(([x, y, w, h, first, n]) => menhir(r, x, y, w, h, first, n)).join('');
  // Nothing between 280 and 780: the title's second line stands there while a player waits for a stranger.
  const things: [typeof rock, number, number, number][] = [
    [bush, 30, 400, 62], [rock, 215, 392, 40], [bush, 960, 362, 46], [rock, 1230, 362, 36], [bush, 1420, 368, 58], [rock, 1585, 386, 44],
  ];
  const front: typeof things = [[rock, 40, 780, 60], [brush, 130, 850, 70], [bush, 24, 895, 84], [bush, 250, 905, 62], [rock, 345, 902, 30], [bush, 1575, 905, 74], [rock, 1480, 905, 34]];
  const draw = (list: typeof things) => list.map(([f, x, y, size]) => f(r, x, y, size)).join('');
  return { sky, turf, far: draw(things), stone: basin + back, signs, middle: steps + column + bowl + heart, front: draw(front) };
})();

/** The colours of a round as variables for the drawings. */
function useInks(round: number) {
  const theme = useTheme(), at = Math.max(0, Math.min(10, round));
  const [ground, path, stone, leaf] = theme === 'paper' ? DAY[at] : darkGround(theme, at / 10);
  return { '--g-ground': ground, '--g-path': path, '--g-rock': stone, '--g-bush': leaf };
}

/** Title screen: an old rune fountain that has run dry. */
export function Fountain() {
  const inks = useInks(1);
  return (
    <div class="moor fountain" aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" style={inks}>
        <defs><linearGradient id="dusksky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={GROUND} /><stop offset=".6" stop-color={PATH} /></linearGradient></defs>
        <rect width="1600" height="900" fill="url(#dusksky)" />
        <g opacity=".3" dangerouslySetInnerHTML={{ __html: FOUNTAIN.sky }} />
        <rect y="350" width="1600" height="550" fill={ROCK} />
        <g opacity=".3" dangerouslySetInnerHTML={{ __html: FOUNTAIN.turf }} />
        <g dangerouslySetInnerHTML={{ __html: FOUNTAIN.far + FOUNTAIN.stone }} />
        <g opacity=".85" dangerouslySetInnerHTML={{ __html: FOUNTAIN.signs }} />
        <g dangerouslySetInnerHTML={{ __html: FOUNTAIN.middle + FOUNTAIN.front }} />
      </svg>
    </div>
  );
}

/** The battlefield behind matches and the inner pages, seen from above at a slant. It darkens as the rounds pass. */
export function Moor({ round = 1 }: { round?: number }) {
  const inks = useInks(round);
  return (
    <div class="moor" aria-hidden="true">
      <svg viewBox="0 0 1600 900" preserveAspectRatio="xMidYMax slice" style={inks}>
        <defs><linearGradient id="moorground" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color={GROUND} /><stop offset=".8" stop-color={ROCK} /></linearGradient></defs>
        <rect width="1600" height="900" fill="url(#moorground)" />
        <g opacity=".3" dangerouslySetInnerHTML={{ __html: FIELD.turf }} />
        <path d={FIELD.rim} fill={BUSH} opacity=".22" />
        <path d={FIELD.path} fill={PATH} opacity=".62" />
        <g opacity=".28" dangerouslySetInnerHTML={{ __html: FIELD.ruts }} />
        <g dangerouslySetInnerHTML={{ __html: FIELD.props }} />
        <g class="moor-dust" opacity=".14" dangerouslySetInnerHTML={{ __html: FIELD.dust }} />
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
