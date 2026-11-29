import type { Digest } from '../src/lib/digest';
import type { Lang } from '../src/lib/schema';
import { eventName, formatDate, monthName, pick, t } from '../src/i18n';

// Plain text on purpose: it reads the same in Gmail, on the phone and in the Actions log.
export function digestText(
  d: Digest,
  lang: Lang,
  appUrl: string,
): { subject: string; text: string; short: string } {
  const subject = t(lang, 'digest.subject', {
    from: formatDate(d.weekStart, lang),
    to: formatDate(d.weekEnd, lang),
  });
  const out: string[] = [];

  if (d.events.length) {
    out.push(t(lang, 'digest.events'));
    for (const l of d.events) {
      const verb = t(
        lang,
        l.change === 'starts' ? 'digest.starts' : l.change === 'ends' ? 'digest.ends' : 'digest.on',
      );
      out.push(`- ${formatDate(l.date, lang)}: ${eventName(l.event, lang)} (${verb})`);
    }
    out.push('');
  }
  if (d.foraging.length) {
    out.push(t(lang, 'digest.foraging'));
    for (const f of d.foraging) {
      const search = f.item.search_names.length
        ? `, ${t(lang, 'digest.search')}: ${f.item.search_names.join(', ')}`
        : '';
      out.push(`- ${formatDate(f.date, lang)}: ${pick(f.item.name, lang)}${search}`);
      if (f.item.lookalikes.length)
        out.push(
          `  ${t(lang, 'foraging.lookalikes')}: ${f.item.lookalikes.map((l) => pick(l.name, lang)).join(', ')}`,
        );
    }
    out.push('');
  }
  if (d.checkDate.length) {
    out.push(t(lang, 'digest.checkDate'));
    for (const e of d.checkDate)
      out.push(
        `- ${eventName(e, lang)}${e.google_from ? ` (${monthName(e.google_from, lang)})` : ''}`,
      );
    out.push('');
  }
  if (d.weather.length) {
    out.push(t(lang, 'digest.weather'));
    for (const w of d.weather)
      out.push(
        `- ${formatDate(w.date, lang)}: ${t(lang, `alert.${w.type}` as never)}, ${t(lang, `level.${w.level}` as never)}`,
      );
    out.push('');
  }
  if (!out.length) out.push(t(lang, 'digest.empty'), '');
  out.push(`${t(lang, 'digest.open')}: ${appUrl}`);

  const count = d.events.length + d.foraging.length + d.checkDate.length + d.weather.length;
  const short = count
    ? [
        ...d.events.map((l) => eventName(l.event, lang)),
        ...d.foraging.map((f) => pick(f.item.name, lang)),
      ]
        .slice(0, 5)
        .join(', ') || t(lang, 'digest.checkDate')
    : t(lang, 'digest.empty');
  return { subject, text: out.join('\n'), short };
}
