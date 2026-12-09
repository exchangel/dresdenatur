// Suggestions for a Sunday hike: every place, ranked by what is on there that day, how popular it
// is and the weather. A place with a season (snowflake meadows, boat trips) that is not in season
// drops down; when nothing is in season anywhere, popularity and weather decide.
import type { AlertType, Bundle, Event, Place } from './schema';
import { activeRange, addDays, isAllYear, placeOpenOn, weekday, type OpenState } from './season';
import { weatherScore, type DayWeather, type Factor } from './score';
import { SUNDAY } from './config';
import type { OfficialAlert } from './weather';

export interface PlacePick {
  place: Place;
  score: number;
  factors: Factor[];
  open: OpenState;
  active: Event[]; // seasonal things on there that day
  waiting: Event[]; // seasonal things there that are not on now
  visited: boolean;
  warning: Severity | null;
}

export type Severity = 'minor' | 'moderate' | 'severe' | 'extreme';

export interface SundayInput {
  bundle: Bundle;
  date: string;
  popularity: Record<string, number>; // 0..1
  weather: Record<string, DayWeather | undefined>;
  visited: Set<string>;
  // Weather-made events (sea of fog, icicles) only count when their model says yes that day.
  alerts?: AlertType[];
  // Strongest official warning near each place for that day.
  warnings?: Record<string, Severity | undefined>;
}

const RANK: Severity[] = ['minor', 'moderate', 'severe', 'extreme'];

// The strongest DWD warning that overlaps the hiking hours of that day (07–17 UTC).
export function warningOn(list: OfficialAlert[], date: string): OfficialAlert | null {
  const from = Date.parse(`${date}T07:00:00Z`) / 1000;
  const to = Date.parse(`${date}T17:00:00Z`) / 1000;
  const hits = list.filter((a) => a.onset <= to && (a.expires === null || a.expires >= from));
  return hits.sort((a, b) => RANK.indexOf(b.severity) - RANK.indexOf(a.severity))[0] ?? null;
}

// DWD warnings are fetched for two points: the Elbe at Bad Schandau and Dresden.
export const areaOf = (p: Place): 'ss' | 'dresden' =>
  p.region === 'near_dresden' ? 'dresden' : 'ss';

// The coming Sunday (today if it is Sunday).
export function nextSunday(today: string): string {
  return addDays(today, (7 - weekday(today)) % 7);
}

const seasonal = (e: Event) => !isAllYear(e.window) || e.fixed_dates.length > 0;

const doy = (mmdd: string) => {
  const [m, d] = mmdd.split('-').map(Number);
  return Math.round((Date.UTC(2027, m - 1, d) - Date.UTC(2027, 0, 1)) / 86_400_000);
};
const windowDays = (e: Event) => ((doy(e.window.end) - doy(e.window.start) + 365) % 365) + 1;

// How much an event that is on makes the place worth going to: a dated or sourced thing, or a
// short season, counts fully; a vague season of several months (winter tree ID) counts less.
function weight(e: Event): number {
  if (e.fixed_dates.length || e.confidence === 'sourced' || windowDays(e) <= SUNDAY.shortSeasonDays)
    return 1;
  return SUNDAY.longSeason;
}

export function rankPlaces(input: SundayInput): PlacePick[] {
  const { bundle, date } = input;
  const alerts = new Set(input.alerts ?? []);
  const picks = bundle.places.map((place): PlacePick => {
    const here = bundle.events.filter((e) => e.place_ids.includes(place.id) && seasonal(e));
    const on = (e: Event) =>
      activeRange(e, date) !== null && (e.alert === null || alerts.has(e.alert));
    const active = here.filter(on);
    // Weather-made events are not a season the place waits for, so they never pull it down.
    const waiting = here.filter((e) => !on(e) && e.alert === null);
    const open = placeOpenOn(place, date);
    const wx = input.weather[place.id];
    const season = active.length ? Math.max(...active.map(weight)) : 0.5;
    const factors: Factor[] = [
      { key: 'season', value: here.length ? (active.length ? season : 0) : null },
      { key: 'popularity', value: input.popularity[place.id] ?? null },
      { key: 'weather', value: wx ? weatherScore(wx) : null },
    ];
    let score =
      SUNDAY.season * season +
      SUNDAY.popularity * (factors[1].value ?? 0.5) +
      SUNDAY.weather * (factors[2].value ?? 0.5);
    if (!active.length && waiting.length) score *= SUNDAY.outOfSeason;
    const warning = input.warnings?.[place.id] ?? null;
    if (warning === 'severe' || warning === 'extreme') score *= SUNDAY.severeWarning;
    if (!open.open) score = 0;
    return {
      place,
      score: Math.round(score * 100) / 100,
      factors,
      open,
      active,
      waiting,
      visited: input.visited.has(place.id),
      warning,
    };
  });
  return picks.sort(
    (a, b) =>
      Number(!a.open.open) - Number(!b.open.open) ||
      b.score - a.score ||
      a.place.id.localeCompare(b.place.id),
  );
}
