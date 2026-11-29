// Where each species has been recorded around Dresden and in Saxon Switzerland, counted per
// square of about 1 km. Only counts, the square's centre and the latest date are kept: no
// observers, no exact points, and records with hidden coordinates are skipped.
import { INAT } from '../src/lib/config';
import type { Bundle } from '../src/lib/schema';

export interface Spot {
  lat: number;
  lon: number;
  n: number;
  last: string;
  box: [number, number, number, number]; // swlat, swlng, nelat, nelng for the iNaturalist link
}
export interface SpotFile {
  updated: string;
  taxa: Record<string, { total: number; spots: Spot[] }>;
}

const CELL_LAT = 0.01;
const CELL_LON = 0.015;
// Enough squares for "which trees grow near this place"; event pages show the first eight.
const KEEP = 60;
const PAGES = 3;
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Obs {
  location: string | null;
  obscured: boolean;
  observed_on: string | null;
}

async function page(taxon: number, n: number): Promise<Obs[]> {
  const q = new URLSearchParams({
    ...Object.fromEntries(Object.entries(INAT.box).map(([k, v]) => [k, String(v)])),
    taxon_id: String(taxon),
    verifiable: 'true',
    acc_below: '1000',
    per_page: '200',
    order_by: 'observed_on',
    page: String(n),
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`https://api.inaturalist.org/v1/observations?${q}`, {
      headers: { 'User-Agent': INAT.userAgent },
    });
    await sleep(INAT.delayMs);
    if (res.ok) return (await res.json()).results as Obs[];
    if (res.status !== 429 && res.status < 500) throw new Error(`iNaturalist ${res.status}`);
    await sleep(10_000 * (attempt + 1));
  }
  throw new Error('iNaturalist kept failing');
}

// Newest first, up to 600 records per species.
async function observations(taxon: number): Promise<Obs[]> {
  const all: Obs[] = [];
  for (let n = 1; n <= PAGES; n++) {
    const got = await page(taxon, n);
    all.push(...got);
    if (got.length < 200) break;
  }
  return all;
}

export function cluster(obs: Obs[]): { total: number; spots: Spot[] } {
  const cells = new Map<
    string,
    { lat: number; lon: number; n: number; last: string; k: number[] }
  >();
  let total = 0;
  for (const o of obs) {
    if (o.obscured || !o.location) continue;
    const [lat, lon] = o.location.split(',').map(Number);
    const i = Math.floor(lat / CELL_LAT);
    const j = Math.floor(lon / CELL_LON);
    const key = `${i}_${j}`;
    const c = cells.get(key) ?? { lat: 0, lon: 0, n: 0, last: '', k: [i, j] };
    c.lat += lat;
    c.lon += lon;
    c.n++;
    if ((o.observed_on ?? '') > c.last) c.last = o.observed_on ?? '';
    cells.set(key, c);
    total++;
  }
  const r3 = (x: number) => Math.round(x * 1000) / 1000;
  const spots = [...cells.values()]
    .sort((a, b) => b.n - a.n || b.last.localeCompare(a.last))
    .slice(0, KEEP)
    .map((c) => ({
      lat: r3(c.lat / c.n),
      lon: r3(c.lon / c.n),
      n: c.n,
      last: c.last,
      box: [
        r3(c.k[0] * CELL_LAT),
        r3(c.k[1] * CELL_LON),
        r3((c.k[0] + 1) * CELL_LAT),
        r3((c.k[1] + 1) * CELL_LON),
      ] as Spot['box'],
    }));
  return { total, spots };
}

export function taxaOf(b: Bundle): number[] {
  const ids = [
    ...b.events.map((e) => e.taxon_id),
    ...b.foraging.map((f) => f.taxon_id),
    ...b.trees.map((tr) => tr.taxon_id),
  ];
  return [...new Set(ids.filter((x): x is number => x !== null))].sort((a, b) => a - b);
}

export async function fetchSpots(b: Bundle): Promise<SpotFile> {
  const taxa: SpotFile['taxa'] = {};
  for (const id of taxaOf(b)) {
    taxa[id] = cluster(await observations(id));
    console.log(`spots ${id}: ${taxa[id].total} records, ${taxa[id].spots.length} squares`);
  }
  return { updated: new Date().toISOString().slice(0, 10), taxa };
}
