// How popular each place is: Wikipedia page views of its articles over the last 12 full months,
// summed over languages. The app turns the totals into a 0..1 score (log scale), so only the order
// and rough distance between places matter.
//   npm run fetch:popularity
// The monthly refresh job calls fetchPopularity() too.
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Bundle, Place } from '../src/lib/schema';
import { INAT } from '../src/lib/config';

const API = 'https://wikimedia.org/api/rest_v1/metrics/pageviews/per-article';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const pad = (n: number) => String(n).padStart(2, '0');

// "de:Bastei (Fels)" for each article of a place. Without wiki_articles, the Wikipedia links in
// its sources are used.
export function articlesOf(p: Place): string[] {
  if (p.wiki_articles.length) return p.wiki_articles;
  return p.sources.flatMap((s) => {
    const m = s.match(/^https:\/\/([a-z]{2})\.wikipedia\.org\/wiki\/(.+)$/);
    return m ? [`${m[1]}:${decodeURIComponent(m[2]).replace(/_/g, ' ')}`] : [];
  });
}

// The last 12 complete months before `today`, as the API's YYYYMMDDHH range.
export function lastYear(today: Date): { start: string; end: string } {
  const y = today.getUTCFullYear();
  const m = today.getUTCMonth(); // 0-based: the current month, which is not complete
  const first = new Date(Date.UTC(y, m - 12, 1));
  const last = new Date(Date.UTC(y, m, 0));
  const fmt = (d: Date) =>
    `${d.getUTCFullYear()}${pad(d.getUTCMonth() + 1)}${pad(d.getUTCDate())}00`;
  return { start: fmt(first), end: fmt(last) };
}

async function views(article: string, range: { start: string; end: string }): Promise<number> {
  const [lang, ...rest] = article.split(':');
  const title = encodeURIComponent(rest.join(':').replace(/ /g, '_'));
  const url = `${API}/${lang}.wikipedia/all-access/user/${title}/monthly/${range.start}/${range.end}`;
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(url, { headers: { 'User-Agent': INAT.userAgent } });
    await sleep(200);
    if (res.ok) {
      const body = (await res.json()) as { items: { views: number }[] };
      return body.items.reduce((sum, i) => sum + i.views, 0);
    }
    if (res.status === 404) {
      console.warn(`  no page views for ${article}`);
      return 0;
    }
    if (res.status !== 429 && res.status < 500)
      throw new Error(`pageviews ${res.status} ${article}`);
    await sleep(5_000 * (attempt + 1));
  }
  throw new Error(`pageviews kept failing for ${article}`);
}

export async function fetchPopularity(bundle: Bundle, today = new Date()) {
  const range = lastYear(today);
  const out: Record<string, number> = {};
  for (const p of bundle.places) {
    let sum = 0;
    for (const a of articlesOf(p)) sum += await views(a, range);
    out[p.id] = sum;
    console.log(`${p.id}: ${sum}`);
  }
  return { from: range.start.slice(0, 8), to: range.end.slice(0, 8), views: out };
}

if (process.argv[1]?.endsWith('fetch-popularity.ts')) {
  const { loadBundle } = await import('./build-data');
  const result = await fetchPopularity(loadBundle());
  const file = join(import.meta.dirname, '..', 'public', 'build-data', 'popularity.json');
  writeFileSync(file, JSON.stringify(result, null, 1) + '\n');
  console.log(`popularity.json: ${Object.keys(result.views).length} places`);
}
