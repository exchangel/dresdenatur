import { describe, expect, it } from 'vitest';
import { nextSunday, rankPlaces } from '../src/lib/sunday';
import { nextOpen, placeOpenOn } from '../src/lib/season';
import { makeBundle, makeEvent, makePlace } from './helpers';

const l = (s: string) => ({ en: s, de: s, tr: s });
const always = { weekdays: null, hours: null, note: null };

describe('opening', () => {
  const tharandt = makePlace({
    open: [{ window: { start: '04-01', end: '10-31' }, ...always }],
  });
  const prebischtor = makePlace({
    open: [
      { window: { start: '04-01', end: '10-31' }, ...always },
      { window: { start: '11-01', end: '03-31' }, weekdays: [5, 6, 7], hours: '10-16', note: null },
    ],
  });

  it('knows seasonal gardens are shut in winter', () => {
    expect(placeOpenOn(tharandt, '2026-12-13').open).toBe(false);
    expect(placeOpenOn(tharandt, '2027-04-01').open).toBe(true);
    expect(nextOpen(tharandt, '2026-12-13')).toBe('2027-04-01');
  });

  it('knows winter weekdays', () => {
    expect(placeOpenOn(prebischtor, '2026-12-13').open).toBe(true); // Sunday
    expect(placeOpenOn(prebischtor, '2026-12-14').open).toBe(false); // Monday
    expect(placeOpenOn(prebischtor, '2026-12-13').period?.hours).toBe('10-16');
  });

  it('follows closing notes until their end date', () => {
    const p = makePlace({
      status: {
        checked: '2026-12-09',
        notes: [{ text: l('Path closed'), closes: true, until: '2026-12-20' }],
        sources: ['general'],
      },
    });
    expect(placeOpenOn(p, '2026-12-13').open).toBe(false);
    expect(placeOpenOn(p, '2026-12-21').open).toBe(true);
  });
});

describe('sunday suggestions', () => {
  const bastei = makePlace({ id: 'bastei' });
  const polenztal = makePlace({ id: 'polenztal' });
  const gamrig = makePlace({ id: 'gamrig' });
  const tharandt = makePlace({
    id: 'tharandt',
    open: [{ window: { start: '04-01', end: '10-31' }, ...always }],
  });
  const snowflakes = makeEvent({
    id: 'maerzenbecher',
    window: { start: '03-01', end: '04-30' },
    place_ids: ['polenztal'],
  });
  const fog = makeEvent({
    id: 'sea-of-fog',
    window: { start: '09-15', end: '03-31' },
    place_ids: ['gamrig'],
    alert: 'sea_of_clouds',
  });
  const bundle = makeBundle({
    events: [snowflakes, fog],
    places: [bastei, polenztal, gamrig, tharandt],
  });
  const popularity = { bastei: 1, polenztal: 0.5, gamrig: 0.2, tharandt: 0.9 };
  const base = { bundle, popularity, weather: {}, visited: new Set<string>() };

  it('finds the coming Sunday', () => {
    expect(nextSunday('2026-12-09')).toBe('2026-12-13');
    expect(nextSunday('2026-12-13')).toBe('2026-12-13');
  });

  it('puts a place in season first and a place out of season below the popular ones', () => {
    const spring = rankPlaces({ ...base, date: '2027-03-21' });
    expect(spring[0].place.id).toBe('polenztal');
    const winter = rankPlaces({ ...base, date: '2026-12-13' });
    expect(winter[0].place.id).toBe('bastei');
    expect(winter.findIndex((p) => p.place.id === 'polenztal')).toBeGreaterThan(0);
    expect(winter.find((p) => p.place.id === 'polenztal')!.waiting.map((e) => e.id)).toEqual([
      'maerzenbecher',
    ]);
  });

  it('counts weather-made events only when the model says yes, and never as a penalty', () => {
    const quiet = rankPlaces({ ...base, date: '2026-12-13' });
    const gamrigQuiet = quiet.find((p) => p.place.id === 'gamrig')!;
    expect(gamrigQuiet.active).toEqual([]);
    expect(gamrigQuiet.waiting).toEqual([]);
    const foggy = rankPlaces({ ...base, date: '2026-12-13', alerts: ['sea_of_clouds'] });
    expect(foggy.find((p) => p.place.id === 'gamrig')!.active.map((e) => e.id)).toEqual([
      'sea-of-fog',
    ]);
  });

  it('sends closed places to the end', () => {
    const winter = rankPlaces({ ...base, date: '2026-12-13' });
    expect(winter.at(-1)!.place.id).toBe('tharandt');
    expect(winter.at(-1)!.open.open).toBe(false);
  });

  it('marks visited places and lowers places with a severe warning', () => {
    const r = rankPlaces({
      ...base,
      date: '2026-12-13',
      visited: new Set(['bastei']),
      warnings: { bastei: 'severe' },
    });
    const b = r.find((p) => p.place.id === 'bastei')!;
    expect(b.visited).toBe(true);
    expect(b.warning).toBe('severe');
    expect(r[0].place.id).not.toBe('bastei');
  });

  it('counts a vague season of several months less than a dated thing', () => {
    const vague = makeEvent({
      id: 'winter-tree-id',
      window: { start: '12-01', end: '02-28' },
      place_ids: ['gamrig'],
    });
    const dated = makeEvent({
      id: 'market',
      window: { start: '12-13', end: '12-13' },
      fixed_dates: ['2026-12-13'],
      place_ids: ['polenztal'],
    });
    const b = makeBundle({ events: [vague, dated], places: [polenztal, gamrig] });
    const r = rankPlaces({ ...base, bundle: b, popularity: {}, date: '2026-12-13' });
    const season = (id: string) => r.find((p) => p.place.id === id)!.factors[0].value;
    expect(season('polenztal')).toBe(1);
    expect(season('gamrig')).toBeLessThan(1);
    expect(r[0].place.id).toBe('polenztal');
  });
});
