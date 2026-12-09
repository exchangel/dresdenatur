import { explainAll, type Criterion, type Explained } from '../lib/alerts';
import { addDays, dayNum, weekday } from '../lib/season';
import { hoursOn, type Hourly } from '../lib/weather';
import { formatDate, locale, t, type Key } from '../i18n';
import { useAppState } from '../store/state';
import { useLang } from '../ui/parts';
import { href, useRoute } from '../ui/router';
import { todayISO } from '../ui/time';
import { mergeAlerts, useOfficialAlerts, useSky, type Sky as SkyData } from '../ui/useSky';
import type { Lang } from '../lib/schema';

const UNIT: Record<string, string> = {
  humidity: '%',
  lowCloud: '%',
  midHighCloud: '%',
  rainChance: '%',
  moon: '%',
  wind: 'm/s',
  rain: 'mm',
  snowCm: 'cm',
  visibility: 'km',
};
const unit = (k: string) => UNIT[k] ?? '°C';
const show = (k: string, v: number) =>
  k === 'visibility' ? `${Math.round(v / 100) / 10}` : `${Math.round(v * 10) / 10}`;

export function verdictOf(e: Explained): 'likely' | 'possible' | 'no' {
  return e.result?.level ?? 'no';
}

// The day after the alert date, shown in the morning card: the alert goes out the evening before.
function contextLine(e: Explained, lang: Lang): string {
  const next = formatDate(addDays(e.date, 1), lang);
  const day = formatDate(e.date, lang);
  switch (e.type) {
    case 'sea_of_clouds':
      return t(lang, 'sky.morning', { date: next });
    case 'frog_night':
      return t(lang, 'sky.evening', { date: day });
    case 'ice_days':
      return t(lang, 'sky.lastDays', { date: next });
    default:
      return t(lang, 'sky.night', { date: day });
  }
}

function reason(e: Explained, lang: Lang): string {
  if (e.type === 'ice_days') {
    let run = 0;
    for (const s of e.steps) run = s.ok ? run + 1 : 0;
    return t(lang, 'sky.run', { n: run });
  }
  if (e.steps.length > 1) {
    const ok = e.steps.filter((s) => s.ok).length;
    const misses = new Map<string, number>();
    for (const s of e.steps)
      for (const c of s.criteria) if (!c.ok) misses.set(c.key, (misses.get(c.key) ?? 0) + 1);
    const top = [...misses.entries()]
      .sort((a, b) => b[1] - a[1])
      .slice(0, 2)
      .map(([k]) => t(lang, `crit.${k}` as Key));
    return (
      t(lang, 'sky.hoursOk', { n: ok, total: e.steps.length }) +
      (top.length ? ' ' + t(lang, 'sky.missing', { list: top.join(', ') }) : '')
    );
  }
  const miss = e.steps[0]?.criteria
    .filter((c) => !c.ok)
    .map((c) => t(lang, `crit.${c.key}` as Key));
  return miss?.length ? t(lang, 'sky.missing', { list: miss.join(', ') }) : '';
}

function limitText(c: Criterion): string {
  const op = c.op === '>=' ? '≥' : c.op === '<=' ? '≤' : '<';
  return `${op} ${show(c.key, c.limit)} ${unit(c.key)}`;
}

function CheckTable({ e }: { e: Explained }) {
  const lang = useLang();
  const steps = e.steps.filter((s) => s.criteria.length);
  if (!steps.length) return null;
  const keys = steps[0].criteria.map((c) => c.key);
  const infoKeys = [...new Set(steps.flatMap((s) => Object.keys(s.info ?? {})))];
  const head = (label: string) =>
    /^\d{4}-/.test(label)
      ? `${t(lang, `weekday.${weekday(label)}` as Key)} ${Number(label.slice(8))}`
      : label;
  return (
    <div class="sky-table-wrap">
      <table class="sky-table">
        <thead>
          <tr>
            <th />
            {steps.map((s) => (
              <th class={s.ok ? 'ok' : ''}>{head(s.label)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {keys.map((k, i) => (
            <tr>
              <th>
                {t(lang, `crit.${k}` as Key)}
                <small>{limitText(steps[0].criteria[i])}</small>
              </th>
              {steps.map((s) => {
                const c = s.criteria[i];
                return (
                  <td class={c.ok ? 'ok' : 'no'}>
                    {c.ok ? '✓' : '✗'} {show(k, c.value)}
                  </td>
                );
              })}
            </tr>
          ))}
          {infoKeys.map((k) => (
            <tr class="info">
              <th>
                {t(lang, `info.${k}` as Key)}
                <small>{unit(k)}</small>
              </th>
              {steps.map((s) => (
                <td>{s.info?.[k] !== undefined ? show(k, s.info[k]) : '–'}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Card({ e }: { e: Explained }) {
  const lang = useLang();
  const v = verdictOf(e);
  return (
    <section class={`sky-card ${v}`}>
      <div class="row-title">
        <h3>{t(lang, `alert.${e.type}` as Key)}</h3>
        <span class={`chip ${v === 'no' ? '' : 'strong'}`}>{t(lang, `sky.${v}` as Key)}</span>
      </div>
      <p class="muted">{contextLine(e, lang)}</p>
      {e.noData ? (
        <p class="muted">{t(lang, 'sky.noData')}</p>
      ) : (
        <>
          <p>{reason(e, lang)}</p>
          <CheckTable e={e} />
        </>
      )}
      <p class="small muted">{t(lang, `sky.what.${e.type}` as Key)}</p>
    </section>
  );
}

function daySummary(h: Hourly, date: string) {
  const idx = hoursOn(
    h,
    date,
    Array.from({ length: 24 }, (_, i) => i),
  );
  if (!idx.length) return null;
  const ts = idx.map((i) => h.temperature_2m[i]);
  return {
    min: Math.round(Math.min(...ts)),
    max: Math.round(Math.max(...ts)),
    rh: Math.round(idx.reduce((s, i) => s + h.relative_humidity_2m[i], 0) / idx.length),
    rain: Math.round(idx.reduce((s, i) => s + (h.precipitation[i] ?? 0), 0) * 10) / 10,
    wind: Math.round(Math.max(...idx.map((i) => h.wind_speed_10m[i])) * 10) / 10,
  };
}

export function explainDay(sky: SkyData, date: string, firstFrostSent: boolean): Explained[] {
  return explainAll({ ...sky, firstFrostSent }, date);
}

export function Sky() {
  const { bundle, alerts } = useAppState();
  const lang = useLang();
  const { query } = useRoute();
  const today = todayISO();
  const asked = query.get('day');
  const day = asked && /^\d{4}-\d{2}-\d{2}$/.test(asked) ? asked : today;
  const { sky, state } = useSky(bundle!);
  const areas = useOfficialAlerts(lang);
  const official = areas && mergeAlerts(areas);
  const frostSent = alerts.some(
    (a) => a.type === 'first_frost' && a.date.slice(0, 4) === day.slice(0, 4),
  );
  const list = sky ? explainDay(sky, day, frostSent) : [];
  const now = list.filter((e) => e.inSeason || e.type === 'sea_of_clouds');
  const later = list.filter((e) => !now.includes(e));
  const sum = sky ? daySummary(sky.dresden, day) : null;
  const days = Array.from({ length: 16 }, (_, i) => addDays(today, i));

  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'sky.title')}</h1>
      <p class="muted">{t(lang, 'sky.hint')}</p>
      <div class="days scroll" role="group">
        {days.map((d) => (
          <a
            class={`day${d === day ? ' on' : ''}${d === today ? ' today' : ''}`}
            aria-current={d === day ? 'date' : undefined}
            href={`${href('sky')}?day=${d}`}
          >
            {t(lang, `weekday.${weekday(d)}` as Key)}
            <b>{Number(d.slice(8))}</b>
          </a>
        ))}
      </div>
      {dayNum(day) - dayNum(today) > 5 && <p class="muted">{t(lang, 'sky.far')}</p>}
      {state === 'loading' && !sky && <p class="muted">{t(lang, 'sky.loading')}</p>}
      {state === 'failed' && !sky && <p class="muted">{t(lang, 'sky.failed')}</p>}
      {sum && (
        <section>
          <h2>
            {t(lang, 'sky.day')}:{' '}
            {new Date(`${day}T12:00:00Z`).toLocaleDateString(locale(lang), {
              weekday: 'long',
              day: 'numeric',
              month: 'long',
              timeZone: 'UTC',
            })}
          </h2>
          <p>{t(lang, 'sky.summary', sum)}</p>
        </section>
      )}
      {now.map((e) => (
        <Card e={e} key={e.type} />
      ))}
      {later.length > 0 && (
        <details class="sky-later">
          <summary>{t(lang, 'sky.offSeason')}</summary>
          {later.map((e) => (
            <Card e={e} key={e.type} />
          ))}
        </details>
      )}
      <section>
        <h2>{t(lang, 'sky.official')}</h2>
        {official === null ? (
          <p class="muted">{t(lang, 'sky.loading')}</p>
        ) : official.length === 0 ? (
          <p class="muted">{t(lang, 'sky.noWarnings')}</p>
        ) : (
          <ul class="list">
            {official.map((a) => (
              <li class={`row warn-${a.severity}`}>
                <div>
                  <b>{a.headline}</b>
                  <div class="where">
                    {new Date(a.onset * 1000).toLocaleString(locale(lang), {
                      weekday: 'short',
                      hour: '2-digit',
                      minute: '2-digit',
                    })}
                    {a.expires &&
                      ` – ${new Date(a.expires * 1000).toLocaleString(locale(lang), {
                        weekday: 'short',
                        hour: '2-digit',
                        minute: '2-digit',
                      })}`}
                  </div>
                  <p class="small">{a.description}</p>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>
      {sky && (
        <p class="small muted">
          {t(lang, 'sky.source', {
            source:
              sky.source === 'mist'
                ? 'mist (Open-Meteo, CC BY 4.0; DWD via Bright Sky)'
                : 'Open-Meteo (CC BY 4.0); DWD via Bright Sky',
          })}
        </p>
      )}
    </>
  );
}
