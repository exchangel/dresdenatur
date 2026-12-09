import { useEffect, useState } from 'preact/hooks';
import type { Bundle, Lang } from '../lib/schema';
import type { SyncRecord } from '../lib/merge';
import { popularityScores, type Weights } from '../lib/score';
import { FOG, ROUTE, SCORE_DEFAULTS } from '../lib/config';
import { allRecords, getKV, newId, putRecords, setKV } from './db';

export interface Settings {
  lang: Lang;
  weights: Weights;
  fogOpacity: number;
  revealMeters: number;
  nearbyMeters: number;
  orsKey: string;
  layers: Record<string, boolean>;
}

export const DEFAULT_SETTINGS: Settings = {
  lang: 'en',
  weights: { ...SCORE_DEFAULTS.weights },
  fogOpacity: FOG.opacity,
  revealMeters: FOG.revealMeters,
  nearbyMeters: ROUTE.nearbyChildMeters,
  orsKey: '',
  layers: {
    places: true,
    children: true,
    paintings: true,
    forage: true,
    trails: true,
    relief: true,
    monuments: false,
    cityTrees: false,
    fog: true,
  },
};

export interface CheckData {
  target: string; // "event:toad-migration", "place:bastei", "child:schwedenloecher", "tree:..."
  date: string;
  note: string;
}

export interface RouteData {
  name: string;
  stops: string[]; // place and child ids
  coords: [number, number, number][]; // lon, lat, elevation
  distance: number; // m
  ascent: number;
  descent: number;
  duration: number; // minutes, provider
  din: number; // minutes, DIN 33466
  provider: string;
  doneOn: string | null;
}

export interface AlertEntry {
  id: string;
  type: string;
  date: string;
  level: string;
  sentAt: string;
}

interface State {
  ready: boolean;
  bundle: Bundle | null;
  settings: Settings;
  records: SyncRecord[];
  deviceId: string;
  alerts: AlertEntry[];
  calibrated: Set<string>;
  popularity: Record<string, number>; // 0..1 by place id
  online: boolean;
}

let state: State = {
  ready: false,
  bundle: null,
  settings: DEFAULT_SETTINGS,
  records: [],
  deviceId: '',
  alerts: [],
  calibrated: new Set(),
  popularity: {},
  online: typeof navigator === 'undefined' ? true : navigator.onLine,
};

const listeners = new Set<() => void>();
const changeHooks = new Set<() => void>();

export function getState(): State {
  return state;
}

function set(patch: Partial<State>) {
  state = { ...state, ...patch };
  listeners.forEach((l) => l());
}

export function useAppState(): State {
  const [, force] = useState(0);
  useEffect(() => {
    const l = () => force((n) => n + 1);
    listeners.add(l);
    return () => void listeners.delete(l);
  }, []);
  return state;
}

export function onRecordsChanged(fn: () => void) {
  changeHooks.add(fn);
}

const base = import.meta.env.BASE_URL;

export async function init(): Promise<void> {
  let deviceId = await getKV<string>('deviceId');
  if (!deviceId) {
    deviceId = newId('device');
    await setKV('deviceId', deviceId);
  }
  const saved = (await getKV<Partial<Settings>>('settings')) ?? {};
  // The 1-5 beauty rating is gone; its weight became the popularity weight.
  if (saved.weights && 'beauty' in saved.weights) {
    const { beauty, ...rest } = saved.weights as Weights & { beauty: number };
    saved.weights = { ...rest, popularity: beauty };
  }
  const browserLang = navigator.language.slice(0, 2);
  const settings: Settings = {
    ...DEFAULT_SETTINGS,
    lang: (['de', 'tr'].includes(browserLang) ? browserLang : 'en') as Lang,
    ...saved,
    weights: { ...DEFAULT_SETTINGS.weights, ...saved.weights },
    layers: { ...DEFAULT_SETTINGS.layers, ...saved.layers },
  };
  const [bundle, records, alerts, cal, views] = await Promise.all([
    fetch(`${base}build-data/data.json`).then((r) => r.json() as Promise<Bundle>),
    allRecords(),
    fetch(`${base}build-data/alerts-log.json`)
      .then((r) => (r.ok ? r.json() : []))
      .catch(() => []),
    fetch(`${base}build-data/inat-windows.json`)
      .then((r) => (r.ok ? r.json() : {}))
      .catch(() => ({})),
    fetch(`${base}build-data/popularity.json`)
      .then((r) => (r.ok ? r.json() : { views: {} }))
      .catch(() => ({ views: {} })),
  ]);
  const calibrated = new Set<string>(
    Object.entries(cal as Record<string, { used: boolean }>)
      .filter(([, c]) => c.used)
      .map(([id]) => id),
  );
  document.documentElement.lang = settings.lang;
  const popularity = popularityScores((views as { views: Record<string, number> }).views ?? {});
  set({ ready: true, bundle, records, deviceId, settings, alerts, calibrated, popularity });
  await migrateTargets();
  addEventListener('online', () => set({ online: true }));
  addEventListener('offline', () => set({ online: false }));
}

export async function updateSettings(patch: Partial<Settings>) {
  const settings = { ...state.settings, ...patch };
  if (patch.lang) document.documentElement.lang = patch.lang;
  set({ settings });
  await setKV('settings', settings);
}

export function liveRecords<T>(kind: SyncRecord['kind']): (SyncRecord<T> & { data: T })[] {
  return state.records.filter((r) => r.kind === kind && !r.deleted) as (SyncRecord<T> & {
    data: T;
  })[];
}

// Cards that were split or renamed. A check on the old card moves to the new one.
const RENAMED: Record<string, string> = { 'event:larch-sloes': 'event:sloes' };
async function migrateTargets() {
  const old = liveRecords<CheckData>('checkin').filter((r) => RENAMED[r.data.target]);
  if (!old.length) return;
  await write(
    old.map((r) => ({
      ...r,
      data: { ...r.data, target: RENAMED[r.data.target] },
      updatedAt: new Date().toISOString(),
      deviceId: state.deviceId,
    })),
  );
}

async function write(recs: SyncRecord[]) {
  await putRecords(recs);
  const byId = new Map(state.records.map((r) => [r.id, r]));
  for (const r of recs) byId.set(r.id, r);
  set({ records: [...byId.values()] });
  changeHooks.forEach((f) => f());
}

export async function saveRecord<T>(kind: SyncRecord['kind'], data: T, id = newId(kind)) {
  await write([{ id, kind, data, updatedAt: new Date().toISOString(), deviceId: state.deviceId }]);
  return id;
}

export async function deleteRecord(id: string) {
  const r = state.records.find((x) => x.id === id);
  if (!r) return;
  await write([
    { ...r, deleted: true, updatedAt: new Date().toISOString(), deviceId: state.deviceId },
  ]);
}

// Used by sync and backup import: records arrive already merged.
export async function replaceRecords(recs: SyncRecord[], notify = false) {
  await putRecords(recs);
  const byId = new Map(state.records.map((r) => [r.id, r]));
  for (const r of recs) byId.set(r.id, r);
  set({ records: [...byId.values()] });
  if (notify) changeHooks.forEach((f) => f());
}

export function checksFor(target: string) {
  return liveRecords<CheckData>('checkin')
    .filter((r) => r.data.target === target)
    .sort((a, b) => b.data.date.localeCompare(a.data.date));
}

// Places I have been to: checked in at the place or one of its small sights, or on a walked route
// that passed one of them.
export function visitedPlaces(bundle: Bundle): Set<string> {
  const owner = new Map<string, string>();
  for (const p of bundle.places) {
    owner.set(p.id, p.id);
    for (const c of p.children) owner.set(c.id, p.id);
  }
  const out = new Set<string>();
  for (const r of liveRecords<CheckData>('checkin')) {
    const [kind, id] = r.data.target.split(':');
    if ((kind === 'place' || kind === 'child') && owner.has(id)) out.add(owner.get(id)!);
  }
  for (const r of liveRecords<RouteData>('route'))
    if (r.data.doneOn) for (const s of r.data.stops) if (owner.has(s)) out.add(owner.get(s)!);
  return out;
}
