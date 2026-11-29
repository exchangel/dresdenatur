// Build-time OpenStreetMap jobs. The app never queries OSM services at runtime.
//  1. The fixed region polygon for "% of Saxon Switzerland seen": the national park plus the
//     surrounding landscape protection area (German side), simplified.
//  2. A check that every osm_id in data/places.yaml still points where the YAML says.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import union from '@turf/union';
import simplify from '@turf/simplify';
import area from '@turf/area';
import { featureCollection } from '@turf/helpers';
import type { Feature, MultiPolygon, Polygon } from 'geojson';

const root = join(import.meta.dirname, '..');
const NOMINATIM = 'https://nominatim.openstreetmap.org/lookup';
const UA = {
  'User-Agent': 'dresdenatur-data-script/1.0 (+https://github.com/exchangel/dresdenatur)',
};
const REGION_RELATIONS = ['R1595534', 'R15775245'];

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Lookup {
  osm_type: string;
  osm_id: number;
  lat: string;
  lon: string;
  geojson?: Polygon | MultiPolygon;
}

async function lookup(ids: string[], polygons = false): Promise<Lookup[]> {
  const url =
    `${NOMINATIM}?format=jsonv2&osm_ids=${ids.join(',')}` +
    (polygons ? '&polygon_geojson=1&polygon_threshold=0.0003' : '');
  const res = await fetch(url, { headers: UA });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  return res.json();
}

async function region() {
  const rows = await lookup(REGION_RELATIONS, true);
  const polys = rows
    .filter((r) => r.geojson && /Polygon/.test(r.geojson.type))
    .map(
      (r) =>
        ({ type: 'Feature', properties: {}, geometry: r.geojson }) as Feature<
          Polygon | MultiPolygon
        >,
    );
  if (polys.length !== REGION_RELATIONS.length) throw new Error('region relations missing');
  const merged = union(featureCollection(polys));
  if (!merged) throw new Error('union failed');
  const simple = simplify(merged, { tolerance: 0.0008, highQuality: true });
  simple.properties = {
    name: 'Saxon Switzerland (national park + landscape protection area)',
    source: `OpenStreetMap relations ${REGION_RELATIONS.join(', ')}`,
    area_km2: Math.round(area(simple) / 1e6),
  };
  writeFileSync(join(root, 'public', 'build-data', 'region.json'), JSON.stringify(simple));
  console.log(`region.json: ${simple.properties.area_km2} km²`);
}

interface YPlace {
  id: string;
  coords: [number, number];
  osm_id: string | null;
  children?: YPlace[];
}

const toNominatim = (id: string) => id[0].toUpperCase() + id.split('/')[1];

function metres(a: [number, number], b: [number, number]): number {
  const dLat = (a[0] - b[0]) * 111_320;
  const dLon = (a[1] - b[1]) * 111_320 * Math.cos((a[0] * Math.PI) / 180);
  return Math.hypot(dLat, dLon);
}

async function fromOsmApi(id: string): Promise<{ lat: string; lon: string } | undefined> {
  if (!id.startsWith('node/')) return undefined;
  const res = await fetch(`https://api.openstreetmap.org/api/0.6/${id}.json`, {
    headers: UA,
  });
  if (!res.ok) return undefined;
  const el = ((await res.json()) as { elements: { lat: number; lon: number }[] }).elements[0];
  return el && { lat: String(el.lat), lon: String(el.lon) };
}

async function checkCoords() {
  const places = parse(readFileSync(join(root, 'data', 'places.yaml'), 'utf8')) as YPlace[];
  const all = places.flatMap((p) => [p, ...(p.children ?? [])]).filter((p) => p.osm_id);
  let bad = 0;
  for (let i = 0; i < all.length; i += 40) {
    const chunk = all.slice(i, i + 40);
    const rows = await lookup(chunk.map((p) => toNominatim(p.osm_id!)));
    const byId = new Map(rows.map((r) => [`${r.osm_type}/${r.osm_id}`, r]));
    for (const p of chunk) {
      // Nominatim leaves out some small things (an old mine adit, for one); ask the OSM API.
      const r = byId.get(p.osm_id!) ?? (await fromOsmApi(p.osm_id!));
      if (!r) {
        // Nominatim does not index route relations (hiking trails), so those are skipped.
        if (p.osm_id!.startsWith('relation/')) console.log(`  ${p.id}: ${p.osm_id} skipped`);
        else {
          console.warn(`  ${p.id}: ${p.osm_id} not found`);
          bad++;
        }
        continue;
      }
      const d = metres(p.coords, [Number(r.lat), Number(r.lon)]);
      if (d > 250) {
        console.warn(`  ${p.id}: ${Math.round(d)} m from ${p.osm_id}`);
        bad++;
      }
    }
    await sleep(1100);
  }
  console.log(`coords: ${all.length - bad}/${all.length} match OpenStreetMap`);
}

await region();
await sleep(1100);
await checkCoords();
