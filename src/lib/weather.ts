import type { DayWeather } from './score';
import { MIST_API } from './config';

// Weather comes from my mist app's API (it forwards to Open-Meteo and DWD and caches the answers
// for all my apps). If mist does not answer quickly, the same request goes to Open-Meteo directly,
// so nothing here depends on mist being up.
const OPEN_METEO = 'https://api.open-meteo.com/v1/forecast';
const MIST_TIMEOUT_MS = 6000;

export interface Hourly {
  time: string[]; // local Berlin time, "YYYY-MM-DDTHH:MM"
  temperature_2m: number[];
  relative_humidity_2m: number[];
  cloud_cover_low: number[];
  cloud_cover_mid: number[];
  cloud_cover_high: number[];
  wind_speed_10m: number[];
  precipitation: number[];
  precipitation_probability: number[];
  temperature_925hPa: number[];
  // Only used to explain things on the sky page; older cached data may not have them.
  dew_point_2m?: number[];
  visibility?: number[];
  snow_depth?: number[];
  soil_temperature_0cm?: number[];
}

export const HOURLY_VARS = [
  'temperature_2m',
  'relative_humidity_2m',
  'cloud_cover_low',
  'cloud_cover_mid',
  'cloud_cover_high',
  'wind_speed_10m',
  'precipitation',
  'precipitation_probability',
  'temperature_925hPa',
  'dew_point_2m',
  'visibility',
  'snow_depth',
  'soil_temperature_0cm',
] as const;

const DAILY_VARS = [
  'precipitation_sum',
  'precipitation_probability_max',
  'temperature_2m_max',
  'temperature_2m_min',
  'wind_speed_10m_max',
] as const;

export interface Point {
  lat: number;
  lon: number;
}

export type Source = 'mist' | 'open-meteo';

interface PointJson {
  hourly?: Hourly | null;
  daily?: Record<string, (number | string | null)[]> | null;
}

// Open-Meteo returns an object for one point and an array for several.
function asArray<T>(json: T | T[]): T[] {
  return Array.isArray(json) ? json : [json];
}

async function getJson(url: string, timeoutMs?: number): Promise<unknown> {
  const res = await fetch(url, timeoutMs ? { signal: AbortSignal.timeout(timeoutMs) } : {});
  if (!res.ok) throw new Error(`${new URL(url).host} ${res.status}`);
  return res.json();
}

interface Ask {
  points: Point[];
  days: number;
  past?: number; // days before today, for things that depend on the last few days
  hourly?: readonly string[];
  daily?: readonly string[];
}

// The order of the query parameters is fixed so equal requests share mist's cache entry.
export function mistUrl(a: Ask, base = MIST_API): string {
  const q = [
    `pts=${a.points.map((p) => `${p.lat.toFixed(2)},${p.lon.toFixed(2)}`).join(';')}`,
    `days=${a.days}`,
    a.past ? `past=${a.past}` : '',
    a.hourly?.length ? `hourly=${a.hourly.join(',')}` : '',
    a.daily?.length ? `daily=${a.daily.join(',')}` : '',
    'timezone=Europe/Berlin',
    'wind=ms',
  ].filter(Boolean);
  return `${base.replace(/\/$/, '')}/api/v1/forecast?${q.join('&')}`;
}

export function openMeteoUrl(a: Ask): string {
  return (
    `${OPEN_METEO}?latitude=${a.points.map((p) => p.lat.toFixed(4)).join(',')}` +
    `&longitude=${a.points.map((p) => p.lon.toFixed(4)).join(',')}` +
    (a.hourly?.length ? `&hourly=${a.hourly.join(',')}` : '') +
    (a.daily?.length ? `&daily=${a.daily.join(',')}` : '') +
    `&wind_speed_unit=ms&timezone=Europe%2FBerlin&forecast_days=${a.days}&past_days=${a.past ?? 0}`
  );
}

export async function fetchPoints(a: Ask): Promise<{ points: PointJson[]; source: Source }> {
  if (MIST_API) {
    try {
      const j = (await getJson(mistUrl(a), MIST_TIMEOUT_MS)) as { points: PointJson[] };
      if (Array.isArray(j.points) && j.points.length === a.points.length)
        return { points: j.points, source: 'mist' };
    } catch {
      // Fall through to Open-Meteo.
    }
  }
  const j = (await getJson(openMeteoUrl(a))) as PointJson | PointJson[];
  return { points: asArray(j), source: 'open-meteo' };
}

export async function fetchHourly(points: Point[], days = 3, past = 0): Promise<Hourly[]> {
  return (await fetchHourlyFrom(points, days, past)).hourly;
}

export async function fetchHourlyFrom(
  points: Point[],
  days: number,
  past = 0,
): Promise<{ hourly: Hourly[]; source: Source }> {
  const { points: out, source } = await fetchPoints({ points, days, past, hourly: HOURLY_VARS });
  return { hourly: out.map((p) => p.hourly as Hourly), source };
}

export function toDays(d: Record<string, (number | string | null)[]>): Record<string, DayWeather> {
  const out: Record<string, DayWeather> = {};
  const num = (k: string, i: number, fallback: number) => {
    const v = d[k]?.[i];
    return typeof v === 'number' ? v : fallback;
  };
  (d.time as string[]).forEach((t, i) => {
    out[t] = {
      precipSum: num('precipitation_sum', i, 0),
      precipProb: num('precipitation_probability_max', i, 0),
      tMax: num('temperature_2m_max', i, 15),
      tMin: num('temperature_2m_min', i, 5),
      windMax: num('wind_speed_10m_max', i, 0),
    };
  });
  return out;
}

export async function fetchDaily(points: Point[]): Promise<Record<string, DayWeather>[]> {
  if (points.length === 0) return [];
  const { points: out } = await fetchPoints({ points, days: 16, daily: DAILY_VARS });
  return out.map((p) => toDays(p.daily ?? { time: [] }));
}

export interface OfficialAlert {
  id: string;
  severity: 'minor' | 'moderate' | 'severe' | 'extreme';
  event: string;
  headline: string;
  description: string;
  instruction?: string;
  onset: number; // unix seconds
  expires: number | null;
}

// DWD warnings (German or English only). Through mist when it answers, else Bright Sky directly.
export async function fetchOfficialAlerts(p: Point, lang: 'en' | 'de'): Promise<OfficialAlert[]> {
  const lat = p.lat.toFixed(2);
  const lon = p.lon.toFixed(2);
  if (MIST_API) {
    try {
      const j = (await getJson(
        `${MIST_API.replace(/\/$/, '')}/api/v1/alerts?lat=${lat}&lon=${lon}&lang=${lang}`,
        MIST_TIMEOUT_MS,
      )) as { alerts: OfficialAlert[] };
      if (Array.isArray(j.alerts)) return j.alerts;
    } catch {
      // Fall through to Bright Sky.
    }
  }
  const raw = (await getJson(`https://api.brightsky.dev/alerts?lat=${lat}&lon=${lon}`)) as {
    alerts: Record<string, string | null>[];
  };
  const de = lang === 'de';
  const sev = ['minor', 'moderate', 'severe', 'extreme'];
  return raw.alerts.map((a) => ({
    id: a.alert_id!,
    severity: (sev.includes(a.severity!) ? a.severity : 'minor') as OfficialAlert['severity'],
    event: (de ? a.event_de : a.event_en) ?? '',
    headline: (de ? a.headline_de : a.headline_en) ?? '',
    description: (de ? a.description_de : a.description_en) ?? '',
    instruction: (de ? a.instruction_de : a.instruction_en) ?? undefined,
    onset: Date.parse(a.onset!) / 1000,
    expires: a.expires ? Date.parse(a.expires) / 1000 : null,
  }));
}

export function hoursOn(h: Hourly, date: string, hours: number[]): number[] {
  const out: number[] = [];
  h.time.forEach((t, i) => {
    if (t.startsWith(date) && hours.includes(Number(t.slice(11, 13)))) out.push(i);
  });
  return out;
}
