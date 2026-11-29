import { ROUTE } from './config';

export type LonLat = [number, number];
export type Coord3 = [number, number, number];

export interface RouteResult {
  coords: Coord3[];
  distance: number; // m
  ascent: number; // m
  descent: number; // m
  duration: number; // minutes, as the provider estimates it
  din: number; // minutes, DIN 33466
  provider: 'openrouteservice' | 'BRouter';
}

// DIN 33466: the longer of horizontal and vertical time plus half of the shorter one.
export function dinMinutes(distanceM: number, ascentM: number, descentM: number): number {
  const h = distanceM / 1000 / ROUTE.flatKmh;
  const v = ascentM / ROUTE.upMh + descentM / ROUTE.downMh;
  return Math.round((Math.max(h, v) + Math.min(h, v) / 2) * 60);
}

// Small bumps in the elevation model add up; only count changes of at least `step` metres.
export function climb(coords: Coord3[], step = 3): { ascent: number; descent: number } {
  let ascent = 0;
  let descent = 0;
  let ref = coords[0]?.[2] ?? 0;
  for (const c of coords) {
    const d = c[2] - ref;
    if (d >= step) {
      ascent += d;
      ref = c[2];
    } else if (d <= -step) {
      descent -= d;
      ref = c[2];
    }
  }
  return { ascent: Math.round(ascent), descent: Math.round(descent) };
}

export async function viaORS(points: LonLat[], key: string): Promise<RouteResult> {
  const res = await fetch('https://api.openrouteservice.org/v2/directions/foot-hiking/geojson', {
    method: 'POST',
    headers: { Authorization: key, 'Content-Type': 'application/json' },
    body: JSON.stringify({ coordinates: points, elevation: true, instructions: false }),
  });
  if (!res.ok) throw new Error(`openrouteservice ${res.status}`);
  const json = await res.json();
  const f = json.features?.[0];
  if (!f) throw new Error('openrouteservice: empty result');
  const s = f.properties.summary;
  const coords = f.geometry.coordinates as Coord3[];
  const ascent = Math.round(f.properties.ascent ?? 0);
  const descent = Math.round(f.properties.descent ?? 0);
  return {
    coords,
    distance: Math.round(s.distance),
    ascent,
    descent,
    duration: Math.round(s.duration / 60),
    din: dinMinutes(s.distance, ascent, descent),
    provider: 'openrouteservice',
  };
}

export async function viaBRouter(points: LonLat[]): Promise<RouteResult> {
  const lonlats = points.map((p) => `${p[0].toFixed(6)},${p[1].toFixed(6)}`).join('|');
  const res = await fetch(
    `https://brouter.de/brouter?lonlats=${lonlats}&profile=hiking-mountain&alternativeidx=0&format=geojson`,
  );
  if (!res.ok) throw new Error(`BRouter ${res.status}: ${(await res.text()).slice(0, 80)}`);
  const json = await res.json();
  const f = json.features?.[0];
  if (!f) throw new Error('BRouter: empty result');
  const coords = f.geometry.coordinates as Coord3[];
  const distance = Number(f.properties['track-length']);
  const { ascent, descent } = climb(coords);
  return {
    coords,
    distance,
    ascent,
    descent,
    duration: Math.round(Number(f.properties['total-time']) / 60),
    din: dinMinutes(distance, ascent, descent),
    provider: 'BRouter',
  };
}

// openrouteservice first when there is a key; its foot profiles had outages in autumn 2026,
// so any failure falls through to BRouter.
export async function route(points: LonLat[], orsKey: string): Promise<RouteResult> {
  if (orsKey) {
    try {
      return await viaORS(points, orsKey);
    } catch {
      /* fall through */
    }
  }
  return viaBRouter(points);
}

const esc = (s: string) =>
  s.replace(
    /[<>&'"]/g,
    (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;', "'": '&apos;', '"': '&quot;' })[c]!,
  );

export function toGPX(
  name: string,
  coords: Coord3[],
  waypoints: { name: string; lon: number; lat: number }[] = [],
): string {
  const wpts = waypoints
    .map(
      (w) =>
        `  <wpt lat="${w.lat.toFixed(6)}" lon="${w.lon.toFixed(6)}"><name>${esc(w.name)}</name></wpt>`,
    )
    .join('\n');
  const pts = coords
    .map(
      (c) =>
        `      <trkpt lat="${c[1].toFixed(6)}" lon="${c[0].toFixed(6)}"><ele>${c[2].toFixed(1)}</ele></trkpt>`,
    )
    .join('\n');
  return `<?xml version="1.0" encoding="UTF-8"?>
<gpx version="1.1" creator="dresdenatur" xmlns="http://www.topografix.com/GPX/1/1">
  <metadata><name>${esc(name)}</name></metadata>
${wpts}
  <trk>
    <name>${esc(name)}</name>
    <trkseg>
${pts}
    </trkseg>
  </trk>
</gpx>
`;
}

// Distance from a point to a polyline in metres, using a local flat projection (fine at this scale).
export function distanceToLine(p: LonLat, line: LonLat[] | Coord3[]): number {
  const k = Math.cos((p[1] * Math.PI) / 180) * 111_320;
  const x = (q: number[]) => (q[0] - p[0]) * k;
  const y = (q: number[]) => (q[1] - p[1]) * 111_320;
  let best = Infinity;
  for (let i = 1; i < line.length; i++) {
    const ax = x(line[i - 1]);
    const ay = y(line[i - 1]);
    const bx = x(line[i]);
    const by = y(line[i]);
    const dx = bx - ax;
    const dy = by - ay;
    const len = dx * dx + dy * dy;
    const tt = len ? Math.max(0, Math.min(1, -(ax * dx + ay * dy) / len)) : 0;
    best = Math.min(best, Math.hypot(ax + tt * dx, ay + tt * dy));
  }
  return line.length === 1 ? Math.hypot(x(line[0]), y(line[0])) : best;
}

export function nearestStop<T extends { coords: [number, number] }>(
  stops: T[],
  lat: number,
  lon: number,
): T | undefined {
  let best: T | undefined;
  let bd = Infinity;
  for (const s of stops) {
    const d = Math.hypot(s.coords[0] - lat, (s.coords[1] - lon) * Math.cos((lat * Math.PI) / 180));
    if (d < bd) {
      bd = d;
      best = s;
    }
  }
  return best;
}
