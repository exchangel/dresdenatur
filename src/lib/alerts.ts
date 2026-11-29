import { getMoonIllumination } from 'suncalc';
import { DateTime } from 'luxon';
import { ALERT_CONFIG as C, BERLIN } from './config';
import type { AlertType } from './schema';
import { addDays } from './season';
import { hoursOn, type Hourly } from './weather';

export type Level = 'possible' | 'likely';

export interface AlertResult {
  type: AlertType;
  date: string; // the evening (or night) the alert is about
  level: Level;
  values: Record<string, number>;
}

function inSeason(date: string, s: { start: string; end: string }): boolean {
  const md = date.slice(5);
  return md >= s.start && md <= s.end;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const round = (x: number) => Math.round(x * 10) / 10;

// Evaluated for the morning after `date`; the alert goes out on the evening of `date`.
export function seaOfClouds(valley: Hourly, summit: Hourly, date: string): AlertResult | null {
  const c = C.seaOfClouds;
  const morning = addDays(date, 1);
  const idx = hoursOn(valley, morning, c.hours);
  let good = 0;
  let bestInv = -99;
  for (const i of idx) {
    const tValley = valley.temperature_2m[i];
    const inversion = Math.max(
      (valley.temperature_925hPa[i] ?? -99) - tValley,
      (summit.temperature_2m[i] ?? -99) - tValley,
    );
    bestInv = Math.max(bestInv, inversion);
    const ok =
      valley.relative_humidity_2m[i] >= c.minValleyHumidity &&
      valley.cloud_cover_low[i] >= c.minLowCloud &&
      valley.cloud_cover_mid[i] + valley.cloud_cover_high[i] <= c.maxMidHighCloud &&
      (summit.wind_speed_10m[i] ?? valley.wind_speed_10m[i]) <= c.maxWind &&
      inversion >= c.minInversion;
    if (ok) good++;
  }
  if (good === 0) return null;
  return {
    type: 'sea_of_clouds',
    date,
    level: good >= c.likelyHours ? 'likely' : 'possible',
    values: { hours: good, inversion: round(bestInv) },
  };
}

export function frogNight(h: Hourly, date: string): AlertResult | null {
  const c = C.frogNight;
  if (!inSeason(date, c.season)) return null;
  const idx = hoursOn(h, date, c.eveningHours);
  if (idx.length === 0) return null;
  const temp = avg(idx.map((i) => h.temperature_2m[i]));
  const rain = idx.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0);
  const prob = Math.max(...idx.map((i) => h.precipitation_probability[i] ?? 0));
  if (temp < c.minEveningTemp) return null;
  const values = { temp: round(temp), rain: round(rain), probability: prob };
  if (rain >= c.minRain) return { type: 'frog_night', date, level: 'likely', values };
  if (prob >= c.possibleRainProbability)
    return { type: 'frog_night', date, level: 'possible', values };
  return null;
}

// Night of `date`: 18:00 that day to 09:00 the next morning.
function nightIdx(h: Hourly, date: string): number[] {
  return [
    ...hoursOn(h, date, [18, 19, 20, 21, 22, 23]),
    ...hoursOn(h, addDays(date, 1), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
  ];
}

export function firstFrost(
  h: Hourly,
  date: string,
  alreadyThisSeason: boolean,
): AlertResult | null {
  if (alreadyThisSeason || date.slice(5) < C.firstFrost.after) return null;
  const idx = nightIdx(h, date);
  if (idx.length === 0) return null;
  const min = Math.min(...idx.map((i) => h.temperature_2m[i]));
  if (min >= C.firstFrost.maxNightMin) return null;
  return { type: 'first_frost', date, level: 'likely', values: { min: round(min) } };
}

// Internal only: the app never shows the moon, it just keeps bright nights out of "likely".
export function moonIllumination(date: string, hour: number): number {
  const t = DateTime.fromISO(`${date}T${String(hour).padStart(2, '0')}:00`, { zone: BERLIN });
  return getMoonIllumination(t.toJSDate()).fraction;
}

export function fireflyNight(h: Hourly, date: string): AlertResult | null {
  const c = C.fireflyNight;
  if (!inSeason(date, c.season)) return null;
  const idx = hoursOn(h, date, c.nightHours);
  if (idx.length === 0) return null;
  const minTemp = Math.min(...idx.map((i) => h.temperature_2m[i]));
  const maxWind = Math.max(...idx.map((i) => h.wind_speed_10m[i]));
  const rain = idx.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0);
  if (minTemp < c.minNightTemp || maxWind > c.maxWind || rain > c.maxRain) return null;
  const moon = moonIllumination(date, 23);
  return {
    type: 'firefly_night',
    date,
    level: moon <= c.maxMoonIllumination ? 'likely' : 'possible',
    values: { temp: round(minTemp), wind: round(maxWind) },
  };
}

export interface AlertInputs {
  valley: Hourly;
  summit: Hourly;
  dresden: Hourly;
  firstFrostSent: boolean;
}

export function runAlerts(inp: AlertInputs, date: string): AlertResult[] {
  return [
    seaOfClouds(inp.valley, inp.summit, date),
    frogNight(inp.dresden, date),
    firstFrost(inp.dresden, date, inp.firstFrostSent),
    fireflyNight(inp.dresden, date),
  ].filter((a): a is AlertResult => a !== null);
}
