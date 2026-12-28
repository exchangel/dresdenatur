import { useMemo, useState } from 'preact/hooks';
import { DateTime } from 'luxon';
import { MIST_APP } from '../lib/config';
import { buildDigest } from '../lib/digest';
import { activeRange, addDays, dayNum, mondayOf, weekday, type Range } from '../lib/season';
import { rank, type DayWeather, type Row } from '../lib/score';
import { nextSunday } from '../lib/sunday';
import { formatDay, locale, monthName, pick, t, type Key } from '../i18n';
import { liveRecords, saveRecord, useAppState, type AlertEntry } from '../store/state';
import { Icon, Logo } from '../ui/icons';
import { EventName, isChecked, lastDays, useLang, weatherText } from '../ui/parts';
import { href } from '../ui/router';
import { Scale } from '../ui/Scale';
import { todayISO } from '../ui/time';
import { useMedia } from '../ui/useMedia';
import { useSky } from '../ui/useSky';
import { useWeather } from '../ui/useWeather';
import { MapView } from './MapView';
import { explainDay, verdictOf } from './Sky';

// how many events are open before the rest folds away
const SHOWN = 5;

const isForaging = (r: Row) => !!r.event?.foraging_id || r.event?.category === 'foraging';

function DatePanel({
  date,
  ranges,
  onPick,
}: {
  date: string;
  ranges: Range[];
  onPick: (d: string) => void;
}) {
  const lang = useLang();
  const today = todayISO();
  const day = new Date(`${date}T12:00:00Z`);
  const long = (o: Intl.DateTimeFormatOptions) =>
    day.toLocaleDateString(locale(lang), { ...o, timeZone: 'UTC' });
  const monday = mondayOf(date);
  return (
    <section class="panel date-panel">
      <h1>{long({ day: 'numeric', month: 'long' })}</h1>
      <div class="week-nav">
        <span>
          {t(lang, 'week.number', {
            day: long({ weekday: 'long' }).toLocaleLowerCase(lang),
            n: DateTime.fromISO(date).weekNumber,
          })}
        </span>
        <button aria-label={t(lang, 'week.prev')} onClick={() => onPick(addDays(date, -7))}>
          <Icon name="left" />
        </button>
        <button aria-label={t(lang, 'week.next')} onClick={() => onPick(addDays(date, 7))}>
          <Icon name="right" />
        </button>
      </div>
      <Scale date={date} ranges={ranges} />
      <div class="days" role="group">
        {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => (
          <button
            aria-pressed={d === date}
            class={d === today ? 'today' : ''}
            onClick={() => onPick(d)}
          >
            {t(lang, `weekday.${weekday(d)}` as Key)}
            <br />
            {Number(d.slice(8))}
          </button>
        ))}
      </div>
    </section>
  );
}

function EventRow({
  row,
  date,
  weather,
  lead,
}: {
  row: Row;
  date: string;
  weather?: DayWeather;
  lead?: boolean;
}) {
  const lang = useLang();
  const e = row.event!;
  const range = activeRange(e, date);
  const left = range ? dayNum(range.end) - dayNum(date) : 0;
  const text = lead ? pick(e.look ?? e.where ?? e.notes, lang) : '';
  const facts = [
    row.place && pick(row.place.name, lang),
    row.closed && t(lang, 'week.closed'),
    row.lastChance ? lastDays(left, lang) : weatherText(weather, lang),
  ].filter(Boolean);
  return (
    <li class={`row${lead ? ' lead' : ''}${row.closed ? ' closed' : ''}`}>
      <a href={`${href('event', e.id)}?day=${date}`}>
        <div class="row-title">
          <h3>
            {isChecked(`event:${e.id}`) && <span aria-label="checked">✓ </span>}
            <EventName event={e} />
          </h3>
          <span class="score" aria-label={t(lang, 'week.score', { n: row.score.toFixed(1) })}>
            {row.score.toFixed(1)}
          </span>
        </div>
        {facts.length > 0 && <span class="where">{facts.join(', ')}</span>}
        {text && <p>{text}</p>}
      </a>
    </li>
  );
}

// the newest alert as a question, older ones folded
function Alerts({ alerts }: { alerts: AlertEntry[] }) {
  const lang = useLang();
  const answers = new Map(
    liveRecords<{ alert: string; seen: boolean }>('alert_answer').map((r) => [
      r.data.alert,
      r.data.seen,
    ]),
  );
  const open = alerts.slice(0, 6).filter((a) => !answers.has(a.id));
  if (!open.length) return null;
  const answer = (a: AlertEntry, seen: boolean) =>
    void saveRecord('alert_answer', { alert: a.id, seen }, `answer_${a.id}`);
  const question = (a: AlertEntry) => {
    // these two are sent the evening before
    const morning = a.type === 'sea_of_clouds' || a.type === 'ice_days';
    const date = formatDay(morning ? addDays(a.date, 1) : a.date, lang);
    return (
      <div class="ask">
        <h3>{t(lang, `ask.${a.type}` as Key, { date })}</h3>
        <div class="btn-row">
          <button class="btn ghost small" onClick={() => answer(a, true)}>
            {t(lang, 'alerts.yes')}
          </button>
          <button class="btn ghost small" onClick={() => answer(a, false)}>
            {t(lang, 'alerts.no')}
          </button>
        </div>
      </div>
    );
  };
  return (
    <section>
      {question(open[0])}
      {open.length > 1 && (
        <details>
          <summary>
            {t(lang, 'alerts.older')}
            <span class="score">{open.length - 1}</span>
          </summary>
          {open.slice(1).map(question)}
        </details>
      )}
    </section>
  );
}

export function Week() {
  const { bundle, settings, alerts, records, popularity } = useAppState();
  const lang = settings.lang;
  const today = todayISO();
  const [picked, setPicked] = useState<string | null>(null);
  const date = picked ?? today;
  const wide = useMedia('(min-width: 1240px)');
  const { data: weather, state } = useWeather(bundle!.places);

  const rows = useMemo(() => {
    const wx: Record<string, DayWeather | undefined> = {};
    for (const p of bundle!.places) wx[p.id] = weather[p.id]?.[date];
    return rank({ bundle: bundle!, date, weights: settings.weights, popularity, weather: wx });
  }, [bundle, date, settings.weights, weather, records, popularity]);
  const ranges = rows.map((r) => activeRange(r.event!, date)).filter((r): r is Range => !!r);

  const forage = rows.filter(isForaging);
  const others = rows.filter((r) => !isForaging(r));
  const shown = others.filter((r) => !r.closed).slice(0, SHOWN);
  const rest = others.filter((r) => !shown.includes(r));

  const { sky } = useSky(bundle!);
  const fog = useMemo(() => {
    if (!sky) return null;
    const e = explainDay(sky, date, false).find((x) => x.type === 'sea_of_clouds')!;
    return e.noData ? null : verdictOf(e);
  }, [sky, date]);

  // the same "check the date" rule as the friday digest, for the week shown
  const monday = mondayOf(date);
  const checkDate = useMemo(
    () => buildDigest(bundle!, addDays(monday, -3)).checkDate,
    [bundle, monday],
  );

  const row = (r: Row, lead = false) => (
    <EventRow
      row={r}
      date={date}
      weather={r.place && weather[r.place.id]?.[date]}
      lead={lead}
      key={r.id}
    />
  );
  const names = (list: Row[]) =>
    list
      .slice(0, 4)
      .map((r) => pick(r.event!.name, lang).toLocaleLowerCase(lang))
      .join(', ') + (list.length > 4 ? '…' : '');

  return (
    <div class="week">
      <div class="week-side">
        <DatePanel date={date} ranges={ranges} onPick={setPicked} />
        {date !== today && (
          <button class="btn ghost small" onClick={() => setPicked(null)}>
            {t(lang, 'week.today')}
          </button>
        )}
      </div>

      <div class="week-list">
        <ol class="list">{shown.map((r, i) => row(r, i === 0))}</ol>
        {rows.length === 0 && (
          <p>
            {t(lang, 'week.empty')} <a href={href('places')}>{t(lang, 'nav.places')}</a>.
          </p>
        )}
        {forage.length > 0 && (
          <details class="to-pick">
            <summary>
              <span>{t(lang, 'week.toPick', { list: names(forage) })}</span>
              <span class="score">{forage.length}</span>
            </summary>
            <ol class="list">{forage.map((r) => row(r))}</ol>
          </details>
        )}
        {rest.length > 0 && (
          <details>
            <summary>
              <span>{t(lang, 'week.rest')}</span>
              <span class="score">{rest.length}</span>
            </summary>
            <ol class="list">{rest.map((r) => row(r))}</ol>
          </details>
        )}
        {checkDate.length > 0 && (
          <details>
            <summary>
              <span>{t(lang, 'week.checkDateHint')}</span>
              <span class="score">{checkDate.length}</span>
            </summary>
            <ul class="list">
              {checkDate.map((e) => (
                <li class="row">
                  <a href={href('event', e.id)}>
                    <h3>
                      <EventName event={e} />
                    </h3>
                    {e.google_from && (
                      <span class="where">
                        {t(lang, 'event.searchFrom', { month: monthName(e.google_from, lang) })}
                      </span>
                    )}
                  </a>
                </li>
              ))}
            </ul>
          </details>
        )}
        {state === 'failed' && <p class="muted">{t(lang, 'week.weatherFailed')}</p>}
      </div>

      <div class="week-more">
        <a class="btn sunday" href={href('sunday')}>
          <span>{t(lang, 'sunday.button')}</span>
          <span>{formatDay(nextSunday(today), lang)}</span>
        </a>
        <div>
          <a class="mist" href={MIST_APP} target="_blank" rel="noopener">
            <span class="logo">
              <Logo name="mist" />
            </span>
            <Icon name="out" />
          </a>
          {fog && (
            <p class="fog">
              {t(lang, 'week.skyLine', { verdict: t(lang, `sky.${fog}`).toLocaleLowerCase(lang) })}{' '}
              <a href={`${href('sky')}?day=${date}`}>{t(lang, 'week.skyMore')}</a>
            </p>
          )}
        </div>
        <Alerts alerts={alerts} />
      </div>

      {wide && (
        <div class="week-map">
          <MapView />
        </div>
      )}
    </div>
  );
}
