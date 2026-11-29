import { describe, expect, it } from 'vitest';
import { DICTS, eventName, t, treeNames } from '../src/i18n';
import { LANGS } from '../src/lib/schema';

describe('i18n', () => {
  const keys = (l: (typeof LANGS)[number]) => Object.keys(DICTS[l]).sort();

  for (const lang of LANGS) {
    it(`${lang} has every key`, () => {
      const missing = [...new Set(LANGS.flatMap(keys))].filter((k) => !(k in DICTS[lang]));
      expect(missing).toEqual([]);
    });
    it(`${lang} has no empty strings`, () => {
      expect(Object.entries(DICTS[lang]).filter(([, v]) => !v.trim())).toEqual([]);
    });
    it(`${lang} keeps the same placeholders`, () => {
      const ph = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join();
      for (const k of keys('en')) expect([k, ph(DICTS[lang][k])]).toEqual([k, ph(DICTS.en[k])]);
    });
  }

  it('fills placeholders', () => {
    expect(t('en', 'map.seen', { pct: 12 })).toBe('12% of Saxon Switzerland seen');
    expect(t('tr', 'map.seen', { pct: 12 })).toBe("Sächsische Schweiz'ın %12 kadarı görüldü");
  });

  it('shows German in brackets in Turkish mode', () => {
    const e = { name: { en: 'Toad migration', de: 'Krötenwanderung', tr: 'Kurbağa göçü' } };
    expect(eventName(e, 'tr')).toBe('Kurbağa göçü (Krötenwanderung)');
    expect(eventName(e, 'de')).toBe('Krötenwanderung');
  });

  it('shows four names for trees in Turkish mode', () => {
    const tree = {
      latin: 'Tilia cordata',
      name: { en: 'Small-leaved lime', de: 'Winter-Linde', tr: 'Küçük yapraklı ıhlamur' },
    };
    expect(treeNames(tree, 'tr').sub).toBe('Winter-Linde / Small-leaved lime / Tilia cordata');
    expect(treeNames(tree, 'en')).toEqual({ main: 'Small-leaved lime', sub: 'Tilia cordata' });
  });
});
