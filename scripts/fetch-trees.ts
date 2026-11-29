// Downloads Dresden's city trees, natural monuments and especially valuable trees from the
// city WFS (Landeshauptstadt Dresden, DL-DE BY 2.0) and writes small tiles for the app.
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = join(import.meta.dirname, '..');
const out = join(root, 'public', 'build-data');
const WFS = 'https://kommisdd.dresden.de/net3/public/ogcsl.ashx';
// 0.01° tiles are roughly 1.1 km x 0.7 km here; a phone loads only the visible ones.
const TILE = 0.01;

interface Feature<P> {
  geometry: { type: string; coordinates: unknown };
  properties: P;
}

// The service ignores startIndex, so paging returns the same features again. One request for
// everything works (about 60 MB for the trees).
async function wfs<P>(nodeId: number, typeName: string): Promise<Feature<P>[]> {
  const url =
    `${WFS}?NODEID=${nodeId}&Service=WFS&Version=2.0.0&Request=GetFeature&typeNames=${typeName}` +
    `&outputFormat=application/geo%2Bjson&srsName=urn:ogc:def:crs:EPSG::4326`;
  const res = await fetch(url, { signal: AbortSignal.timeout(10 * 60_000) });
  if (!res.ok) throw new Error(`WFS ${nodeId}: ${res.status}`);
  const json = (await res.json()) as { features: Feature<P>[] };
  return json.features;
}

// Polygon centre is good enough for a marker; these areas are small.
function centre(g: Feature<unknown>['geometry']): [number, number] {
  const pts: number[][] = [];
  const walk = (c: unknown) => {
    if (Array.isArray(c) && typeof c[0] === 'number') pts.push(c as number[]);
    else if (Array.isArray(c)) c.forEach(walk);
  };
  walk(g.coordinates);
  const lon = pts.reduce((s, p) => s + p[0], 0) / pts.length;
  const lat = pts.reduce((s, p) => s + p[1], 0) / pts.length;
  return [Math.round(lat * 1e5) / 1e5, Math.round(lon * 1e5) / 1e5];
}

interface TreeProps {
  art_botanisch: string | null;
  art_deutsch: string | null;
  jalter: string | null;
  baumhoehe_akt: number | null;
}

async function cityTrees() {
  const feats = await wfs<TreeProps>(1633, 'cls:L1261');
  const species: { latin: string; de: string }[] = [];
  const index = new Map<string, number>();
  const tiles = new Map<string, number[][]>();
  for (const f of feats) {
    if (f.geometry?.type !== 'Point') continue;
    const [lon, lat] = f.geometry.coordinates as number[];
    const latin = (f.properties.art_botanisch ?? '').trim() || '?';
    let si = index.get(latin);
    if (si === undefined) {
      si = species.length;
      index.set(latin, si);
      species.push({ latin, de: (f.properties.art_deutsch ?? '').trim() });
    }
    const age = Number.parseInt((f.properties.jalter ?? '').trim(), 10);
    const key = `${Math.floor(lat / TILE)}_${Math.floor(lon / TILE)}`;
    const row = [
      Math.round(lat * 1e5) / 1e5,
      Math.round(lon * 1e5) / 1e5,
      si,
      Number.isFinite(age) ? age : -1,
      f.properties.baumhoehe_akt ?? -1,
    ];
    const t = tiles.get(key);
    if (t) t.push(row);
    else tiles.set(key, [row]);
  }
  const dir = join(out, 'trees');
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  for (const [key, rows] of tiles) writeFileSync(join(dir, `${key}.json`), JSON.stringify(rows));
  writeFileSync(
    join(dir, 'index.json'),
    JSON.stringify({
      tile: TILE,
      // row layout: lat, lon, species index, age in years (-1 unknown), height in m (-1 unknown)
      fields: ['lat', 'lon', 'species', 'age', 'height'],
      species,
      tiles: Object.fromEntries([...tiles].map(([k, v]) => [k, v.length])),
      count: feats.length,
      fetched: new Date().toISOString().slice(0, 10),
    }),
  );
  console.log(`city trees: ${feats.length} in ${tiles.size} tiles, ${species.length} species`);
}

interface MonumentProps {
  name: string;
  art: string;
  text: string | null;
}
interface ValuableProps {
  baumbezeichnung: string;
  baumart: string;
  stammumfang_cm: number | null;
  bemerk: string | null;
  art: string;
}

async function monuments() {
  const nd = await wfs<MonumentProps>(51, 'cls:L34');
  const bw = await wfs<ValuableProps>(1058, 'cls:L807');
  const items = [
    ...nd
      .filter((f) => f.geometry)
      .map((f) => ({
        kind: 'natural_monument',
        name: f.properties.name,
        type: f.properties.art,
        coords: centre(f.geometry),
        text: (f.properties.text ?? '').replace(/\r?\n/g, ' ').trim(),
      })),
    ...bw
      .filter((f) => f.geometry)
      .map((f) => ({
        kind: 'valuable_tree',
        name: f.properties.baumbezeichnung,
        latin: f.properties.baumart,
        girth_cm: f.properties.stammumfang_cm,
        coords: centre(f.geometry),
        text: (f.properties.bemerk ?? '').trim(),
      })),
  ];
  writeFileSync(join(out, 'monuments.json'), JSON.stringify(items));
  console.log(`monuments: ${nd.length} natural monuments, ${bw.length} valuable trees`);
}

mkdirSync(out, { recursive: true });
await cityTrees();
await monuments();
