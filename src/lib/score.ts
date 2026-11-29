import type { Bundle, Event, Place } from './schema';
import { activeRange, isAllYear, windowScore, type WindowParams } from './season';
import { SCORE_DEFAULTS } from './config';

export interface Weights {
  window: number;
  nature: number;
  weather: number;
  beauty: number;
}

export interface DayWeather {
  precipSum: number; // mm
  precipProb: number; // %
  tMax: number; // °C
  windMax: number; // m/s
}

// Starting guesses: dry, 12-24 °C and light wind count as a full score.
export function weatherScore(w: DayWeather): number {
  const rain = 1 - Math.min(1, w.precipSum / 6) * 0.7 - (w.precipProb / 100) * 0.3;
  let temp = 1;
  if (w.tMax < 12) temp = Math.max(0.3, 1 - (12 - w.tMax) * 0.05);
  if (w.tMax > 24) temp = Math.max(0.3, 1 - (w.tMax - 24) * 0.08);
  const wind = w.windMax <= 6 ? 1 : Math.max(0.4, 1 - (w.windMax - 6) * 0.08);
  return Math.round(Math.max(0, Math.min(1, rain * temp * wind)) * 1000) / 1000;
}

export type FactorKey = keyof Weights;

export interface Factor {
  key: FactorKey;
  value: number | null; // null: no data, counted as neutral
  detail?: string;
}

export interface Row {
  kind: 'event' | 'place';
  id: string;
  event?: Event;
  place?: Place;
  score: number;
  factors: Factor[];
  lastChance: boolean;
  activeEvents: Event[];
}

export interface ScoreInput {
  bundle: Bundle;
  date: string;
  weights: Weights;
  beauty: Record<string, number>; // owner's ratings override the data file
  weather: Record<string, DayWeather | undefined>; // by place id
  windowParams?: WindowParams;
  hidden?: Set<string>;
}

function natureAt(placeId: string, active: Event[]): { value: number; events: Event[] } {
  const here = active.filter((e) => e.place_ids.includes(placeId));
  const raw = here.reduce((s, e) => s + (SCORE_DEFAULTS.categoryWeight[e.category] ?? 0.5), 0);
  return { value: Math.min(1, raw / SCORE_DEFAULTS.natureCap), events: here };
}

function total(factors: Factor[], w: Weights): number {
  let s = 0;
  for (const f of factors) s += w[f.key] * (f.value ?? 0.5);
  return Math.round(s * 100) / 100;
}

export function rank(input: ScoreInput): Row[] {
  const { bundle, date, weights } = input;
  const wp = input.windowParams ?? SCORE_DEFAULTS.window;
  const active = bundle.events.filter((e) => activeRange(e, date));
  const rows: Row[] = [];
  const placeById = new Map(bundle.places.map((p) => [p.id, p]));
  const beautyOf = (p: Place) => input.beauty[p.id] ?? p.beauty;

  for (const e of active) {
    if (input.hidden?.has(e.id)) continue;
    const ws = windowScore(activeRange(e, date), date, wp);
    if (isAllYear(e.window) && !e.fixed_dates.length) ws.value = SCORE_DEFAULTS.allYearWindow;
    // An event at several places is listed once, at the place that scores best.
    const candidates = e.place_ids.map((id) => placeById.get(id)).filter(Boolean) as Place[];
    let best: Row | null = null;
    for (const p of candidates.length ? candidates : [undefined]) {
      const nat = p ? natureAt(p.id, active) : { value: 0, events: [e] };
      const wx = p ? input.weather[p.id] : undefined;
      const factors: Factor[] = [
        { key: 'window', value: ws.value, detail: ws.lastChance ? 'last' : undefined },
        { key: 'nature', value: p ? nat.value : null },
        { key: 'weather', value: wx ? weatherScore(wx) : null },
        { key: 'beauty', value: p ? (beautyOf(p) - 1) / 4 : null },
      ];
      const row: Row = {
        kind: 'event',
        id: e.id,
        event: e,
        place: p,
        score: total(factors, weights),
        factors,
        lastChance: ws.lastChance,
        activeEvents: nat.events,
      };
      if (!best || row.score > best.score) best = row;
    }
    if (best) rows.push(best);
  }

  const withEvent = new Set(active.flatMap((e) => e.place_ids));
  for (const p of bundle.places) {
    if (withEvent.has(p.id) || input.hidden?.has(p.id)) continue;
    const wx = input.weather[p.id];
    const factors: Factor[] = [
      { key: 'window', value: 0 },
      { key: 'nature', value: 0 },
      { key: 'weather', value: wx ? weatherScore(wx) : null },
      { key: 'beauty', value: (beautyOf(p) - 1) / 4 },
    ];
    rows.push({
      kind: 'place',
      id: p.id,
      place: p,
      score: total(factors, weights),
      factors,
      lastChance: false,
      activeEvents: [],
    });
  }

  return rows.sort((a, b) => b.score - a.score || a.id.localeCompare(b.id));
}
