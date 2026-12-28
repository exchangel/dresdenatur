import type { Range } from '../lib/season';
import { addDays, dayNum } from '../lib/season';
import { locale, t } from '../i18n';
import { useLang } from './parts';

const WIDTH = 326;
const BARS = 44; // the bars share this height, however many there are

const firstOf = (date: string, months: number) => {
  const [y, m] = date.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + months, 1)).toISOString().slice(0, 10);
};

// six months like a radio dial: a tick per week, a bar per season, the needle on the chosen day
export function Scale({ date, ranges }: { date: string; ranges: Range[] }) {
  const lang = useLang();
  const months = Array.from({ length: 7 }, (_, i) => firstOf(date, i - 2));
  const start = dayNum(months[0]);
  const days = dayNum(months[6]) - start;
  const x = (iso: string) =>
    1 + (Math.min(days, Math.max(0, dayNum(iso) - start)) / days) * (WIDTH - 2);

  const weeks = Array.from({ length: Math.ceil(days / 7) }, (_, i) => addDays(months[0], i * 7));
  const name = (iso: string) =>
    new Date(`${iso}T12:00:00Z`)
      .toLocaleDateString(locale(lang), { month: 'short', timeZone: 'UTC' })
      .toLocaleLowerCase(lang)
      .replace('.', '')
      .slice(0, 3);

  const sorted = [...ranges].sort((a, b) => a.end.localeCompare(b.end));
  const step = Math.min(11, BARS / Math.max(1, sorted.length));

  return (
    <svg class="scale" viewBox={`0 0 ${WIDTH} 90`} role="img" aria-label={t(lang, 'week.scale')}>
      <path d={`M1 22H${WIDTH - 1}`} />
      {weeks.map((w) => (
        <path d={`M${x(w)} 22V29`} />
      ))}
      {months.map((m) => (
        <path d={`M${x(m)} 22V35`} />
      ))}
      {months.slice(0, 6).map((m, i) => (
        <text x={(x(m) + x(months[i + 1])) / 2} y="13">
          {name(m)}
        </text>
      ))}
      {sorted.map((r, i) => (
        <rect
          x={x(r.start)}
          y={44 + i * step}
          width={Math.max(2, x(addDays(r.end, 1)) - x(r.start))}
          height={Math.min(6, step * 0.6)}
        />
      ))}
      <path class="needle" d={`M${x(date)} 16V88`} />
    </svg>
  );
}
