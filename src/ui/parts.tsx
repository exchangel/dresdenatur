import { useState } from 'preact/hooks';
import type { ComponentChildren } from 'preact';
import type { Event, Lang, Place, Window } from '../lib/schema';
import { nextOpen, occurrenceStartingIn, placeOpenOn, yearFraction } from '../lib/season';
import type { DayWeather, Factor } from '../lib/score';
import { formatDate, formatMMDD, pick, t, type Key } from '../i18n';
import {
  checksFor,
  deleteRecord,
  getState,
  saveRecord,
  useAppState,
  type CheckData,
} from '../store/state';
import { photosOf, removePhotosOf } from '../store/photos';
import { todayISO } from './time';

export function useLang(): Lang {
  return useAppState().settings.lang;
}

// title and, in turkish, the german name in small letters below it
export function EventName({ event }: { event: Pick<Event, 'name'> }) {
  const lang = useLang();
  return (
    <>
      {event.name[lang]}
      {lang === 'tr' && <small> ({event.name.de})</small>}
    </>
  );
}

// Season strip: the window as a green band across the twelve months, today as a line.
export function SeasonStrip({
  window: w,
  fixed,
  big,
  unknown,
}: {
  window: Window;
  fixed?: string[];
  big?: boolean;
  unknown?: boolean;
}) {
  const lang = useLang();
  const today = todayISO();
  const year = Number(today.slice(0, 4));
  const bands: { left: number; width: number }[] = [];
  const add = (a: number, b: number) =>
    bands.push({ left: a * 100, width: Math.max(0.6, (b - a) * 100) });
  if (fixed?.length) {
    const sorted = [...fixed].sort();
    add(yearFraction(sorted[0]), yearFraction(sorted[sorted.length - 1]) + 1 / 365);
  } else {
    const r = occurrenceStartingIn(w, year);
    const a = yearFraction(r.start);
    const b = yearFraction(r.end) + 1 / 365;
    if (r.end.slice(0, 4) !== r.start.slice(0, 4)) {
      add(a, 1);
      add(0, b);
    } else add(a, b);
  }
  const strip = (
    <div class="strip" aria-hidden="true">
      {bands.map((b) => (
        <span
          class={`win${unknown ? ' unknown' : ''}`}
          style={{ left: `${b.left}%`, width: `${b.width}%` }}
        />
      ))}
      <span class="now" style={{ left: `${yearFraction(today) * 100}%` }} />
    </div>
  );
  if (!big) return strip;
  const months = Array.from({ length: 12 }, (_, i) =>
    new Date(Date.UTC(2027, i, 1)).toLocaleDateString(lang === 'tr' ? 'tr-TR' : lang, {
      month: 'narrow',
      timeZone: 'UTC',
    }),
  );
  return (
    <div class="strip-big">
      {strip}
      <div class="months" aria-hidden="true">
        {months.map((m) => (
          <span>{m}</span>
        ))}
      </div>
    </div>
  );
}

function Meter({ value }: { value: number }) {
  const on = Math.round(Math.max(0, Math.min(1, value)) * 4);
  return (
    <span class="meter" aria-hidden="true">
      {[0, 1, 2, 3].map((i) => (
        <i class={i < on ? 'on' : ''} />
      ))}
    </span>
  );
}

export function lastDays(left: number, lang: Lang): string {
  if (left <= 0) return t(lang, 'factor.lastDay');
  return left === 1 ? t(lang, 'factor.dayLeft') : t(lang, 'factor.daysLeft', { n: left });
}

export function weatherText(w: DayWeather | undefined, lang: Lang): string | undefined {
  if (!w) return undefined;
  const rain =
    w.precipSum < 0.2
      ? t(lang, 'factor.dry')
      : t(lang, 'factor.rain', { n: w.precipSum.toFixed(1) });
  return `${Math.round(w.tMax)}°, ${rain}`;
}

// what the score is made of, one small meter per factor
export function Factors({
  factors,
  detail = {},
  anywhere = false,
}: {
  factors: Factor[];
  detail?: Partial<Record<Factor['key'], string>>;
  // no place attached: only the season counts, the rest has nothing to measure
  anywhere?: boolean;
}) {
  const lang = useLang();
  const shown = factors.filter(
    (f) => !(f.key === 'window' && f.value === 0) && !(anywhere && f.key !== 'window'),
  );
  return (
    <dl class="factors">
      {shown.map((f) => (
        <div>
          <dt>{t(lang, `factor.${f.key}` as Key)}</dt>
          <dd>{f.value === null ? '–' : <Meter value={f.value} />}</dd>
          <dd>
            {detail[f.key] ??
              (f.key === 'weather' && f.value === null && t(lang, 'factor.noForecast'))}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export function Sources({ list }: { list: string[] }) {
  const lang = useLang();
  const urls = list.filter((s) => s !== 'general');
  return (
    <details class="sources">
      <summary>{t(lang, 'event.sources')}</summary>
      <ul>
        {list.includes('general') && <li>{t(lang, 'conf.general')}</li>}
        {urls.map((u) => (
          <li>
            <a href={u} target="_blank" rel="noopener noreferrer">
              {u.replace(/^https?:\/\/(www\.)?/, '')}
            </a>
          </li>
        ))}
      </ul>
    </details>
  );
}

export function WarningLinks({ ids }: { ids: string[] }) {
  const lang = useLang();
  const { bundle } = useAppState();
  const items = ids.map((id) => bundle!.warnings.find((w) => w.id === id)).filter(Boolean);
  if (!items.length) return null;
  return (
    <aside class="warnings">
      <h2>{t(lang, 'warnings.title')}</h2>
      <ul>
        {items.map((w) =>
          w!.url ? (
            <li>
              <a href={w!.url} target="_blank" rel="noopener noreferrer">
                {w!.label[lang]}
              </a>
            </li>
          ) : (
            <li>{w!.label[lang]}</li>
          ),
        )}
      </ul>
    </aside>
  );
}

const MAX_NOTE = 500;

// Check-ins: a date and an optional short note. Several per target are fine (places get revisited).
export function CheckBlock({ target, label }: { target: string; label?: string }) {
  const lang = useLang();
  useAppState();
  const checks = checksFor(target);
  const [open, setOpen] = useState(false);
  const [date, setDate] = useState(todayISO());
  const [note, setNote] = useState('');

  const save = async () => {
    await saveRecord<CheckData>('checkin', { target, date, note: note.trim().slice(0, MAX_NOTE) });
    setOpen(false);
    setNote('');
  };

  return (
    <div>
      {checks.length > 0 && (
        <ul class="checks">
          {checks.map((c) => (
            <CheckItem rec={c} key={c.id} />
          ))}
        </ul>
      )}
      {open ? (
        <div class="check-form">
          <label class="field">
            {t(lang, 'check.date')}
            <input type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
          </label>
          <label class="field">
            {t(lang, 'check.note')}
            <textarea
              maxLength={MAX_NOTE}
              placeholder={t(lang, 'check.notePlaceholder')}
              value={note}
              onInput={(e) => setNote(e.currentTarget.value)}
            />
          </label>
          <small class="muted" aria-live="polite">
            {t(lang, 'check.count', { n: MAX_NOTE - note.length })}
          </small>
          <div class="btn-row">
            <button class="btn" onClick={() => void save()} disabled={!date}>
              {t(lang, 'check.save')}
            </button>
            <button class="btn ghost" onClick={() => setOpen(false)}>
              {t(lang, 'check.cancel')}
            </button>
          </div>
        </div>
      ) : (
        <button class="btn" onClick={() => setOpen(true)}>
          {label ?? (checks.length ? t(lang, 'check.again') : t(lang, 'check.add'))}
        </button>
      )}
    </div>
  );
}

type CheckRec = ReturnType<typeof checksFor>[number];

// One check with its date and note, which can be changed or taken back.
export function CheckItem({ rec, title }: { rec: CheckRec; title?: ComponentChildren }) {
  const lang = useLang();
  const [editing, setEditing] = useState(false);
  const [date, setDate] = useState(rec.data.date);
  const [note, setNote] = useState(rec.data.note);

  const save = async () => {
    await saveRecord<CheckData>(
      'checkin',
      { ...rec.data, date, note: note.trim().slice(0, MAX_NOTE) },
      rec.id,
    );
    setEditing(false);
  };

  const undo = async () => {
    const photos = await photosOf(rec.id);
    if (photos.length && !confirm(t(lang, 'photo.undoAsk', { n: photos.length }))) return;
    await deleteRecord(rec.id);
    await removePhotosOf(rec.id);
  };

  if (editing)
    return (
      <li class="check-edit">
        {title && <div>{title}</div>}
        <label class="field">
          {t(lang, 'check.date')}
          <input type="date" value={date} onInput={(e) => setDate(e.currentTarget.value)} />
        </label>
        <label class="field">
          {t(lang, 'check.note')}
          <textarea
            maxLength={MAX_NOTE}
            value={note}
            onInput={(e) => setNote(e.currentTarget.value)}
          />
        </label>
        <div class="btn-row">
          <button class="btn small" disabled={!date} onClick={() => void save()}>
            {t(lang, 'check.save')}
          </button>
          <button
            class="btn ghost small"
            onClick={() => {
              setDate(rec.data.date);
              setNote(rec.data.note);
              setEditing(false);
            }}
          >
            {t(lang, 'check.cancel')}
          </button>
        </div>
      </li>
    );

  return (
    <li>
      <span>
        {title ?? (
          <>
            <span class="done-mark">✓ </span>
            {t(lang, 'check.checked', { date: formatDate(rec.data.date, lang, true) })}
          </>
        )}
        {title && (
          <span class="muted" style={{ display: 'block' }}>
            {formatDate(rec.data.date, lang, true)}
          </span>
        )}
        {rec.data.note && (
          <span class="muted" style={{ display: 'block' }}>
            {rec.data.note}
          </span>
        )}
      </span>
      <span class="check-actions">
        <button class="btn ghost small" onClick={() => setEditing(true)}>
          {t(lang, 'check.edit')}
        </button>
        <button
          class="btn ghost small"
          onClick={() => void undo()}
          aria-label={`${t(lang, 'check.undo')} ${rec.data.date}`}
        >
          {t(lang, 'check.undo')}
        </button>
      </span>
    </li>
  );
}

export function isChecked(target: string): boolean {
  getState();
  return checksFor(target).length > 0;
}

export function eventWindowText(e: Event, lang: Lang): string {
  if (e.fixed_dates.length) {
    const s = [...e.fixed_dates].sort();
    return s.length === 1
      ? formatDate(s[0], lang, true)
      : `${formatDate(s[0], lang)} – ${formatDate(s[s.length - 1], lang, true)}`;
  }
  const r = occurrenceStartingIn(e.window, 2027);
  if (r.start.slice(5) === '01-01' && r.end.slice(5) === '12-31') return '';
  return `${formatDate(r.start, lang)} – ${formatDate(r.end, lang)}`;
}

// "Fri–Sun" or "Sat, Sun" from ISO weekday numbers.
export function weekdaysText(days: number[], lang: Lang): string {
  const s = [...days].sort();
  const name = (d: number) => t(lang, `weekday.${d}` as Key);
  const contiguous = s.every((d, i) => i === 0 || d === s[i - 1] + 1);
  return contiguous && s.length > 2
    ? `${name(s[0])}–${name(s[s.length - 1])}`
    : s.map(name).join(', ');
}

// A short line for lists: nothing when the place is simply open, otherwise why not or the
// restriction ("only Fri–Sun 10–16").
export function OpenBadge({ place, date }: { place: Place; date: string }) {
  const lang = useLang();
  const st = placeOpenOn(place, date);
  if (st.open && !st.period?.weekdays && !st.period?.hours) return null;
  if (!st.open) {
    const again = nextOpen(place, date);
    return (
      <span class="chip warn">
        {again && again !== date
          ? t(lang, 'place.opensAgain', { date: formatDate(again, lang) })
          : t(lang, 'place.closedOn', { date: formatDate(date, lang) })}
      </span>
    );
  }
  const p = st.period!;
  const parts = [p.weekdays ? weekdaysText(p.weekdays, lang) : '', p.hours ?? ''].filter(Boolean);
  return <span class="chip">{t(lang, 'place.onlyDays', { days: parts.join(' ') })}</span>;
}

// Opening periods and what I found out about closures and transport, with the date I checked.
export function StatusBox({ place }: { place: Place }) {
  const lang = useLang();
  if (!place.status && !place.open.length) return null;
  return (
    <section class="status">
      {place.status && (
        <h2>{t(lang, 'place.status', { date: formatDate(place.status.checked, lang, true) })}</h2>
      )}
      {place.open.length > 0 && (
        <>
          {!place.status && <h2>{t(lang, 'place.open')}</h2>}
          <ul>
            {place.open.map((o) => (
              <li>
                <b>
                  {formatMMDD(o.window.start, lang)} – {formatMMDD(o.window.end, lang)}
                </b>
                {o.weekdays && `, ${weekdaysText(o.weekdays, lang)}`}
                {o.hours && `, ${o.hours}`}
                {o.note && `. ${pick(o.note, lang)}`}
              </li>
            ))}
          </ul>
        </>
      )}
      {place.status && place.status.notes.length > 0 && (
        <ul>
          {place.status.notes.map((n) => (
            <li class={n.closes ? 'closed' : ''}>
              {n.closes && <span class="chip warn">{t(lang, 'place.closedNote')}</span>}{' '}
              {pick(n.text, lang)}
              {n.until && ` (→ ${formatDate(n.until, lang)})`}
            </li>
          ))}
        </ul>
      )}
      {place.status && <Sources list={place.status.sources} />}
    </section>
  );
}
