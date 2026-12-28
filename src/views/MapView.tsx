import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import * as maplibregl from 'maplibre-gl';
import type { GeoJSONSource, Map as MLMap } from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?url';
import mlcontour from 'maplibre-contour';
import type { Feature, FeatureCollection } from 'geojson';
import type { Place, Bundle, Lang } from '../lib/schema';
import { fogMask, percentSeen, revealed, type Area } from '../lib/fog';
import {
  distanceToLine,
  nearestStop,
  route as getRoute,
  toGPX,
  type RouteResult,
  type LonLat,
} from '../lib/routing';
import { ORS_KEY } from '../lib/config';
import { formatDuration, pick, t } from '../i18n';
import {
  checksFor,
  liveRecords,
  saveRecord,
  updateSettings,
  useAppState,
  visitedPlaces,
  type CheckData,
  type RouteData,
} from '../store/state';
import { addPins, pinId, pinKind } from '../ui/mapPins';
import { useLang } from '../ui/parts';
import { href } from '../ui/router';
import { todayISO } from '../ui/time';
import { loadSpots, type SpotFile } from '../ui/spots';
import { windowContains } from '../lib/season';

const base = import.meta.env.BASE_URL;
// MapLibre finds its worker next to its own module, which breaks once vite bundles it.
maplibregl.setWorkerUrl(workerUrl);
const dark = () => matchMedia('(prefers-color-scheme: dark)').matches;

// relief: elevation tiles from the AWS open data terrain set, used for the hillshade and, through
// maplibre-contour, for contour lines drawn in the browser.
const DEM_URL = 'https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png';
const dem = new mlcontour.DemSource({
  url: DEM_URL,
  encoding: 'terrarium',
  maxzoom: 13,
  worker: true,
});
dem.setupMaplibre(maplibregl);
const TRAILS_URL = 'https://tile.waymarkedtrails.org/hiking/{z}/{x}/{y}.png';

// the dark base map is all greys with paths almost invisible. tint it with the app colours.
const DARK_TINT: [string, string, string | number][] = [
  ['background', 'background-color', '#111914'],
  ['landcover_wood', 'fill-color', '#1b2e22'],
  ['landuse_park', 'fill-color', '#1b2e22'],
  ['landuse_residential', 'fill-color', '#1a211c'],
  ['water', 'fill-color', '#12262b'],
  ['waterway', 'line-color', '#1d3a40'],
  ['highway_path', 'line-color', '#6f8f78'],
  ['highway_minor', 'line-color', '#33443a'],
  ['highway_major_casing', 'line-color', '#4a5e50'],
  ['highway_major_inner', 'line-color', '#26342b'],
  ['highway_major_subtle', 'line-color', '#3a4a40'],
  ['railway', 'line-color', '#4a5e50'],
  ['railway_minor', 'line-color', '#4a5e50'],
  ['railway_transit', 'line-color', '#4a5e50'],
];

// the light base map redrawn in the app's colours: pale land, one road colour, inked water
const LAND: Record<string, string> = {
  landcover_wood: '#c2d8b5',
  landcover_grass: '#d3e1c4',
  landcover_sand: '#e9e5cb',
  park: '#cbdebf',
  landuse_residential: '#dfe2d3',
  building: '#cfd3c2',
};
function drawnLook(m: MLMap, ink: string) {
  const layers = m.getStyle().layers;
  for (const l of layers) {
    const from = 'source-layer' in l ? l['source-layer'] : '';
    if (l.type === 'background') m.setPaintProperty(l.id, 'background-color', '#e6eada');
    if (l.type === 'fill' && LAND[l.id]) m.setPaintProperty(l.id, 'fill-color', LAND[l.id]);
    if (l.type === 'fill' && from === 'water') m.setPaintProperty(l.id, 'fill-color', '#bcdcea');
    if (l.type === 'line' && from === 'waterway') m.setPaintProperty(l.id, 'line-color', '#7fb2c9');
    if (l.type === 'line' && from === 'transportation')
      m.setPaintProperty(
        l.id,
        'line-color',
        /casing|rail/.test(l.id) ? '#98a392' : /path/.test(l.id) ? '#7d8a72' : '#f7f8f0',
      );
    if (l.type === 'symbol' && (from === 'place' || from === 'water_name'))
      m.setPaintProperty(l.id, 'text-color', ink);
  }
  const road = layers.find((l) => 'source-layer' in l && l['source-layer'] === 'transportation');
  if (m.getSource('openmaptiles') && !m.getLayer('water-ink'))
    m.addLayer(
      {
        id: 'water-ink',
        type: 'line',
        source: 'openmaptiles',
        'source-layer': 'water',
        paint: { 'line-color': ink, 'line-width': 1 },
      },
      road?.id,
    );
}

function addBase(
  m: MLMap,
  isDark: boolean,
  c: { ink: string; soft: string; surface: string; moss: string },
) {
  const layers = m.getStyle().layers;
  if (isDark) {
    for (const [id, prop, value] of DARK_TINT)
      if (m.getLayer(id))
        m.setPaintProperty(id, prop as keyof maplibregl.AllPaintProperties, value);
  } else drawnLook(m, c.ink);
  const firstSymbol = layers.find((l) => l.type === 'symbol')?.id;
  const firstRoad =
    layers.find(
      (l) =>
        'source-layer' in l && ['transportation', 'building'].includes(l['source-layer'] as string),
    )?.id ?? firstSymbol;

  if (!m.getSource('dem'))
    m.addSource('dem', {
      type: 'raster-dem',
      tiles: [dem.sharedDemProtocolUrl],
      encoding: 'terrarium',
      tileSize: 256,
      maxzoom: 13,
      attribution: 'Relief: Terrain Tiles (Mapzen, AWS Open Data)',
    });
  if (!m.getLayer('hillshade'))
    m.addLayer(
      {
        id: 'hillshade',
        type: 'hillshade',
        source: 'dem',
        paint: {
          'hillshade-exaggeration': isDark ? 0.45 : 0.3,
          'hillshade-shadow-color': isDark ? '#050806' : '#2f4a38',
          'hillshade-highlight-color': isDark ? '#3d5a46' : '#ffffff',
          'hillshade-accent-color': isDark ? '#0b120e' : '#2f4a38',
        },
      },
      firstRoad,
    );

  if (!m.getSource('contours'))
    m.addSource('contours', {
      type: 'vector',
      tiles: [
        dem.contourProtocolUrl({
          thresholds: { 11: [100, 500], 12: [50, 200], 13: [20, 100], 15: [10, 50] },
          elevationKey: 'ele',
          levelKey: 'level',
          contourLayer: 'contours',
        }),
      ],
      maxzoom: 15,
    });
  if (!m.getLayer('contour-lines'))
    m.addLayer(
      {
        id: 'contour-lines',
        type: 'line',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 11,
        paint: {
          'line-color': c.moss,
          'line-opacity': ['match', ['get', 'level'], 1, 0.55, 0.3],
          'line-width': ['match', ['get', 'level'], 1, 1, 0.5],
        },
      },
      firstSymbol,
    );
  if (!m.getLayer('contour-labels'))
    m.addLayer(
      {
        id: 'contour-labels',
        type: 'symbol',
        source: 'contours',
        'source-layer': 'contours',
        minzoom: 12,
        filter: ['>', ['get', 'level'], 0],
        layout: {
          'symbol-placement': 'line',
          'text-field': ['concat', ['number-format', ['get', 'ele'], {}], ' m'],
          'text-size': 10,
          'text-font': ['Noto Sans Regular'],
        },
        paint: { 'text-color': c.soft, 'text-halo-color': c.surface, 'text-halo-width': 1 },
      },
      firstSymbol,
    );

  if (!m.getSource('trails'))
    m.addSource('trails', {
      type: 'raster',
      tiles: [TRAILS_URL],
      tileSize: 256,
      maxzoom: 17,
      attribution:
        'Hiking routes: <a href="https://hiking.waymarkedtrails.org" target="_blank" rel="noopener">Waymarked Trails</a> (CC BY-SA)',
    });
  if (!m.getLayer('trails'))
    m.addLayer(
      {
        id: 'trails',
        type: 'raster',
        source: 'trails',
        // from further out the colours cover everything else
        minzoom: 11.5,
        paint: { 'raster-opacity': 0.75 },
      },
      firstSymbol,
    );

  // peaks with their height, from the same OpenMapTiles data the base map uses.
  if (!m.getLayer('peaks'))
    m.addLayer({
      id: 'peaks',
      type: 'symbol',
      source: 'openmaptiles',
      'source-layer': 'mountain_peak',
      minzoom: 10.5,
      filter: ['has', 'ele'],
      layout: {
        'text-field': [
          'format',
          ['coalesce', ['get', 'name:de'], ['get', 'name'], ''],
          {},
          '\n',
          {},
          ['concat', ['to-string', ['get', 'ele']], ' m'],
          { 'font-scale': 0.85 },
        ],
        'text-size': 11,
        'text-font': ['Noto Sans Regular'],
        'text-anchor': 'top',
        'text-offset': [0, 0.4],
        'text-optional': true,
      },
      paint: { 'text-color': c.soft, 'text-halo-color': c.surface, 'text-halo-width': 1.2 },
    });
}
const styleUrl = () => `https://tiles.openfreemap.org/styles/${dark() ? 'dark' : 'liberty'}`;
const css = (name: string) =>
  getComputedStyle(document.documentElement).getPropertyValue(name).trim();

interface Stop {
  id: string;
  name: string;
  coords: [number, number]; // lat, lon
  parent?: Place;
}

function allStops(bundle: Bundle, lang: Lang): Map<string, Stop> {
  const m = new Map<string, Stop>();
  for (const p of bundle.places) {
    m.set(p.id, { id: p.id, name: pick(p.name, lang), coords: p.coords });
    for (const c of p.children)
      m.set(c.id, { id: c.id, name: pick(c.name, lang), coords: c.coords, parent: p });
  }
  return m;
}

// "@50.984_14.08" in a route is a recorded spot from an event page. it borrows the transit
// stops of the nearest place.
function spotStop(id: string, bundle: Bundle, lang: Lang): Stop | undefined {
  const [lat, lon] = id.slice(1).split('_').map(Number);
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  const d = (p: Place) => Math.hypot(p.coords[0] - lat, (p.coords[1] - lon) * 0.63);
  const parent = [...bundle.places].sort((a, b) => d(a) - d(b))[0];
  return { id, name: t(lang, 'route.spot'), coords: [lat, lon], parent };
}

const fc = (features: Feature[]): FeatureCollection => ({ type: 'FeatureCollection', features });
const pt = (lat: number, lon: number, props: Record<string, unknown>): Feature => ({
  type: 'Feature',
  properties: props,
  geometry: { type: 'Point', coordinates: [lon, lat] },
});

// greedy nearest-neighbour order from the start stop; good enough for two or three places.
function orderStops(start: [number, number], stops: Stop[]): Stop[] {
  const left = [...stops];
  const out: Stop[] = [];
  let cur = start;
  while (left.length) {
    let bi = 0;
    let bd = Infinity;
    left.forEach((s, i) => {
      const d = Math.hypot(s.coords[0] - cur[0], s.coords[1] - cur[1]);
      if (d < bd) {
        bd = d;
        bi = i;
      }
    });
    cur = left[bi].coords;
    out.push(...left.splice(bi, 1));
  }
  return out;
}

type TreeIndex = {
  tile: number;
  species: { latin: string; de: string }[];
  tiles: Record<string, number>;
};
let treeIndex: Promise<TreeIndex> | null = null;
const tileCache = new Map<string, Promise<number[][]>>();
function loadIndex() {
  treeIndex ??= fetch(`${base}build-data/trees/index.json`).then((r) => r.json());
  return treeIndex;
}
async function loadTiles(bounds: [number, number, number, number]): Promise<number[][]> {
  const idx = await loadIndex();
  const [w, s, e, n] = bounds;
  const keys: string[] = [];
  for (let la = Math.floor(s / idx.tile); la <= Math.floor(n / idx.tile); la++)
    for (let lo = Math.floor(w / idx.tile); lo <= Math.floor(e / idx.tile); lo++)
      if (idx.tiles[`${la}_${lo}`]) keys.push(`${la}_${lo}`);
  if (keys.length > 40) return [];
  const rows = await Promise.all(
    keys.map((k) => {
      let p = tileCache.get(k);
      if (!p) {
        p = fetch(`${base}build-data/trees/${k}.json`).then((r) => r.json());
        tileCache.set(k, p);
      }
      return p;
    }),
  );
  return rows.flat();
}

// keep the route clear of the route sheet: on the right on wide screens, at the bottom on phones.
function routePadding(el: HTMLElement) {
  // next to the week list the map is narrow even on a wide screen
  return el.clientWidth > 800
    ? { top: 70, bottom: 40, left: 40, right: 420 }
    : { top: 70, bottom: Math.round(el.clientHeight * 0.58) + 20, left: 30, right: 30 };
}

const speciesKey = (latin: string) => latin.split(' ').slice(0, 2).join(' ').replace(/['"]/g, '');

export function MapView({ initial }: { initial?: string }) {
  const { bundle, settings, records } = useAppState();
  const lang = useLang();
  const el = useRef<HTMLDivElement>(null);
  const map = useRef<MLMap | null>(null);
  const [loaded, setLoaded] = useState(0);
  const [region, setRegion] = useState<Area | null>(null);
  const [monuments, setMonuments] = useState<Feature[]>([]);
  const [sheet, setSheet] = useState<'route' | 'layers' | 'trees' | null>(initial ? 'route' : null);
  const [picked, setPicked] = useState<string[]>(initial ? initial.split(',') : []);
  const [startId, setStartId] = useState<string>('');
  const [endId, setEndId] = useState<string>('');
  const [result, setResult] = useState<RouteResult | null>(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [visited, setVisited] = useState(0);
  const [near, setNear] = useState<{ state: string; list?: [string, number][]; n?: number }>({
    state: '',
  });

  const stops = useMemo(() => allStops(bundle!, lang), [bundle, lang]);
  const [spotData, setSpotData] = useState<SpotFile | null>(null);
  useEffect(() => void loadSpots().then(setSpotData), []);
  const stopFor = (id: string) =>
    stops.get(id) ?? (id.startsWith('@') ? spotStop(id, bundle!, lang) : undefined);
  const layers = settings.layers;

  // seen area: buffers around the places and small things i checked (and around routes marked
  // walked in older versions of the app).
  const doneRoutes = liveRecords<RouteData>('route').filter((r) => r.data.doneOn);
  const seenPoints = liveRecords<CheckData>('checkin')
    .filter((c) => /^(child|place):/.test(c.data.target))
    .map((c) => stops.get(c.data.target.split(':')[1]))
    .filter(Boolean)
    .map((s) => [s!.coords[1], s!.coords[0]] as [number, number]);
  const seen = useMemo(
    () =>
      revealed(
        doneRoutes.map((r) => r.data.coords.map((c) => [c[0], c[1]] as [number, number])),
        seenPoints,
        settings.revealMeters,
      ),
    [records, settings.revealMeters],
  );
  const pct = region ? percentSeen(seen, region) : 0;

  useEffect(() => {
    fetch(`${base}build-data/region.json`)
      .then((r) => r.json())
      .then(setRegion)
      .catch(() => {});
    fetch(`${base}build-data/monuments.json`)
      .then((r) => r.json())
      .then((items: { kind: string; name: string; coords: [number, number]; latin?: string }[]) =>
        setMonuments(
          items.map((m) =>
            pt(m.coords[0], m.coords[1], { name: m.name, kind: m.kind, latin: m.latin ?? '' }),
          ),
        ),
      )
      .catch(() => {});
  }, []);

  // opened from a place or a spot: start on those stops instead of the overview.
  const startAt = picked.map(stopFor).filter((s): s is NonNullable<typeof s> => !!s);
  useEffect(() => {
    const first = startAt[0];
    const m = new maplibregl.Map({
      container: el.current!,
      style: styleUrl(),
      ...(first
        ? { center: [first.coords[1], first.coords[0]] as [number, number], zoom: 12 }
        : {
            bounds: [
              [13.88, 50.84],
              [14.4, 51.03],
            ] as [[number, number], [number, number]],
          }),
      attributionControl: { compact: false },
    });
    m.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'bottom-right');
    m.addControl(new maplibregl.GeolocateControl({ trackUserLocation: false }), 'bottom-right');
    m.on('style.load', () => setLoaded((n) => n + 1));
    if (first)
      m.once('load', () => {
        const lons = startAt.map((s) => s.coords[1]);
        const lats = startAt.map((s) => s.coords[0]);
        m.fitBounds(
          [
            [Math.min(...lons), Math.min(...lats)],
            [Math.max(...lons), Math.max(...lats)],
          ],
          { padding: routePadding(m.getContainer()), maxZoom: 13, duration: 0 },
        );
      });
    map.current = m;
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const onScheme = () => m.setStyle(styleUrl());
    mq.addEventListener('change', onScheme);
    return () => {
      mq.removeEventListener('change', onScheme);
      m.remove();
    };
  }, []);

  // data layers, re-added whenever the base style changes (light/dark).
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded) return;
    const moss = css('--accent') || '#2e6a44';
    const accent = css('--icon-accent') || '#2e8a55';
    const ink = css('--ink') || '#1d2a21';
    const fog = css('--fog') || '#4f6b58';
    const surface = css('--surface') || '#fff';
    const amber = css('--amber') || '#b7791f';
    const rust = css('--warn') || '#9e3f2b';
    const berry = css('--berry') || '#7b3f8f';
    const soft = css('--ink-soft') || '#4f5e53';

    addBase(m, dark(), { ink, soft: css('--ink-soft') || '#4f5e53', surface, moss });
    addPins(m, { fill: css('--pastel') || '#bfe0c4', picked: surface, line: ink, badge: amber });

    const set = (id: string, data: FeatureCollection) => {
      const s = m.getSource(id) as GeoJSONSource | undefined;
      if (s) s.setData(data);
      else m.addSource(id, { type: 'geojson', data });
    };
    const layer = (spec: maplibregl.LayerSpecification) => {
      if (!m.getLayer(spec.id)) m.addLayer(spec);
    };

    set('fog', fc(region || seen ? [fogMask(seen)] : []));
    layer({
      id: 'fog',
      type: 'fill',
      source: 'fog',
      paint: { 'fill-color': fog, 'fill-opacity': settings.fogOpacity },
    });
    m.setPaintProperty('fog', 'fill-opacity', settings.fogOpacity);
    set('region', fc(region ? [region] : []));
    layer({
      id: 'region',
      type: 'line',
      source: 'region',
      paint: { 'line-color': moss, 'line-width': 1, 'line-opacity': 0.5, 'line-dasharray': [2, 2] },
    });

    set(
      'done',
      fc(
        doneRoutes.map((r) => ({
          type: 'Feature',
          properties: {},
          geometry: { type: 'LineString', coordinates: r.data.coords.map((c) => [c[0], c[1]]) },
        })),
      ),
    );
    layer({
      id: 'done',
      type: 'line',
      source: 'done',
      paint: { 'line-color': moss, 'line-width': 2.5, 'line-opacity': 0.6 },
    });
    set(
      'route',
      fc(
        result
          ? [
              {
                type: 'Feature',
                properties: {},
                geometry: {
                  type: 'LineString',
                  coordinates: result.coords.map((c) => [c[0], c[1]]),
                },
              },
            ]
          : [],
      ),
    );
    layer({
      id: 'route',
      type: 'line',
      source: 'route',
      paint: { 'line-color': moss, 'line-width': 4 },
    });

    set('monuments', fc(monuments));
    layer({
      id: 'monuments',
      type: 'circle',
      source: 'monuments',
      paint: {
        'circle-radius': 3.5,
        'circle-color': soft,
        'circle-stroke-color': surface,
        'circle-stroke-width': 1,
      },
    });

    set('trees', fc([]));
    layer({
      id: 'trees',
      type: 'circle',
      source: 'trees',
      minzoom: 15,
      paint: { 'circle-radius': 2.5, 'circle-color': accent, 'circle-opacity': 0.7 },
    });

    const childFeatures = bundle!.places.flatMap((p) =>
      p.children.map((c) =>
        pt(c.coords[0], c.coords[1], {
          id: c.id,
          name: pick(c.name, lang),
          seen: checksFor(`child:${c.id}`).length > 0,
        }),
      ),
    );
    set('children', fc(childFeatures));
    layer({
      id: 'children',
      type: 'circle',
      source: 'children',
      minzoom: 10,
      paint: {
        'circle-radius': 7,
        'circle-color': ['case', ['get', 'seen'], amber, surface],
        'circle-stroke-color': amber,
        'circle-stroke-width': 2,
      },
    });

    set(
      'paintings',
      fc(
        bundle!.painters.map((m2) =>
          pt(m2.coords[0], m2.coords[1], {
            id: m2.id,
            name: `${m2.painter}: ${m2.title}`,
            place: m2.place_id ?? '',
          }),
        ),
      ),
    );
    layer({
      id: 'paintings',
      type: 'circle',
      source: 'paintings',
      paint: {
        'circle-radius': 10,
        'circle-color': 'transparent',
        'circle-stroke-color': rust,
        'circle-stroke-width': 3,
      },
    });

    // squares where things that can be picked now were recorded on iNaturalist.
    const today = todayISO();
    set(
      'forage',
      fc(
        bundle!.foraging
          .filter((f) => f.taxon_id && f.in_digest && windowContains(f.window, today))
          .flatMap((f) =>
            (spotData?.taxa[f.taxon_id!]?.spots ?? []).map((sp) =>
              pt(sp.lat, sp.lon, {
                name: pick(f.name, lang),
                info: t(lang, 'spots.count', { n: sp.n, date: sp.last }),
                spot: `@${sp.lat}_${sp.lon}`,
                event: bundle!.events.find((e) => e.foraging_id === f.id)?.id ?? `pick-${f.id}`,
              }),
            ),
          ),
      ),
    );
    layer({
      id: 'forage',
      type: 'circle',
      source: 'forage',
      paint: {
        'circle-radius': 5,
        'circle-color': berry,
        'circle-stroke-color': surface,
        'circle-stroke-width': 1.5,
      },
    });

    const been = visitedPlaces(bundle!);
    set(
      'places',
      fc(
        bundle!.places.map((p) =>
          pt(p.coords[0], p.coords[1], {
            id: p.id,
            name: pick(p.name, lang),
            picked: picked.includes(p.id),
            icon: pinId(pinKind(p), been.has(p.id), picked.includes(p.id)),
          }),
        ),
      ),
    );
    set(
      'spots',
      fc(
        picked
          .filter((id) => id.startsWith('@'))
          .map((id) => spotStop(id, bundle!, lang))
          .filter(Boolean)
          .map((st) => pt(st!.coords[0], st!.coords[1], { name: st!.name })),
      ),
    );
    layer({
      id: 'spots',
      type: 'circle',
      source: 'spots',
      paint: {
        'circle-radius': 7,
        'circle-color': accent,
        'circle-stroke-color': ink,
        'circle-stroke-width': 2,
      },
    });
    // places on top of everything else, as pins with the name below.
    layer({
      id: 'places',
      type: 'symbol',
      source: 'places',
      layout: {
        'icon-image': ['get', 'icon'],
        'icon-anchor': 'bottom',
        'icon-allow-overlap': true,
        'icon-ignore-placement': true,
        'symbol-sort-key': ['case', ['get', 'picked'], 1, 0],
      },
    });
    layer({
      id: 'places-label',
      type: 'symbol',
      source: 'places',
      minzoom: 9.5,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': 13,
        'text-offset': [0, 0.3],
        'text-anchor': 'top',
        'text-font': ['Noto Sans Bold'],
        'text-max-width': 9,
      },
      paint: { 'text-color': ink, 'text-halo-color': surface, 'text-halo-width': 2 },
    });
    layer({
      id: 'children-label',
      type: 'symbol',
      source: 'children',
      minzoom: 13,
      layout: {
        'text-field': ['get', 'name'],
        'text-size': 12,
        'text-offset': [0, 0.9],
        'text-anchor': 'top',
        'text-font': ['Noto Sans Regular'],
        'text-max-width': 9,
      },
      paint: { 'text-color': ink, 'text-halo-color': surface, 'text-halo-width': 1.5 },
    });

    const vis: Record<string, string[]> = {
      places: ['places', 'places-label'],
      children: ['children', 'children-label'],
      paintings: ['paintings'],
      forage: ['forage'],
      monuments: ['monuments'],
      cityTrees: ['trees'],
      fog: ['fog', 'region'],
      relief: ['hillshade', 'contour-lines', 'contour-labels', 'peaks'],
      trails: ['trails'],
    };
    for (const [k, ids] of Object.entries(vis))
      for (const id of ids) m.setLayoutProperty(id, 'visibility', layers[k] ? 'visible' : 'none');
  }, [
    loaded,
    region,
    seen,
    result,
    monuments,
    picked,
    layers,
    settings.fogOpacity,
    lang,
    records,
    spotData,
  ]);

  // city trees: load the tiles in view when zoomed in.
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded || !layers.cityTrees) return;
    const update = async () => {
      if (m.getZoom() < 15) return;
      const b = m.getBounds();
      const rows = await loadTiles([b.getWest(), b.getSouth(), b.getEast(), b.getNorth()]);
      const idx = await loadIndex();
      (m.getSource('trees') as GeoJSONSource | undefined)?.setData(
        fc(
          rows.map((r) =>
            pt(r[0], r[1], { name: `${idx.species[r[2]].de} (${idx.species[r[2]].latin})` }),
          ),
        ),
      );
    };
    void update();
    m.on('moveend', update);
    return () => void m.off('moveend', update);
  }, [loaded, layers.cityTrees]);

  // after adding a stop to a route that is already on the map, compute it again.
  const hasResult = useRef(false);
  hasResult.current = !!result;
  const recompute = useRef(false);
  const addStop = (id: string) => {
    if (hasResult.current) recompute.current = true;
    setPicked((cur) => (cur.includes(id) ? cur : [...cur, id]));
    // show where the new stop is (a route on the map is fitted again once it is computed).
    const s = stopFor(id);
    const m = map.current;
    if (s && m && !hasResult.current)
      m.easeTo({
        center: [s.coords[1], s.coords[0]],
        zoom: Math.max(m.getZoom(), 12),
        padding: routePadding(m.getContainer()),
      });
  };
  useEffect(() => {
    if (!recompute.current) return;
    recompute.current = false;
    void compute();
  }, [picked]);

  // taps: one popup for the top thing under the finger. several layers can share a point
  // (the gamrig and its painting), so the order decides which one wins.
  useEffect(() => {
    const m = map.current;
    if (!m || !loaded) return;
    const ids = ['places', 'children', 'forage', 'paintings', 'monuments', 'trees'];
    const onClick = (e: maplibregl.MapMouseEvent) => {
      const r = 6;
      const box: [maplibregl.PointLike, maplibregl.PointLike] = [
        [e.point.x - r, e.point.y - r],
        [e.point.x + r, e.point.y + r],
      ];
      const hits = m.queryRenderedFeatures(box, { layers: ids.filter((id) => m.getLayer(id)) });
      if (!hits.length) return;
      const f = hits.sort((a, b) => ids.indexOf(a.layer.id) - ids.indexOf(b.layer.id))[0];
      const p = f.properties as {
        id?: string;
        name: string;
        place?: string;
        info?: string;
        spot?: string;
        event?: string;
      };
      const div = document.createElement('div');
      const b = document.createElement('b');
      b.textContent = p.name;
      div.append(b);
      if (p.info) {
        const info = document.createElement('div');
        info.textContent = p.info;
        div.append(info);
      }
      if (p.spot) {
        const link = document.createElement('a');
        link.href = href('event', p.event!);
        link.textContent = t(lang, 'common.open');
        const add = document.createElement('button');
        add.className = 'btn small';
        add.style.marginTop = '8px';
        add.style.display = 'block';
        add.textContent = `${t(lang, 'route.add')}: ${t(lang, 'route.spot')}`;
        add.onclick = () => {
          addStop(p.spot!);
          setSheet('route');
          pop.remove();
        };
        div.append(link, add);
      }
      // a painting stands for the place it shows.
      const stop = stops.get(p.id ?? '') ?? (p.place ? stops.get(p.place) : undefined);
      if (stop) {
        const link = document.createElement('a');
        link.href = href('place', stop.parent?.id ?? stop.id);
        link.textContent = ` ${t(lang, 'common.open')}`;
        const add = document.createElement('button');
        add.className = 'btn small';
        add.style.marginTop = '8px';
        add.style.display = 'block';
        add.textContent = `${t(lang, 'route.add')}: ${stop.name}`;
        add.onclick = () => {
          addStop(stop.id);
          setSheet('route');
          pop.remove();
        };
        div.append(link, add);
      }
      const pop = new maplibregl.Popup({ closeButton: true })
        .setLngLat(e.lngLat)
        .setDOMContent(div)
        .addTo(m);
    };
    m.on('click', onClick);
    for (const id of ids) {
      m.on('mouseenter', id, () => (m.getCanvas().style.cursor = 'pointer'));
      m.on('mouseleave', id, () => (m.getCanvas().style.cursor = ''));
    }
    return () => void m.off('click', onClick);
  }, [loaded, stops, lang]);

  // candidate start/end stops: the public transport stops of the picked places.
  const pickedStops = picked.map(stopFor).filter(Boolean) as Stop[];
  const placesOfPicked = [
    ...new Set(pickedStops.map((s) => s.parent ?? bundle!.places.find((p) => p.id === s.id)!)),
  ];
  const transit = placesOfPicked.flatMap((p) =>
    p.start_stops.map((s, i) => ({ ...s, key: `${p.id}#${i}` })),
  );
  const first = pickedStops[0];
  const auto = first ? nearestStop(transit, first.coords[0], first.coords[1]) : undefined;
  const start = transit.find((s) => s.key === startId) ?? auto;
  const end = transit.find((s) => s.key === endId) ?? start;

  const compute = async (ids = picked) => {
    const sel = ids.map(stopFor).filter(Boolean) as Stop[];
    if (!sel.length) return;
    setBusy(true);
    setErr('');
    setVisited(0);
    try {
      const startC = start?.coords ?? sel[0].coords;
      const ordered = orderStops(startC, sel);
      const pts: LonLat[] = [
        ...(start ? [[start.coords[1], start.coords[0]] as LonLat] : []),
        ...ordered.map((s) => [s.coords[1], s.coords[0]] as LonLat),
        ...(end ? [[end.coords[1], end.coords[0]] as LonLat] : []),
      ];
      const r = await getRoute(pts, settings.orsKey || ORS_KEY);
      setResult(r);
      const m = map.current;
      if (m) {
        const lons = r.coords.map((c) => c[0]);
        const lats = r.coords.map((c) => c[1]);
        m.fitBounds(
          [
            [Math.min(...lons), Math.min(...lats)],
            [Math.max(...lons), Math.max(...lats)],
          ],
          { padding: routePadding(m.getContainer()) },
        );
      }
    } catch (e) {
      setErr(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  const nearby = result
    ? [...stops.values()].filter(
        (s) =>
          s.parent &&
          !picked.includes(s.id) &&
          distanceToLine([s.coords[1], s.coords[0]], result.coords) <= settings.nearbyMeters,
      )
    : [];

  const routeName = pickedStops.map((s) => s.name).join(' + ');

  // everything that can be added, nearest to the first pick first.
  const addable = useMemo(() => {
    const from = pickedStops[0]?.coords;
    const km = (s: Stop) =>
      from
        ? Math.hypot(
            (s.coords[0] - from[0]) * 111.32,
            (s.coords[1] - from[1]) * 111.32 * Math.cos((from[0] * Math.PI) / 180),
          )
        : 0;
    return [...stops.values()]
      .filter((s) => !picked.includes(s.id))
      .map((s) => ({ s, km: km(s) }))
      .sort((a, b) => a.km - b.km || a.s.name.localeCompare(b.s.name, lang))
      .slice(0, from ? 30 : undefined);
  }, [stops, picked, lang]);

  const downloadGPX = () => {
    if (!result) return;
    const gpx = toGPX(
      routeName,
      result.coords,
      pickedStops.map((s) => ({ name: s.name, lat: s.coords[0], lon: s.coords[1] })),
    );
    const a = document.createElement('a');
    a.href = URL.createObjectURL(new Blob([gpx], { type: 'application/gpx+xml' }));
    a.download = `${routeName.replace(/[^\p{L}\p{N}]+/gu, '-').toLowerCase()}.gpx`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  };

  // "i was there": checks every picked place and small thing for today, once.
  const markVisited = async () => {
    const today = todayISO();
    let n = 0;
    for (const st of pickedStops) {
      if (st.id.startsWith('@')) continue;
      const target = st.parent ? `child:${st.id}` : `place:${st.id}`;
      if (checksFor(target).some((c) => c.data.date === today)) continue;
      await saveRecord<CheckData>('checkin', { target, date: today, note: '' });
      n++;
    }
    setVisited(Math.max(n, 1));
  };

  const treesNear = () => {
    setSheet('trees');
    setNear({ state: 'locating' });
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude: lat, longitude: lon } = pos.coords;
        const R = 200;
        const dLat = R / 111_320;
        const dLon = R / (111_320 * Math.cos((lat * Math.PI) / 180));
        const rows = await loadTiles([lon - dLon, lat - dLat, lon + dLon, lat + dLat]);
        const idx = await loadIndex();
        const counts = new Map<string, number>();
        let n = 0;
        for (const r of rows) {
          const d = Math.hypot(
            (r[0] - lat) * 111_320,
            (r[1] - lon) * 111_320 * Math.cos((lat * Math.PI) / 180),
          );
          if (d > R) continue;
          n++;
          const sp = idx.species[r[2]];
          const key = `${sp.de.split(',')[0] || speciesKey(sp.latin)} (${speciesKey(sp.latin)})`;
          counts.set(key, (counts.get(key) ?? 0) + 1);
        }
        setNear({ state: 'ok', n, list: [...counts].sort((a, b) => b[1] - a[1]) });
        map.current?.flyTo({ center: [lon, lat], zoom: 16 });
        if (!layers.cityTrees) void updateSettings({ layers: { ...layers, cityTrees: true } });
      },
      () => setNear({ state: 'denied' }),
      { enableHighAccuracy: true, timeout: 15000 },
    );
  };

  const toggle = (k: string) => void updateSettings({ layers: { ...layers, [k]: !layers[k] } });

  return (
    <div class="map-wrap">
      <div ref={el} class="map" />
      <div class="map-tools">
        <button class="pill" aria-pressed={layers.fog} onClick={() => toggle('fog')}>
          {t(lang, layers.fog ? 'map.fogOn' : 'map.fogOff')}
        </button>
        <button
          class="pill"
          aria-pressed={sheet === 'route'}
          onClick={() => setSheet(sheet === 'route' ? null : 'route')}
        >
          {t(lang, 'route.title')}
        </button>
        <button
          class="pill"
          aria-pressed={sheet === 'layers'}
          onClick={() => setSheet(sheet === 'layers' ? null : 'layers')}
        >
          {t(lang, 'map.layers')}
        </button>
        <button class="pill" aria-pressed={sheet === 'trees'} onClick={treesNear}>
          {t(lang, 'map.treesNear')}
        </button>
        <span class="pill" role="status">
          {t(lang, 'map.seen', { pct: pct.toLocaleString(lang) })}
        </span>
      </div>

      {sheet === 'layers' && (
        <div class="sheet layer-list">
          <h3>{t(lang, 'map.layers')}</h3>
          {(
            [
              'places',
              'children',
              'forage',
              'paintings',
              'trails',
              'relief',
              'monuments',
              'cityTrees',
              'fog',
            ] as const
          ).map((k) => (
            <label>
              <input type="checkbox" checked={layers[k]} onChange={() => toggle(k)} />
              <span class={`swatch ${k}`} aria-hidden="true" />
              {t(lang, `layer.${k}`)}
            </label>
          ))}
          {layers.cityTrees && <small class="muted">{t(lang, 'map.zoomForTrees')}</small>}
        </div>
      )}

      {sheet === 'trees' && (
        <div class="sheet">
          {near.state === 'locating' && <p>{t(lang, 'map.locating')}</p>}
          {near.state === 'denied' && <p>{t(lang, 'map.locationDenied')}</p>}
          {near.state === 'ok' && (
            <>
              <h3>
                {near.n
                  ? t(lang, 'map.treesNearTitle', { n: near.n, m: 200 })
                  : t(lang, 'map.treesNearNone', { m: 200 })}
              </h3>
              <ul class="checks">
                {near.list!.map(([name, n]) => (
                  <li>
                    <span>{name}</span>
                    <b>{n}</b>
                  </li>
                ))}
              </ul>
            </>
          )}
          <button class="btn ghost small" onClick={() => setSheet(null)}>
            {t(lang, 'common.close')}
          </button>
        </div>
      )}

      {sheet === 'route' && (
        <div class="sheet">
          <h3>{t(lang, 'route.title')}</h3>
          {picked.length === 0 && <p class="muted">{t(lang, 'route.pick')}</p>}
          {picked.length > 0 && (
            <ul class="checks">
              {pickedStops.map((s) => (
                <li>
                  <span>
                    {s.name}
                    {s.parent && <small class="muted">, {pick(s.parent.name, lang)}</small>}
                  </span>
                  <button
                    class="btn ghost small"
                    onClick={() => {
                      setPicked(picked.filter((x) => x !== s.id));
                      setResult(null);
                    }}
                  >
                    {t(lang, 'route.remove')}
                  </button>
                </li>
              ))}
            </ul>
          )}
          {pickedStops.some((st) => !st.id.startsWith('@')) &&
            (visited ? (
              <p class="done-mark">✓ {t(lang, 'route.visitedDone')}</p>
            ) : (
              <button class="btn ghost small" onClick={() => void markVisited()}>
                {t(lang, 'route.visited')}
              </button>
            ))}
          {placesOfPicked.length > 2 && <p class="muted">{t(lang, 'route.max')}</p>}
          <label class="field">
            {t(lang, 'route.addStop')}
            <select
              value=""
              onChange={(e) => {
                const id = e.currentTarget.value;
                e.currentTarget.value = '';
                if (id) addStop(id);
              }}
            >
              <option value="">{t(lang, 'route.addStopHint')}</option>
              {addable.map(({ s, km }) => (
                <option value={s.id}>
                  {s.name}
                  {s.parent ? ` (${pick(s.parent.name, lang)})` : ''}
                  {pickedStops.length
                    ? `, ${km.toLocaleString(lang, { maximumFractionDigits: 1 })} km`
                    : ''}
                </option>
              ))}
            </select>
          </label>
          {transit.length > 0 && (
            <>
              <label class="field">
                {t(lang, 'route.start')}
                <select value={start?.key} onChange={(e) => setStartId(e.currentTarget.value)}>
                  {transit.map((s) => (
                    <option value={s.key}>{s.name}</option>
                  ))}
                </select>
              </label>
              <label class="field">
                {t(lang, 'route.end')}
                <select value={end?.key} onChange={(e) => setEndId(e.currentTarget.value)}>
                  {transit.map((s) => (
                    <option value={s.key}>{s.name}</option>
                  ))}
                </select>
              </label>
            </>
          )}
          <div class="btn-row">
            <button
              class="btn"
              disabled={!picked.length || busy || placesOfPicked.length > 2}
              onClick={() => void compute()}
            >
              {busy ? t(lang, 'route.computing') : t(lang, 'route.compute')}
            </button>
            {picked.length > 0 && (
              <button
                class="btn ghost"
                onClick={() => {
                  setPicked([]);
                  setResult(null);
                  setStartId('');
                  setEndId('');
                }}
              >
                {t(lang, 'route.clear')}
              </button>
            )}
          </div>
          {err && <p class="danger">{t(lang, 'route.error', { msg: err })}</p>}
          {result && (
            <>
              <div class="stats">
                <div>
                  {t(lang, 'route.distance')}
                  <b>{(result.distance / 1000).toFixed(1)} km</b>
                </div>
                <div>
                  {t(lang, 'route.ascent')}
                  <b>{result.ascent} m</b>
                </div>
                <div>
                  {t(lang, 'route.descent')}
                  <b>{result.descent} m</b>
                </div>
                <div>
                  {t(lang, 'route.duration')}
                  <b>{formatDuration(result.duration, lang)}</b>
                </div>
              </div>
              <small class="muted">
                {t(lang, 'route.timeNote', { din: formatDuration(result.din, lang) })}.{' '}
                {t(lang, 'route.by', { provider: result.provider })}
              </small>
              <div class="btn-row">
                <button class="btn" onClick={downloadGPX}>
                  {t(lang, 'route.gpx')}
                </button>
              </div>
              {nearby.length > 0 && (
                <>
                  <h3 style={{ marginTop: '16px' }}>{t(lang, 'route.nearby')}</h3>
                  <ul class="checks">
                    {nearby.map((s) => (
                      <li>
                        <span>{s.name}</span>
                        <button class="btn small" onClick={() => addStop(s.id)}>
                          {t(lang, 'route.add')}
                        </button>
                      </li>
                    ))}
                  </ul>
                </>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
