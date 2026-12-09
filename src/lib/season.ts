import type { Event, OpenPeriod, Place, Window } from './schema';

// Plain calendar days, no time zones: an ISO date maps to a day number since 1970-01-01 UTC.
export function dayNum(iso: string): number {
  const [y, m, d] = iso.split('-').map(Number);
  return Math.round(Date.UTC(y, m - 1, d) / 86400000);
}

export function isoFromDay(n: number): string {
  return new Date(n * 86400000).toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  return isoFromDay(dayNum(iso) + days);
}

export function weekday(iso: string): number {
  const w = new Date(dayNum(iso) * 86400000).getUTCDay();
  return w === 0 ? 7 : w;
}

export function mondayOf(iso: string): string {
  return addDays(iso, 1 - weekday(iso));
}

export interface Range {
  start: string;
  end: string;
}

// Feb 29 in a window falls back to Feb 28 in other years.
function mmddIn(year: number, mmdd: string): string {
  const [m, d] = mmdd.split('-').map(Number);
  const leap = (year % 4 === 0 && year % 100 !== 0) || year % 400 === 0;
  const day = m === 2 && d === 29 && !leap ? 28 : d;
  return `${year}-${String(m).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
}

function wraps(w: Window): boolean {
  return w.end < w.start;
}

// The occurrence of a yearly window that starts in the given year.
export function occurrenceStartingIn(w: Window, year: number): Range {
  return {
    start: mmddIn(year, w.start),
    end: mmddIn(wraps(w) ? year + 1 : year, w.end),
  };
}

// All occurrences of a window that touch [from, to].
export function occurrencesBetween(w: Window, from: string, to: string): Range[] {
  const y0 = Number(from.slice(0, 4)) - 1;
  const y1 = Number(to.slice(0, 4));
  const out: Range[] = [];
  for (let y = y0; y <= y1; y++) {
    const r = occurrenceStartingIn(w, y);
    if (r.end >= from && r.start <= to) out.push(r);
  }
  return out;
}

export function windowContains(w: Window, date: string): Range | null {
  return occurrencesBetween(w, date, date)[0] ?? null;
}

function fixedRange(e: Event, date: string): Range | null {
  if (e.fixed_dates.length === 0) return null;
  const sorted = [...e.fixed_dates].sort();
  const year = date.slice(0, 4);
  const sameYear = sorted.filter((d) => d.startsWith(year));
  if (sameYear.length === 0) return null;
  return { start: sameYear[0], end: sameYear[sameYear.length - 1] };
}

// Fixed dates win over the yearly window for the year they belong to.
export function eventRanges(e: Event, from: string, to: string): Range[] {
  const out: Range[] = [];
  const years: string[] = [];
  for (let y = Number(from.slice(0, 4)); y <= Number(to.slice(0, 4)); y++) years.push(String(y));
  const fixedYears = new Set(e.fixed_dates.map((d) => d.slice(0, 4)));
  for (const r of occurrencesBetween(e.window, from, to)) {
    if (!fixedYears.has(r.start.slice(0, 4)) && !fixedYears.has(r.end.slice(0, 4))) out.push(r);
  }
  for (const y of years) {
    const f = fixedRange(e, `${y}-01-01`);
    if (f && f.end >= from && f.start <= to) out.push(f);
  }
  return out.sort((a, b) => a.start.localeCompare(b.start));
}

export function activeRange(e: Event, date: string): Range | null {
  const r = eventRanges(e, date, date)[0] ?? null;
  if (!r) return null;
  if (e.recurrence && !e.recurrence.weekdays.includes(weekday(date))) return null;
  return r;
}

export function isAllYear(w: Window): boolean {
  const len =
    dayNum(occurrenceStartingIn(w, 2027).end) - dayNum(occurrenceStartingIn(w, 2027).start);
  return len >= 364;
}

export interface WindowScore {
  value: number;
  lastChance: boolean;
  daysLeft: number;
}

export interface WindowParams {
  edgeDays: number;
  edgeFloor: number;
  lastChanceDays: number;
  lastChanceBonus: number;
}

// Inside the window the factor is 1, sloping down to edgeFloor over the first and last edgeDays.
export function windowScore(r: Range | null, date: string, p: WindowParams): WindowScore {
  if (!r || date < r.start || date > r.end) return { value: 0, lastChance: false, daysLeft: -1 };
  const fromStart = dayNum(date) - dayNum(r.start);
  const daysLeft = dayNum(r.end) - dayNum(date);
  const edge = Math.min(fromStart, daysLeft);
  const span = dayNum(r.end) - dayNum(r.start);
  let value = 1;
  if (span > 2 * p.edgeDays && edge < p.edgeDays) {
    value = p.edgeFloor + (1 - p.edgeFloor) * (edge / p.edgeDays);
  }
  const lastChance = daysLeft < p.lastChanceDays && span >= p.lastChanceDays;
  return { value: value + (lastChance ? p.lastChanceBonus : 0), lastChance, daysLeft };
}

// Position of a date within the year as 0..1, for drawing the season strip.
export function yearFraction(iso: string): number {
  const y = Number(iso.slice(0, 4));
  return (dayNum(iso) - dayNum(`${y}-01-01`)) / (dayNum(`${y + 1}-01-01`) - dayNum(`${y}-01-01`));
}

export interface OpenState {
  open: boolean;
  // Why not, or the period that applies: shown as "Fri-Sun 10-16" or "closed until April".
  period: OpenPeriod | null;
  closedBy: string[]; // status notes that close it on this date (English text, for tests/logs)
}

// Whether a place can be visited on a date: inside one of its open periods (on an allowed
// weekday) and not shut by a current status note.
export function placeOpenOn(p: Pick<Place, 'open' | 'status'>, date: string): OpenState {
  const closedBy = (p.status?.notes ?? [])
    .filter((n) => n.closes && (!n.until || date <= n.until))
    .map((n) => n.text.en);
  let period: OpenPeriod | null = null;
  let inPeriod = p.open.length === 0;
  for (const o of p.open) {
    if (!windowContains(o.window, date)) continue;
    period = o;
    if (!o.weekdays || o.weekdays.includes(weekday(date))) {
      inPeriod = true;
      break;
    }
  }
  return { open: inPeriod && closedBy.length === 0, period, closedBy };
}

// The next date from `date` on (within a year) when the place is open, or null.
export function nextOpen(p: Pick<Place, 'open' | 'status'>, date: string): string | null {
  for (let i = 0; i < 370; i++) {
    const d = addDays(date, i);
    if (placeOpenOn(p, d).open) return d;
  }
  return null;
}
