import { useMemo, useState } from 'preact/hooks';
import { addDays, activeRange, mondayOf, weekday } from '../lib/season';
import { rank, type DayWeather, type Row } from '../lib/score';
import { buildDigest } from '../lib/digest';
import { eventName, formatDate, monthName, pick, t } from '../i18n';
import { useAppState, saveRecord, liveRecords, type AlertEntry } from '../store/state';
import { FactorChips, SeasonStrip, useLang, isChecked } from '../ui/parts';
import { nextSunday } from '../lib/sunday';
import { useSky } from '../ui/useSky';
import { explainDay, verdictOf } from './Sky';
import { href } from '../ui/router';
import { todayISO } from '../ui/time';
import { useWeather } from '../ui/useWeather';

function weatherDetail(
  w: DayWeather | undefined,
  lang: ReturnType<typeof useLang>,
): string | undefined {
  if (!w) return undefined;
  const rain =
    w.precipSum < 0.2
      ? t(lang, 'factor.dry')
      : t(lang, 'factor.rain', { n: w.precipSum.toFixed(1) });
  return `${Math.round(w.tMax)}°, ${rain}`;
}

function RowView({
  row,
  date,
  weather,
}: {
  row: Row;
  date: string;
  weather: Record<string, Record<string, DayWeather>>;
}) {
  const lang = useLang();
  const e = row.event;
  const p = row.place;
  const title = e ? eventName(e, lang) : pick(p!.name, lang);
  const link = e ? href('event', e.id) : href('place', p!.id);
  const range = e ? activeRange(e, date) : null;
  const daysLeft = range
    ? Math.round((Date.parse(range.end) - Date.parse(date)) / 86400000)
    : undefined;
  const others = row.activeEvents.filter((x) => x.id !== e?.id).length;
  const done = isChecked(e ? `event:${e.id}` : `place:${p!.id}`);
  return (
    <li class={`row${row.closed ? ' closed' : ''}`}>
      <a href={link}>
        <div class="row-title">
          <h3>
            {done && (
              <span class="done-mark" aria-label="checked">
                ✓{' '}
              </span>
            )}
            {title}
          </h3>
          <span class="score">{t(lang, 'week.score', { n: row.score.toFixed(1) })}</span>
        </div>
        {row.closed && <span class="chip warn">{t(lang, 'week.closed')}</span>}
        {(p || e?.where) && (
          <div class="where">
            {p ? pick(p.name, lang) : pick(e!.where, lang)}
            {p && `, ${t(lang, `region.${p.region}`)}`}
          </div>
        )}
        {e && (
          <SeasonStrip
            window={e.window}
            fixed={e.fixed_dates}
            unknown={e.confidence === 'date_unknown'}
          />
        )}
        <FactorChips
          factors={row.factors}
          lastChance={row.lastChance}
          daysLeft={daysLeft}
          anywhere={!p}
          detail={{
            weather: p ? weatherDetail(weather[p.id]?.[date], lang) : undefined,
            nature: others > 0 ? t(lang, 'factor.events', { n: others + (e ? 1 : 0) }) : undefined,
          }}
        />
      </a>
    </li>
  );
}

function Alerts({ alerts }: { alerts: AlertEntry[] }) {
  const lang = useLang();
  useAppState();
  const answers = new Map(
    liveRecords<{ alert: string; seen: boolean }>('alert_answer').map((r) => [
      r.data.alert,
      r.data.seen,
    ]),
  );
  if (!alerts.length) return null;
  return (
    <section>
      <h2>{t(lang, 'week.alerts')}</h2>
      {alerts.slice(0, 6).map((a) => {
        const ans = answers.get(a.id);
        return (
          <div class="alert-row">
            <div>
              <b>{t(lang, `alert.${a.type}` as never)}</b>{' '}
              <span class="muted">
                {formatDate(a.date, lang)}, {t(lang, `level.${a.level}` as never)}
              </span>
            </div>
            {ans === undefined ? (
              <div class="btn-row">
                <button
                  class="btn small"
                  onClick={() =>
                    void saveRecord('alert_answer', { alert: a.id, seen: true }, `answer_${a.id}`)
                  }
                >
                  {t(lang, 'alerts.seen')}
                </button>
                <button
                  class="btn ghost small"
                  onClick={() =>
                    void saveRecord('alert_answer', { alert: a.id, seen: false }, `answer_${a.id}`)
                  }
                >
                  {t(lang, 'alerts.notSeen')}
                </button>
              </div>
            ) : (
              <small>
                {t(lang, 'alerts.answered', { a: t(lang, ans ? 'alerts.seen' : 'alerts.notSeen') })}
              </small>
            )}
          </div>
        );
      })}
    </section>
  );
}

export function Week() {
  const { bundle, settings, alerts, records, popularity } = useAppState();
  const lang = settings.lang;
  const today = todayISO();
  const [which, setWhich] = useState<'this' | 'next'>('this');
  const monday = which === 'this' ? mondayOf(today) : addDays(mondayOf(today), 7);
  const [picked, setPicked] = useState<string | null>(null);
  const [only, setOnly] = useState<'all' | 'foraging'>('all');
  const date =
    picked && picked >= monday && picked <= addDays(monday, 6)
      ? picked
      : which === 'this'
        ? today
        : monday;
  const { data: weather, state } = useWeather(bundle!.places);

  const rows = useMemo(() => {
    const wx: Record<string, DayWeather | undefined> = {};
    for (const p of bundle!.places) wx[p.id] = weather[p.id]?.[date];
    return rank({
      bundle: bundle!,
      date,
      weights: settings.weights,
      popularity,
      weather: wx,
    });
  }, [bundle, date, settings.weights, weather, records, popularity]);
  const { sky } = useSky(bundle!);
  const fog = useMemo(() => {
    if (!sky) return null;
    const e = explainDay(sky, date, false).find((x) => x.type === 'sea_of_clouds')!;
    return e.noData ? null : verdictOf(e);
  }, [sky, date]);
  const sunday = nextSunday(today);

  const forage = rows.filter((r) => r.event?.foraging_id || r.event?.category === 'foraging');
  const shown = only === 'foraging' ? forage : rows;

  // The same "check the date" rule as the Friday digest, for the week shown.
  const checkDate = useMemo(
    () => buildDigest(bundle!, addDays(monday, -3)).checkDate,
    [bundle, monday],
  );

  return (
    <>
      <p class="app-name">{t(lang, 'app.name')}</p>
      <a class="btn sunday-btn" href={href('sunday')}>
        {t(lang, 'sunday.button', { date: formatDate(sunday, lang) })} →
      </a>
      <div class="head">
        <h1>
          {t(lang, 'week.range', {
            from: formatDate(monday, lang),
            to: formatDate(addDays(monday, 6), lang),
          })}
        </h1>
        <div class="seg" role="group">
          <button
            aria-pressed={which === 'this'}
            onClick={() => {
              setWhich('this');
              setPicked(null);
            }}
          >
            {t(lang, 'week.this')}
          </button>
          <button
            aria-pressed={which === 'next'}
            onClick={() => {
              setWhich('next');
              setPicked(null);
            }}
          >
            {t(lang, 'week.next')}
          </button>
        </div>
      </div>
      <div class="days" role="group">
        {Array.from({ length: 7 }, (_, i) => addDays(monday, i)).map((d) => (
          <button
            aria-pressed={d === date}
            class={d === today ? 'today' : ''}
            onClick={() => setPicked(d)}
          >
            {t(lang, `weekday.${weekday(d)}` as never)}
            <b>{Number(d.slice(8))}</b>
          </button>
        ))}
      </div>
      {fog && (
        <p class="sky-line">
          {t(lang, 'week.skyLine', { verdict: t(lang, `sky.${fog}` as never) })}{' '}
          <a href={`${href('sky')}?day=${date}`}>{t(lang, 'week.skyMore')} →</a>
        </p>
      )}
      {state === 'loading' && <p class="muted">{t(lang, 'week.loadingWeather')}</p>}
      {state === 'failed' && <p class="muted">{t(lang, 'week.weatherFailed')}</p>}
      <div class="seg filter" role="group">
        <button aria-pressed={only === 'all'} onClick={() => setOnly('all')}>
          {t(lang, 'week.all', { n: rows.length })}
        </button>
        <button aria-pressed={only === 'foraging'} onClick={() => setOnly('foraging')}>
          {t(lang, 'week.foraging', { n: forage.length })}
        </button>
      </div>
      {shown.length === 0 && (
        <p class="muted">
          {t(lang, only === 'foraging' ? 'week.emptyForaging' : 'week.empty')}{' '}
          <a href={only === 'foraging' ? href('foraging') : href('places')}>
            {t(lang, only === 'foraging' ? 'more.foraging' : 'nav.places')}
          </a>
        </p>
      )}
      <ol class="list">
        {shown.map((r) => (
          <RowView row={r} date={date} weather={weather} key={r.id} />
        ))}
      </ol>

      {checkDate.length > 0 && (
        <section>
          <h2>{t(lang, 'week.checkDate')}</h2>
          <p class="muted">{t(lang, 'week.checkDateHint')}</p>
          <ul class="list">
            {checkDate.map((e) => (
              <li class="row">
                <a href={href('event', e.id)}>
                  <h3>{eventName(e, lang)}</h3>
                  <span class="where">
                    {e.google_from &&
                      t(lang, 'event.searchFrom', { month: monthName(e.google_from, lang) })}
                  </span>
                </a>
              </li>
            ))}
          </ul>
        </section>
      )}
      <Alerts alerts={alerts} />
    </>
  );
}
