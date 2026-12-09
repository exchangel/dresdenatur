import { useMemo, useState } from 'preact/hooks';
import { areaOf, nextSunday, rankPlaces, warningOn, type PlacePick } from '../lib/sunday';
import { addDays, dayNum } from '../lib/season';
import type { AlertType } from '../lib/schema';
import type { DayWeather } from '../lib/score';
import type { OfficialAlert } from '../lib/weather';
import { eventName, formatDate, pick, t } from '../i18n';
import { useAppState, visitedPlaces } from '../store/state';
import { FactorChips, OpenBadge, useLang } from '../ui/parts';
import { href, useRoute } from '../ui/router';
import { todayISO } from '../ui/time';
import { useWeather } from '../ui/useWeather';
import { useOfficialAlerts, useSky } from '../ui/useSky';
import { explainDay } from './Sky';

function weatherLine(w: DayWeather | undefined, lang: ReturnType<typeof useLang>) {
  if (!w) return undefined;
  const rain =
    w.precipSum < 0.2
      ? t(lang, 'factor.dry')
      : t(lang, 'factor.rain', { n: w.precipSum.toFixed(1) });
  return `${w.tMin !== undefined ? `${Math.round(w.tMin)}…` : ''}${Math.round(w.tMax)}°, ${rain}`;
}

function PickRow({
  p,
  date,
  weather,
  warning,
}: {
  p: PlacePick;
  date: string;
  weather?: DayWeather;
  warning: OfficialAlert | null;
}) {
  const lang = useLang();
  const pl = p.place;
  return (
    <li class={`row${p.open.open ? '' : ' closed'}`}>
      <a href={href('place', pl.id)}>
        <div class="row-title">
          <h3>
            {p.visited && <span class="done-mark">✓ </span>}
            {pick(pl.name, lang)}
          </h3>
          <span class="score">{p.score.toFixed(1)}</span>
        </div>
        <div class="where">
          {t(lang, `region.${pl.region}`)}
          {pl.start_stops[0] && ` · ${pl.start_stops[0].name}`}
        </div>
        <div class="chips">
          <OpenBadge place={pl} date={date} />
          {warning && (
            <span class="chip warn">{t(lang, 'sunday.warning', { event: warning.event })}</span>
          )}
          {p.visited && <span class="chip">{t(lang, 'sunday.visited')}</span>}
        </div>
        <FactorChips
          factors={p.factors}
          lastChance={false}
          detail={{ weather: weatherLine(weather, lang) }}
        />
        {p.active.length > 0 && (
          <p class="small">
            {t(lang, 'sunday.inSeason', {
              list: p.active.map((e) => eventName(e, lang)).join(', '),
            })}
          </p>
        )}
        {!p.active.length && p.waiting.length > 0 && (
          <p class="small muted">
            {t(lang, 'sunday.waiting', {
              list: p.waiting.map((e) => eventName(e, lang)).join(', '),
            })}
          </p>
        )}
      </a>
      {p.open.open && (
        <a class="btn ghost small" href={href('map', 'route', pl.id)}>
          {t(lang, 'place.planRoute')}
        </a>
      )}
    </li>
  );
}

export function Sunday() {
  const { bundle, records, popularity, alerts } = useAppState();
  const lang = useLang();
  const { query } = useRoute();
  const today = todayISO();
  const asked = query.get('date');
  const date = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : nextSunday(today);
  const [only, setOnly] = useState<'new' | 'all'>('new');
  const { data: weather } = useWeather(bundle!.places);
  const { sky } = useSky(bundle!);
  const areas = useOfficialAlerts(lang);

  const visited = useMemo(() => visitedPlaces(bundle!), [bundle, records]);
  const modelAlerts = useMemo<AlertType[]>(() => {
    if (!sky) return [];
    // Sea of fog and icicles for Sunday are evaluated on the Saturday evening before.
    const frostSent = alerts.some((a) => a.type === 'first_frost');
    return explainDay(sky, addDays(date, -1), frostSent)
      .filter((e) => e.result)
      .map((e) => e.type);
  }, [sky, date, alerts]);
  const warnings = useMemo(() => {
    const out: Record<string, OfficialAlert | null> = {};
    if (areas) for (const p of bundle!.places) out[p.id] = warningOn(areas[areaOf(p)], date);
    return out;
  }, [areas, date, bundle]);

  const picks = useMemo(() => {
    const wx: Record<string, DayWeather | undefined> = {};
    for (const p of bundle!.places) wx[p.id] = weather[p.id]?.[date];
    return rankPlaces({
      bundle: bundle!,
      date,
      popularity,
      weather: wx,
      visited,
      alerts: modelAlerts,
      warnings: Object.fromEntries(
        Object.entries(warnings).map(([k, v]) => [k, v?.severity ?? undefined]),
      ),
    });
  }, [bundle, date, popularity, weather, visited, modelAlerts, warnings]);

  const fresh = picks.filter((p) => !p.visited);
  const shown = only === 'new' ? fresh : picks;
  const farOut = dayNum(date) - dayNum(today) > 15 || !Object.keys(weather).length;

  return (
    <>
      <a class="back" href="#/week">
        ← {t(lang, 'common.back')}
      </a>
      <h1>
        {t(lang, 'sunday.title')}, {formatDate(date, lang)}
      </h1>
      <p class="muted">{t(lang, 'sunday.hint')}</p>
      {farOut && <p class="muted">{t(lang, 'sunday.noForecast')}</p>}
      <div class="seg filter" role="group">
        <button aria-pressed={only === 'new'} onClick={() => setOnly('new')}>
          {t(lang, 'sunday.notVisited', { n: fresh.length })}
        </button>
        <button aria-pressed={only === 'all'} onClick={() => setOnly('all')}>
          {t(lang, 'sunday.all', { n: picks.length })}
        </button>
      </div>
      {shown.length === 0 && <p class="muted">{t(lang, 'sunday.empty')}</p>}
      <ol class="list">
        {shown.map((p) => (
          <PickRow
            p={p}
            date={date}
            weather={weather[p.place.id]?.[date]}
            warning={warnings[p.place.id] ?? null}
            key={p.place.id}
          />
        ))}
      </ol>
    </>
  );
}
