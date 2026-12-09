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

// One condition of a model with the value it saw, so the sky page can say why.
export interface Criterion {
  key: string;
  value: number;
  limit: number;
  op: '>=' | '<=' | '<';
  ok: boolean;
}

export interface Step {
  label: string; // "06:00" for an hour, a date for a day, or a span like "18-22"
  ok: boolean;
  criteria: Criterion[];
  info?: Record<string, number>; // shown but not judged (dew point spread, visibility)
}

export interface Explained {
  type: AlertType;
  date: string;
  inSeason: boolean;
  noData: boolean;
  steps: Step[];
  result: AlertResult | null;
}

function inSeason(date: string, s: { start: string; end: string }): boolean {
  const md = date.slice(5);
  return s.start <= s.end ? md >= s.start && md <= s.end : md >= s.start || md <= s.end;
}

const avg = (xs: number[]) => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length);
const round = (x: number) => Math.round(x * 10) / 10;

function crit(key: string, value: number, op: Criterion['op'], limit: number): Criterion {
  const v = round(value);
  const ok = op === '>=' ? value >= limit : op === '<=' ? value <= limit : value < limit;
  return { key, value: v, limit, op, ok };
}

const blank = (type: AlertType, date: string, season: boolean): Explained => ({
  type,
  date,
  inSeason: season,
  noData: false,
  steps: [],
  result: null,
});

// Evaluated for the morning after `date`; the alert goes out on the evening of `date`.
export function explainSeaOfClouds(valley: Hourly, summit: Hourly, date: string): Explained {
  const c = C.seaOfClouds;
  const morning = addDays(date, 1);
  const out = blank('sea_of_clouds', date, true);
  const idx = hoursOn(valley, morning, c.hours);
  if (idx.length === 0) return { ...out, noData: true };
  let bestInv = -99;
  for (const i of idx) {
    const tValley = valley.temperature_2m[i];
    const inversion = Math.max(
      (valley.temperature_925hPa[i] ?? -99) - tValley,
      (summit.temperature_2m[i] ?? -99) - tValley,
    );
    bestInv = Math.max(bestInv, inversion);
    const criteria = [
      crit('humidity', valley.relative_humidity_2m[i], '>=', c.minValleyHumidity),
      crit('lowCloud', valley.cloud_cover_low[i], '>=', c.minLowCloud),
      crit(
        'midHighCloud',
        valley.cloud_cover_mid[i] + valley.cloud_cover_high[i],
        '<=',
        c.maxMidHighCloud,
      ),
      crit('wind', summit.wind_speed_10m[i] ?? valley.wind_speed_10m[i], '<=', c.maxWind),
      crit('inversion', inversion, '>=', c.minInversion),
    ];
    const info: Record<string, number> = { valleyTemp: round(tValley) };
    const dew = valley.dew_point_2m?.[i];
    if (dew !== undefined && dew !== null) info.dewSpread = round(tValley - dew);
    const vis = valley.visibility?.[i];
    if (vis !== undefined && vis !== null) info.visibility = Math.round(vis);
    out.steps.push({
      label: valley.time[i].slice(11, 16),
      ok: criteria.every((x) => x.ok),
      criteria,
      info,
    });
  }
  const good = out.steps.filter((s) => s.ok).length;
  out.result =
    good === 0
      ? null
      : {
          type: 'sea_of_clouds',
          date,
          level: good >= c.likelyHours ? 'likely' : 'possible',
          values: { hours: good, inversion: round(bestInv) },
        };
  return out;
}

export function explainFrogNight(h: Hourly, date: string): Explained {
  const c = C.frogNight;
  const out = blank('frog_night', date, inSeason(date, c.season));
  const idx = hoursOn(h, date, c.eveningHours);
  if (idx.length === 0) return { ...out, noData: true };
  const temp = avg(idx.map((i) => h.temperature_2m[i]));
  const rain = idx.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0);
  const prob = Math.max(...idx.map((i) => h.precipitation_probability[i] ?? 0));
  const criteria = [
    crit('eveningTemp', temp, '>=', c.minEveningTemp),
    crit('rain', rain, '>=', c.minRain),
    crit('rainChance', prob, '>=', c.possibleRainProbability),
  ];
  const [warm, wet, chance] = criteria.map((x) => x.ok);
  out.steps.push({
    label: `${c.eveningHours[0]}-${c.eveningHours[c.eveningHours.length - 1]}`,
    ok: warm && (wet || chance),
    criteria,
  });
  const values = { temp: round(temp), rain: round(rain), probability: prob };
  if (out.inSeason && warm && wet)
    out.result = { type: 'frog_night', date, level: 'likely', values };
  else if (out.inSeason && warm && chance)
    out.result = { type: 'frog_night', date, level: 'possible', values };
  return out;
}

// Night of `date`: 18:00 that day to 09:00 the next morning.
function nightIdx(h: Hourly, date: string): number[] {
  return [
    ...hoursOn(h, date, [18, 19, 20, 21, 22, 23]),
    ...hoursOn(h, addDays(date, 1), [0, 1, 2, 3, 4, 5, 6, 7, 8, 9]),
  ];
}

export function explainFirstFrost(h: Hourly, date: string, alreadyThisSeason: boolean): Explained {
  // "In season" here means autumn before the first frost has been announced.
  const season = date.slice(5) >= C.firstFrost.after && !alreadyThisSeason;
  const out = blank('first_frost', date, season);
  const idx = nightIdx(h, date);
  if (idx.length === 0) return { ...out, noData: true };
  const min = Math.min(...idx.map((i) => h.temperature_2m[i]));
  const criteria = [crit('nightMin', min, '<', C.firstFrost.maxNightMin)];
  out.steps.push({ label: '18-09', ok: criteria[0].ok, criteria });
  if (season && criteria[0].ok)
    out.result = { type: 'first_frost', date, level: 'likely', values: { min: round(min) } };
  return out;
}

// Internal only: the app never shows the moon, it just keeps bright nights out of "likely".
export function moonIllumination(date: string, hour: number): number {
  const t = DateTime.fromISO(`${date}T${String(hour).padStart(2, '0')}:00`, { zone: BERLIN });
  return getMoonIllumination(t.toJSDate()).fraction;
}

export function explainFireflyNight(h: Hourly, date: string): Explained {
  const c = C.fireflyNight;
  const out = blank('firefly_night', date, inSeason(date, c.season));
  const idx = hoursOn(h, date, c.nightHours);
  if (idx.length === 0) return { ...out, noData: true };
  const minTemp = Math.min(...idx.map((i) => h.temperature_2m[i]));
  const maxWind = Math.max(...idx.map((i) => h.wind_speed_10m[i]));
  const rain = idx.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0);
  const moon = moonIllumination(date, 23);
  const criteria = [
    crit('nightTemp', minTemp, '>=', c.minNightTemp),
    crit('wind', maxWind, '<=', c.maxWind),
    crit('rain', rain, '<=', c.maxRain),
    crit('moon', moon * 100, '<=', c.maxMoonIllumination * 100),
  ];
  const needed = criteria.slice(0, 3).every((x) => x.ok);
  out.steps.push({ label: `${c.nightHours[0]}-${c.nightHours.at(-1)! + 1}`, ok: needed, criteria });
  if (out.inSeason && needed)
    out.result = {
      type: 'firefly_night',
      date,
      level: criteria[3].ok ? 'likely' : 'possible',
      values: { temp: round(minTemp), wind: round(maxWind) },
    };
  return out;
}

// Icicles and frozen waterfalls need several cold days in a row: days that stay below zero, or
// nights hard enough to freeze the seeping water again. Evaluated for the day after `date`.
export function explainIceDays(h: Hourly, date: string): Explained {
  const c = C.iceDays;
  const target = addDays(date, 1);
  const out = blank('ice_days', date, inSeason(target, c.season));
  const days: string[] = [];
  for (let d = addDays(target, 1 - c.maxRun); d <= target; d = addDays(d, 1)) days.push(d);
  let run = 0;
  let coldest = 99;
  for (const d of days) {
    const idx = hoursOn(
      h,
      d,
      Array.from({ length: 24 }, (_, i) => i),
    );
    if (idx.length < 20) {
      out.steps.push({ label: d, ok: false, criteria: [] });
      run = 0;
      continue;
    }
    const temps = idx.map((i) => h.temperature_2m[i]);
    const max = Math.max(...temps);
    const min = Math.min(...temps);
    const criteria = [
      crit('dayMax', max, '<=', c.maxDayMax),
      crit('dayMin', min, '<=', c.maxDayMin),
    ];
    // Either condition makes a freezing day.
    const ok = criteria[0].ok || criteria[1].ok;
    const info: Record<string, number> = {};
    const snow = h.snow_depth?.[idx[12]];
    if (snow !== undefined && snow !== null) info.snowCm = Math.round(snow * 100);
    out.steps.push({ label: d, ok, criteria, info });
    run = ok ? run + 1 : 0;
    if (ok) coldest = Math.min(coldest, min);
  }
  if (out.steps.every((s) => s.criteria.length === 0)) return { ...out, noData: true };
  if (out.inSeason && run >= c.minRun)
    out.result = {
      type: 'ice_days',
      date,
      level: run >= c.likelyRun ? 'likely' : 'possible',
      values: { days: run, min: round(coldest) },
    };
  return out;
}

export const seaOfClouds = (v: Hourly, s: Hourly, date: string) =>
  explainSeaOfClouds(v, s, date).result;
export const frogNight = (h: Hourly, date: string) => explainFrogNight(h, date).result;
export const firstFrost = (h: Hourly, date: string, already: boolean) =>
  explainFirstFrost(h, date, already).result;
export const fireflyNight = (h: Hourly, date: string) => explainFireflyNight(h, date).result;
export const iceDays = (h: Hourly, date: string) => explainIceDays(h, date).result;

export interface AlertInputs {
  valley: Hourly;
  summit: Hourly;
  dresden: Hourly;
  firstFrostSent: boolean;
}

export function explainAll(inp: AlertInputs, date: string): Explained[] {
  return [
    explainSeaOfClouds(inp.valley, inp.summit, date),
    explainFrogNight(inp.dresden, date),
    explainFirstFrost(inp.dresden, date, inp.firstFrostSent),
    explainFireflyNight(inp.dresden, date),
    explainIceDays(inp.valley, date),
  ];
}

export function runAlerts(inp: AlertInputs, date: string): AlertResult[] {
  return explainAll(inp, date)
    .map((e) => e.result)
    .filter((a): a is AlertResult => a !== null);
}
