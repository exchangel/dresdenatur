import { describe, expect, it } from 'vitest';
import { applyCalibration, applyForagingEvents, loadBundle } from '../scripts/build-data';
import { checkRefs, Event, LANGS } from '../src/lib/schema';

const bundle = loadBundle();

describe('data files', () => {
  it('pass the schema and reference checks', () => {
    expect(checkRefs(bundle)).toEqual([]);
  });

  it('cover every event from the plan', () => {
    expect(bundle.events).toHaveLength(51);
  });

  it('put every foraging item in the week, but not the yew', () => {
    const all = applyForagingEvents(bundle);
    for (const f of bundle.foraging) {
      const has = all.events.some((e) => e.foraging_id === f.id);
      expect(has, f.id).toBe(f.in_digest);
    }
    const nettles = all.events.find((e) => e.id === 'pick-nettles')!;
    expect(nettles.category).toBe('foraging');
    expect(nettles.window).toEqual({ start: '03-15', end: '05-15' });
  });

  it('warn about the horse chestnut on the sweet chestnut card', () => {
    const c = bundle.foraging.find((f) => f.id === 'sweet-chestnuts')!;
    expect(c.lookalikes.map((l) => l.latin)).toContain('Aesculus hippocastanum');
  });

  it('have every name in all three languages', () => {
    for (const e of bundle.events) for (const l of LANGS) expect(e.name[l]).not.toBe('');
    for (const t of bundle.trees) for (const l of LANGS) expect(t.name[l]).not.toBe('');
  });

  it('link every tree to English Wikipedia and iNaturalist', () => {
    expect(bundle.trees).toHaveLength(16);
    for (const t of bundle.trees) {
      expect(t.wiki).toMatch(/^https:\/\/en\.wikipedia\.org\/wiki\//);
      expect(t.taxon_id).toBeGreaterThan(0);
    }
  });

  it('marks the yew as toxic', () => {
    expect(bundle.trees.find((t) => t.id === 'taxus-baccata')?.toxic).toBe(true);
  });

  it('keeps the Wanderer set at four places', () => {
    const set = bundle.painters.filter((p) => p.set === 'wanderer');
    expect(set.map((p) => p.place_id).sort()).toEqual([
      'gamrig',
      'kaiserkrone',
      'ruzovsky-vrch',
      'zirkelstein',
    ]);
  });

  it('puts look-alikes on the wild garlic card', () => {
    const g = bundle.foraging.find((f) => f.id === 'wild-garlic');
    expect(g?.lookalikes.length).toBe(3);
    expect(g?.lookalikes.every((l) => l.toxicity !== 'harmful')).toBe(true);
  });

  it('never claims feeding at unconfirmed parks', () => {
    const text = JSON.stringify(bundle);
    for (const town of ['Bischofswerda', 'Zittau', 'Hoyerswerda']) expect(text).not.toContain(town);
  });

  it('has no aurora features (the Perseids are the only sky event)', () => {
    const text = JSON.stringify(bundle).toLowerCase();
    for (const word of ['aurora', 'kp index', 'polarlicht']) expect(text).not.toContain(word);
  });
});

describe('schema rules', () => {
  const base = {
    id: 'x',
    name: { en: 'x', de: 'x', tr: 'x' },
    category: 'animal',
    window: { start: '03-01', end: '04-30' },
    sources: ['general'],
  };
  it('requires google_from for date_unknown', () => {
    expect(Event.safeParse({ ...base, confidence: 'date_unknown' }).success).toBe(false);
    expect(
      Event.safeParse({ ...base, confidence: 'date_unknown', google_from: '2027-03' }).success,
    ).toBe(true);
  });
  it('requires a URL for sourced items', () => {
    expect(Event.safeParse({ ...base, confidence: 'sourced' }).success).toBe(false);
  });
  it('rejects bad dates', () => {
    expect(
      Event.safeParse({ ...base, confidence: 'general', window: { start: '13-01', end: '04-30' } })
        .success,
    ).toBe(false);
  });
  it('rejects a missing language', () => {
    expect(
      Event.safeParse({ ...base, confidence: 'general', name: { en: 'x', de: 'x' } }).success,
    ).toBe(false);
  });
});

describe('calibration', () => {
  const win = { start: '02-20', end: '04-10' };
  const c = (id: number) => ({
    taxon_id: id,
    observations: 500,
    used: true,
    weekly: [],
    window: win,
  });
  it('only replaces general windows, per event', () => {
    const toad = bundle.events.find((e) => e.id === 'toad-migration')!;
    const flower = bundle.events.find((e) => e.id === 'elder-flower')!;
    const b = applyCalibration(bundle, { 'toad-migration': c(1), baerlauch: c(56152) });
    expect(b.events.find((e) => e.id === 'toad-migration')!.window).toEqual(toad.window);
    expect(b.events.find((e) => e.id === 'baerlauch')!.window).toEqual(win);
    expect(b.events.find((e) => e.id === 'elder-flower')!.window).toEqual(flower.window);
  });

  it('keeps cranes on the hand-written window', () => {
    const spring = bundle.events.find((e) => e.id === 'cranes-spring')!;
    const b = applyCalibration(bundle, { 'cranes-spring': c(41) });
    expect(b.events.find((e) => e.id === 'cranes-spring')!.window).toEqual(spring.window);
  });

  it('skips events marked calibrate: false', () => {
    const larch = bundle.events.find((e) => e.id === 'larch-gold')!;
    const b = applyCalibration(bundle, { 'larch-gold': c(59747) });
    expect(b.events.find((e) => e.id === 'larch-gold')!.window).toEqual(larch.window);
  });
});
