import en from './en.json';
import de from './de.json';
import tr from './tr.json';
import type { Event, L, Lang, Tree } from '../lib/schema';

export type Key = keyof typeof en;
export const DICTS: Record<Lang, Record<string, string>> = { en, de, tr };

export function t(lang: Lang, key: Key, vars: Record<string, string | number> = {}): string {
  const s = DICTS[lang][key] ?? DICTS.en[key] ?? key;
  return s.replace(/\{(\w+)\}/g, (_, k) => String(vars[k] ?? `{${k}}`));
}

export const locale = (lang: Lang) => (lang === 'tr' ? 'tr-TR' : lang === 'de' ? 'de-DE' : 'en-GB');

export function pick(l: L | null | undefined, lang: Lang): string {
  return l ? l[lang] : '';
}

// Turkish mode keeps the German name in brackets: that is what signs and search results use.
export function eventName(e: Pick<Event, 'name'>, lang: Lang): string {
  return lang === 'tr' ? `${e.name.tr} (${e.name.de})` : e.name[lang];
}

export function treeNames(
  tree: Pick<Tree, 'name' | 'latin'>,
  lang: Lang,
): { main: string; sub: string } {
  if (lang === 'tr')
    return { main: tree.name.tr, sub: `${tree.name.de} / ${tree.name.en} / ${tree.latin}` };
  return { main: tree.name[lang], sub: tree.latin };
}

export function formatDate(iso: string, lang: Lang, withYear = false): string {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString(locale(lang), {
    day: 'numeric',
    month: 'short',
    ...(withYear ? { year: 'numeric' } : {}),
    timeZone: 'UTC',
  });
}

// "23 December": for headings and sentences, where a short month reads badly
export function formatDay(iso: string, lang: Lang): string {
  return new Date(`${iso}T12:00:00Z`).toLocaleDateString(locale(lang), {
    day: 'numeric',
    month: 'long',
    timeZone: 'UTC',
  });
}

export function formatMMDD(mmdd: string, lang: Lang): string {
  return formatDate(`2027-${mmdd}`, lang);
}

export function monthName(yearMonth: string, lang: Lang): string {
  const [y, m] = yearMonth.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, 1)).toLocaleDateString(locale(lang), {
    month: 'long',
    year: 'numeric',
    timeZone: 'UTC',
  });
}

export function formatDuration(minutes: number, lang: Lang): string {
  const h = Math.floor(minutes / 60);
  const m = Math.round(minutes % 60);
  return t(lang, 'common.duration', { h, m });
}
