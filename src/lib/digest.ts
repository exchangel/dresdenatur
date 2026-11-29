import { DateTime } from 'luxon';
import { BERLIN } from './config';
import type { Bundle, Event, Foraging, Lang } from './schema';
import {
  addDays,
  eventRanges,
  isAllYear,
  mondayOf,
  occurrencesBetween,
  type Range,
} from './season';
import type { AlertResult } from './alerts';

export interface DigestEventLine {
  event: Event;
  change: 'starts' | 'ends' | 'on';
  date: string;
}

export interface Digest {
  weekStart: string;
  weekEnd: string;
  events: DigestEventLine[];
  foraging: { item: Foraging; date: string }[];
  checkDate: Event[];
  weather: AlertResult[];
}

// The digest goes out on Friday and covers Monday to Sunday of the following week.
export function nextWeek(today: string): { start: string; end: string } {
  const start = addDays(mondayOf(today), 7);
  return { start, end: addDays(start, 6) };
}

function inWeek(d: string, from: string, to: string): boolean {
  return d >= from && d <= to;
}

export function buildDigest(bundle: Bundle, today: string, weather: AlertResult[] = []): Digest {
  const { start, end } = nextWeek(today);
  const lines: DigestEventLine[] = [];

  for (const e of bundle.events) {
    if (e.confidence === 'date_unknown') continue;
    if (isAllYear(e.window) && e.fixed_dates.length === 0) continue;
    const ranges: Range[] = eventRanges(e, addDays(start, -400), addDays(end, 400));
    for (const r of ranges) {
      const short = r.start === r.end || addDays(r.start, 3) >= r.end;
      if (short && (inWeek(r.start, start, end) || inWeek(r.end, start, end))) {
        lines.push({ event: e, change: 'on', date: r.start < start ? start : r.start });
        continue;
      }
      if (inWeek(r.start, start, end)) lines.push({ event: e, change: 'starts', date: r.start });
      if (inWeek(r.end, start, end)) lines.push({ event: e, change: 'ends', date: r.end });
    }
  }
  lines.sort((a, b) => a.date.localeCompare(b.date) || a.event.id.localeCompare(b.event.id));

  const foraging = bundle.foraging
    .filter((f) => f.in_digest)
    .flatMap((f) =>
      occurrencesBetween(f.window, start, end)
        .filter((r) => inWeek(r.start, start, end))
        .map((r) => ({ item: f, date: r.start })),
    )
    .sort((a, b) => a.date.localeCompare(b.date));

  // Items with google_from (unknown dates, or tickets not on sale yet) show up from that month
  // until their window has passed.
  const checkDate = bundle.events.filter((e) => {
    if (!e.google_from) return false;
    if (start.slice(0, 7) < e.google_from) return false;
    const fromYear = Number(e.google_from.slice(0, 4));
    const occ = occurrencesBetween(e.window, `${fromYear}-01-01`, `${fromYear + 1}-12-31`).find(
      (r) => r.end >= `${e.google_from}-01`,
    );
    return !occ || occ.end >= start;
  });

  // Sea-of-clouds alerts are dated the evening before, so Sunday evening belongs to Monday morning.
  // First frost only counts once.
  const weatherInWeek = weather
    .filter(
      (w) =>
        inWeek(w.date, start, end) || (w.type === 'sea_of_clouds' && w.date === addDays(start, -1)),
    )
    .filter(
      (w, i, all) =>
        w.type !== 'first_frost' || all.findIndex((x) => x.type === 'first_frost') === i,
    );

  return {
    weekStart: start,
    weekEnd: end,
    events: lines,
    foraging,
    checkDate,
    weather: weatherInWeek,
  };
}

export function isEmpty(d: Digest): boolean {
  return !d.events.length && !d.foraging.length && !d.checkDate.length && !d.weather.length;
}

// GitHub cron runs in UTC, so the job is scheduled for both 16:00 and 17:00 UTC and only the run
// that lands in the 18:00 Berlin hour sends.
export function isBerlinHour(now: Date, hour: number): boolean {
  return DateTime.fromJSDate(now).setZone(BERLIN).hour === hour;
}

// GitHub starts scheduled runs late, sometimes by more than an hour, so the jobs accept a
// window of hours instead of one exact hour and remember what they already sent.
export function inBerlinWindow(now: Date, from: number, to: number, weekday?: number): boolean {
  const d = DateTime.fromJSDate(now).setZone(BERLIN);
  return d.hour >= from && d.hour <= to && (weekday === undefined || d.weekday === weekday);
}

export function berlinToday(now: Date): string {
  return DateTime.fromJSDate(now).setZone(BERLIN).toISODate()!;
}

export function isoWeekKey(date: string): string {
  const d = DateTime.fromISO(date, { zone: BERLIN });
  return `${d.weekYear}-W${String(d.weekNumber).padStart(2, '0')}`;
}

export function formatDay(date: string, lang: Lang): string {
  const locale = lang === 'tr' ? 'tr-TR' : lang === 'de' ? 'de-DE' : 'en-GB';
  return DateTime.fromISO(date).setLocale(locale).toFormat('ccc d LLL');
}
