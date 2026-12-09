import type { Bundle, Event, Place } from './schema';
import {
  activeRange,
  isAllYear,
  placeOpenOn,
  windowScore,
  type OpenState,
  type WindowParams,
} from './season';
import { SCORE_DEFAULTS } from './config';

export interface Weights {
  window: number;
  nature: number;
  weather: number;
  popularity: number;
}

export interface DayWeather {
  precipSum: number; // mm
  precipProb: number; // %
  tMax: number; // °C
  tMin?: number; // °C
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

// Page views spread over several orders of magnitude, so the scale is logarithmic: the most
// viewed place gets 1, the least viewed 0. Places without numbers are left out (neutral).
export function popularityScores(views: Record<string, number>): Record<string, number> {
  const logs = Object.entries(views)
    .filter(([, v]) => v > 0)
    .map(([id, v]) => [id, Math.log10(v)] as const);
  if (logs.length === 0) return {};
  const lo = Math.min(...logs.map(([, l]) => l));
  const hi = Math.max(...logs.map(([, l]) => l));
  const out: Record<string, number> = {};
  for (const [id, l] of logs)
    out[id] = hi === lo ? 1 : Math.round(((l - lo) / (hi - lo)) * 1000) / 1000;
  return out;
}

export type FactorKey = keyof Weights | 'season';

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
  // Set when every place of the event is closed that day; such rows sort to the bottom.
  closed?: OpenState;
}

export interface ScoreInput {
  bundle: Bundle;
  date: string;
  weights: Weights;
  popularity: Record<string, number>; // 0..1 by place id, from popularityScores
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
  for (const f of factors) if (f.key !== 'season') s += w[f.key] * (f.value ?? 0.5);
  return Math.round(s * 100) / 100;
}

export function rank(input: ScoreInput): Row[] {
  const { bundle, date, weights } = input;
  const wp = input.windowParams ?? SCORE_DEFAULTS.window;
  const active = bundle.events.filter((e) => activeRange(e, date));
  const rows: Row[] = [];
  const placeById = new Map(bundle.places.map((p) => [p.id, p]));

  for (const e of active) {
    if (input.hidden?.has(e.id) || !e.in_week) continue;
    const ws = windowScore(activeRange(e, date), date, wp);
    if (isAllYear(e.window) && !e.fixed_dates.length) ws.value = SCORE_DEFAULTS.allYearWindow;
    // An event at several places is listed once, at the place that scores best. Places that are
    // closed that day do not count; if all are closed the event goes to the bottom, marked.
    const all = e.place_ids.map((id) => placeById.get(id)).filter(Boolean) as Place[];
    const open = all.filter((p) => placeOpenOn(p, date).open);
    let best: Row | null = null;
    for (const p of open.length ? open : all.length ? [all[0]] : [undefined]) {
      const nat = p ? natureAt(p.id, active) : { value: 0, events: [e] };
      const wx = p ? input.weather[p.id] : undefined;
      const factors: Factor[] = [
        { key: 'window', value: ws.value, detail: ws.lastChance ? 'last' : undefined },
        { key: 'nature', value: p ? nat.value : null },
        { key: 'weather', value: wx ? weatherScore(wx) : null },
        { key: 'popularity', value: p ? (input.popularity[p.id] ?? null) : null },
      ];
      const closed = p && !open.length ? placeOpenOn(p, date) : undefined;
      const row: Row = {
        kind: 'event',
        id: e.id,
        event: e,
        place: p,
        score: closed ? 0 : total(factors, weights),
        factors,
        lastChance: ws.lastChance,
        activeEvents: nat.events,
        closed,
      };
      if (!best || row.score > best.score) best = row;
    }
    if (best) rows.push(best);
  }

  // Places only come into the week through something seasonal happening there. A place with
  // nothing on only moves with the weather and its popularity; the Sunday list covers those.
  return rows.sort(
    (a, b) =>
      Number(!!a.closed) - Number(!!b.closed) || b.score - a.score || a.id.localeCompare(b.id),
  );
}
