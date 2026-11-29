import type { DayWeather } from './score';

const BASE = 'https://api.open-meteo.com/v1/forecast';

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
] as const;

export interface Point {
  lat: number;
  lon: number;
}

function coordParams(points: Point[]): string {
  return (
    `latitude=${points.map((p) => p.lat.toFixed(4)).join(',')}` +
    `&longitude=${points.map((p) => p.lon.toFixed(4)).join(',')}`
  );
}

// Open-Meteo returns an object for one point and an array for several.
function asArray<T>(json: T | T[]): T[] {
  return Array.isArray(json) ? json : [json];
}

export async function fetchHourly(points: Point[], days = 3): Promise<Hourly[]> {
  const url =
    `${BASE}?${coordParams(points)}&hourly=${HOURLY_VARS.join(',')}` +
    `&wind_speed_unit=ms&timezone=Europe%2FBerlin&forecast_days=${days}`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return asArray(await res.json()).map((j: { hourly: Hourly }) => j.hourly);
}

interface DailyJson {
  daily: {
    time: string[];
    precipitation_sum: number[];
    precipitation_probability_max: number[];
    temperature_2m_max: number[];
    wind_speed_10m_max: number[];
  };
}

export async function fetchDaily(points: Point[]): Promise<Record<string, DayWeather>[]> {
  if (points.length === 0) return [];
  const url =
    `${BASE}?${coordParams(points)}` +
    `&daily=precipitation_sum,precipitation_probability_max,temperature_2m_max,wind_speed_10m_max` +
    `&wind_speed_unit=ms&timezone=Europe%2FBerlin&forecast_days=16`;
  const res = await fetch(url);
  if (!res.ok) throw new Error(`Open-Meteo ${res.status}`);
  return asArray<DailyJson>(await res.json()).map(({ daily: d }) => {
    const out: Record<string, DayWeather> = {};
    d.time.forEach((t, i) => {
      out[t] = {
        precipSum: d.precipitation_sum[i] ?? 0,
        precipProb: d.precipitation_probability_max[i] ?? 0,
        tMax: d.temperature_2m_max[i] ?? 15,
        windMax: d.wind_speed_10m_max[i] ?? 0,
      };
    });
    return out;
  });
}

export function hoursOn(h: Hourly, date: string, hours: number[]): number[] {
  const out: number[] = [];
  h.time.forEach((t, i) => {
    if (t.startsWith(date) && hours.includes(Number(t.slice(11, 13)))) out.push(i);
  });
  return out;
}
