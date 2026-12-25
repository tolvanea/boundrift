/** Download the official card scans used by the local game. Riot assets stay out of Git. */
import { mkdir, rename, writeFile } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import path from 'node:path';
import { CARDS } from '../src/shared/cards.ts';
import { WARDENS } from '../src/shared/wardens.ts';
import { SITES } from '../src/shared/sites.ts';

interface GalleryImage { url: string; dimensions?: { width: number; height: number } }
interface GalleryCard { publicCode: string; name: string; subtitle?: string; cardImage?: GalleryImage }
interface GalleryPage { data: GalleryCard[]; metadata: { totalItems: number } }
interface Needed { id: string; code: string }

const ROOT = new URL('..', import.meta.url).pathname;
const OUT = path.join(ROOT, 'public', 'cards');
const API = 'https://content.publishing.riotgames.com/publishing-content/v2.0/public/channel/riftbound_website/list/riftbound_gallery_cards';
const force = process.argv.includes('--force');
const needed: Needed[] = [
  ...CARDS.map(c => ({ id: c.id, code: c.code ?? '' })),
  ...WARDENS.map(w => ({ id: w.id, code: w.code ?? '' })),
  ...SITES.map(s => ({ id: s.id, code: s.code ?? '' })),
];
const missing = needed.filter(x => !x.code);
if (missing.length) throw new Error(`Missing official collector codes: ${missing.map(x => x.id).join(', ')}`);
const uniqueCodes = new Set(needed.map(x => x.code));
if (uniqueCodes.size !== needed.length) throw new Error('Every internal card id must have a distinct official collector code.');

async function get(url: string, attempts = 4): Promise<Response> {
  let last: unknown;
  for (let i = 0; i < attempts; i++) {
    try {
      const r = await fetch(url, { headers: { 'user-agent': 'Riftbound-unofficial-local-art-sync/1.0' } });
      if (r.ok) return r;
      last = new Error(`${r.status} ${r.statusText}`);
    } catch (e) { last = e; }
    await new Promise(resolve => setTimeout(resolve, 400 * (i + 1)));
  }
  throw last;
}

async function gallery(): Promise<Map<string, GalleryCard>> {
  const cards = new Map<string, GalleryCard>();
  let from = 0, total = 1;
  while (from < total) {
    const url = `${API}?locale=en_US&from=${from}&limit=200`;
    const page = await (await get(url)).json() as GalleryPage;
    total = page.metadata.totalItems;
    for (const c of page.data) if (!cards.has(c.publicCode)) cards.set(c.publicCode, c);
    from += page.data.length;
    if (!page.data.length) throw new Error('The official gallery returned an incomplete page.');
  }
  return cards;
}

function imageUrl(source: string, crop: boolean, landscape: boolean): string {
  const url = new URL(source);
  url.searchParams.set('fm', 'webp');
  if (!crop) {
    url.searchParams.set('w', landscape ? '1039' : '744');
    return url.toString();
  }
  // Portrait cards: the full-bleed illustration above the name/type band.
  // Battlefields: the illustration between the two rules bands.
  const rect = landscape ? [0.039, 0.195, 0.923, 0.47] : [0.081, 0.012, 0.839, 0.422];
  // Dimensions are normalized by Sanity when rect is expressed in pixels; use the
  // dimensions encoded in the official image URL (…-744x1039.png).
  const match = source.match(/-(\d+)x(\d+)\.[a-z]+(?:\?|$)/i);
  if (!match) throw new Error(`Cannot determine source dimensions: ${source}`);
  const w = Number(match[1]), h = Number(match[2]);
  const [x, y, cw, ch] = rect.map((n, i) => Math.round(n * (i % 2 ? h : w)));
  url.searchParams.set('rect', `${x},${y},${cw},${ch}`);
  url.searchParams.set('w', String(cw));
  url.searchParams.set('h', String(ch));
  return url.toString();
}

async function save(url: string, dest: string): Promise<void> {
  if (!force && existsSync(dest)) return;
  const response = await get(url);
  const bytes = Buffer.from(await response.arrayBuffer());
  if (bytes.length < 1000 || !bytes.subarray(0, 16).includes(Buffer.from('WEBP'))) throw new Error(`Not a WebP image: ${url}`);
  const temp = `${dest}.${process.pid}.tmp`;
  await writeFile(temp, bytes);
  await rename(temp, dest);
}

async function main(): Promise<void> {
  await mkdir(OUT, { recursive: true });
  console.log('Reading the official Riftbound card gallery…');
  const official = await gallery();
  const jobs = needed.map(x => {
    const card = official.get(x.code);
    if (!card?.cardImage?.url) throw new Error(`${x.code} (${x.id}) was not found in the official gallery.`);
    const landscape = SITES.some(s => s.id === x.id);
    return { ...x, card, landscape };
  });
  let done = 0;
  const worker = async () => {
    for (let i = 0; i < jobs.length; i++) {
      const job = jobs[i];
      // Claim a job synchronously before awaiting; six workers share this array.
      if ((job as typeof job & { claimed?: boolean }).claimed) continue;
      (job as typeof job & { claimed?: boolean }).claimed = true;
      const source = job.card.cardImage!.url;
      await save(imageUrl(source, false, job.landscape), path.join(OUT, `${job.id}.webp`));
      await save(imageUrl(source, true, job.landscape), path.join(OUT, `${job.id}-art.webp`));
      done++;
      console.log(`[${done}/${jobs.length}] ${job.code} → ${job.id}`);
    }
  };
  await Promise.all(Array.from({ length: 6 }, worker));
  const manifest = jobs.map(({ id, code, card }) => ({ id, code, name: card.subtitle ? `${card.name}, ${card.subtitle}` : card.name, source: card.cardImage!.url }));
  await writeFile(path.join(OUT, 'manifest.json'), JSON.stringify({ source: 'https://playriftbound.com/en-us/card-gallery/', downloadedAt: new Date().toISOString(), cards: manifest }, null, 2) + '\n');
  console.log(`Saved ${jobs.length * 2} local WebP files to ${OUT}. This directory is ignored by Git.`);
}

await main();
