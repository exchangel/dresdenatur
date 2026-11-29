import { INAT } from './config';

// iNaturalist's week_of_year histogram: keys "1".."53" with observation counts.
export type WeekHistogram = Record<string, number>;

// Raw counts follow observer effort (weekends, holidays, the City Nature Challenge). Dividing by
// all observations in the same box and week removes most of that.
export function normalise(species: WeekHistogram, all: WeekHistogram): number[] {
  const out: number[] = [];
  for (let w = 1; w <= 53; w++) {
    const s = species[String(w)] ?? 0;
    const a = all[String(w)] ?? 0;
    out.push(a > 0 ? s / a : 0);
  }
  return out;
}

export function totalCount(h: WeekHistogram): number {
  return Object.values(h).reduce((a, b) => a + b, 0);
}

export interface WeekWindow {
  startWeek: number; // 1-based, inclusive
  endWeek: number;
}

// Shortest run of weeks (wrapping round the new year) that holds `share` of the normalised mass.
export function centralWindow(norm: number[], share = INAT.centralShare): WeekWindow | null {
  const n = norm.length;
  const sum = norm.reduce((a, b) => a + b, 0);
  if (sum <= 0) return null;
  const target = sum * share;
  let best: WeekWindow | null = null;
  let bestLen = Infinity;
  for (let s = 0; s < n; s++) {
    let acc = 0;
    for (let len = 1; len <= n; len++) {
      acc += norm[(s + len - 1) % n];
      if (acc >= target - 1e-12) {
        if (len < bestLen) {
          bestLen = len;
          best = { startWeek: s + 1, endWeek: ((s + len - 1) % n) + 1 };
        }
        break;
      }
    }
  }
  return best;
}

// ISO week to MM-DD using a fixed reference year so windows stay stable from year to year.
export function weekToMMDD(week: number, edge: 'start' | 'end', refYear = 2027): string {
  const jan4 = Date.UTC(refYear, 0, 4);
  const jan4Weekday = new Date(jan4).getUTCDay() || 7;
  const week1Monday = jan4 - (jan4Weekday - 1) * 86400000;
  const day = week1Monday + (week - 1) * 7 * 86400000 + (edge === 'end' ? 6 * 86400000 : 0);
  const d = new Date(Math.min(day, Date.UTC(refYear, 11, 31)));
  const clamped = d.getUTCFullYear() < refYear ? new Date(Date.UTC(refYear, 0, 1)) : d;
  return clamped.toISOString().slice(5, 10);
}

export interface Calibrated {
  taxon_id: number;
  observations: number;
  window: { start: string; end: string } | null;
  used: boolean; // false when there were too few observations to trust
  weekly: number[];
}

export function weekOf(mmdd: string, refYear = 2027): number {
  const [m, d] = mmdd.split('-').map(Number);
  const t = Date.UTC(refYear, m - 1, d);
  const day = new Date(t).getUTCDay() || 7;
  const thursday = t + (4 - day) * 86400000;
  const yearStart = Date.UTC(new Date(thursday).getUTCFullYear(), 0, 1);
  return Math.floor((thursday - yearStart) / 86400000 / 7) + 1;
}

// Weeks of a MM-DD window widened by `margin` weeks on each side (wrapping round the year).
export function weeksAround(w: { start: string; end: string }, margin: number): Set<number> {
  const a = weekOf(w.start);
  const b = weekOf(w.end);
  const len = ((b - a + 53) % 53) + 1 + 2 * margin;
  const out = new Set<number>();
  for (let i = 0; i < Math.min(len, 53); i++) out.add(((a - margin - 1 + i + 53 * 2) % 53) + 1);
  return out;
}

// The hand-written window says which season is meant (cranes pass twice a year, elder flowers
// and fruits); calibration only sharpens it within a few weeks either side.
export function calibrate(
  taxonId: number,
  species: WeekHistogram,
  all: WeekHistogram,
  around?: { start: string; end: string },
  minObs = INAT.minObservations,
): Calibrated {
  const keep = around ? weeksAround(around, INAT.marginWeeks) : null;
  const masked: WeekHistogram = {};
  for (const [k, v] of Object.entries(species)) if (!keep || keep.has(Number(k))) masked[k] = v;
  const observations = totalCount(masked);
  const weekly = normalise(masked, all);
  if (observations < minObs)
    return { taxon_id: taxonId, observations, window: null, used: false, weekly };
  const w = centralWindow(weekly);
  return {
    taxon_id: taxonId,
    observations,
    window: w
      ? { start: weekToMMDD(w.startWeek, 'start'), end: weekToMMDD(w.endWeek, 'end') }
      : null,
    used: !!w,
    weekly,
  };
}
