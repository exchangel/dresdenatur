import { describe, expect, it } from 'vitest';
import { popularityScores, rank, weatherScore } from '../src/lib/score';
import { makeBundle, makeEvent, makePlace } from './helpers';

const weights = { window: 3, nature: 2, weather: 2, popularity: 1 };

describe('weather score', () => {
  it('likes dry mild days', () => {
    expect(weatherScore({ precipSum: 0, precipProb: 0, tMax: 18, windMax: 3 })).toBe(1);
  });
  it('drops with rain, cold and wind', () => {
    const wet = weatherScore({ precipSum: 10, precipProb: 100, tMax: 18, windMax: 3 });
    const cold = weatherScore({ precipSum: 0, precipProb: 0, tMax: -5, windMax: 3 });
    const windy = weatherScore({ precipSum: 0, precipProb: 0, tMax: 18, windMax: 14 });
    expect(wet).toBe(0);
    expect(cold).toBeLessThan(0.5);
    expect(windy).toBeLessThan(0.5);
  });
});

describe('ranking', () => {
  const bastei = makePlace({ id: 'bastei' });
  const polenztal = makePlace({ id: 'polenztal' });
  const flowers = makeEvent({
    id: 'maerzenbecher',
    category: 'plant',
    window: { start: '03-01', end: '04-30' },
    place_ids: ['polenztal'],
  });

  it('puts an active event above a pretty place with nothing on', () => {
    const rows = rank({
      bundle: makeBundle({ events: [flowers], places: [bastei, polenztal] }),
      date: '2027-03-20',
      weights,
      popularity: { bastei: 1, polenztal: 0.2 },
      weather: {},
    });
    expect(rows[0].id).toBe('maerzenbecher');
    expect(rows[0].place?.id).toBe('polenztal');
    expect(rows.map((r) => r.id)).toEqual(['maerzenbecher']);
  });

  it('leaves places with nothing on out of the week', () => {
    const rows = rank({
      bundle: makeBundle({ events: [flowers], places: [bastei, polenztal] }),
      date: '2027-07-20',
      weights,
      popularity: { bastei: 1, polenztal: 0.2 },
      weather: {},
    });
    expect(rows).toEqual([]);
  });

  it('weighs popularity', () => {
    const atBastei = makeEvent({ ...flowers, id: 'at-bastei', place_ids: ['bastei'] });
    const rows = rank({
      bundle: makeBundle({ events: [flowers, atBastei], places: [bastei, polenztal] }),
      date: '2027-03-20',
      weights,
      popularity: { polenztal: 1, bastei: 0 },
      weather: {},
    });
    expect(rows[0].id).toBe('maerzenbecher');
  });

  it('shows each factor and marks the last week', () => {
    const rows = rank({
      bundle: makeBundle({ events: [flowers], places: [polenztal] }),
      date: '2027-04-28',
      weights,
      popularity: { bastei: 1, polenztal: 0.2 },
      weather: { polenztal: { precipSum: 0, precipProb: 0, tMax: 15, windMax: 2 } },
    });
    expect(rows[0].lastChance).toBe(true);
    expect(rows[0].factors.map((f) => f.key)).toEqual([
      'window',
      'nature',
      'weather',
      'popularity',
    ]);
    expect(rows[0].factors.find((f) => f.key === 'weather')?.value).toBe(1);
  });

  it('changes order when weights change', () => {
    const later = makeEvent({
      ...flowers,
      id: 'later',
      window: { start: '03-15', end: '06-30' },
      place_ids: ['bastei'],
    });
    const input = {
      bundle: makeBundle({ events: [flowers, later], places: [bastei, polenztal] }),
      date: '2027-04-25',
      popularity: { bastei: 1, polenztal: 0.2 },
      weather: {},
    };
    expect(
      rank({ ...input, weights: { window: 1, nature: 0, weather: 0, popularity: 0 } })[0].id,
    ).toBe('maerzenbecher');
    expect(
      rank({ ...input, weights: { window: 0, nature: 0, weather: 0, popularity: 1 } })[0].id,
    ).toBe('later');
  });

  it('counts all-year events as less time-critical', () => {
    const zoo = makeEvent({
      id: 'zoo',
      window: { start: '01-01', end: '12-31' },
      place_ids: ['bastei'],
    });
    const rows = rank({
      bundle: makeBundle({ events: [zoo, flowers], places: [bastei, polenztal] }),
      date: '2027-03-20',
      weights,
      popularity: { bastei: 1, polenztal: 0.2 },
      weather: {},
    });
    expect(rows[0].id).toBe('maerzenbecher');
    expect(rows.find((r) => r.id === 'zoo')!.factors[0].value).toBe(0.25);
  });

  it('skips hidden rows', () => {
    const rows = rank({
      bundle: makeBundle({ events: [flowers], places: [bastei, polenztal] }),
      date: '2027-03-20',
      weights,
      popularity: { bastei: 1, polenztal: 0.2 },
      weather: {},
      hidden: new Set(['maerzenbecher']),
    });
    expect(rows).toEqual([]);
  });

  it('skips a closed place and marks an event whose only place is closed', () => {
    const tharandt = makePlace({
      id: 'tharandt',
      open: [{ window: { start: '04-01', end: '10-31' }, weekdays: null, hours: null, note: null }],
    });
    const park = makePlace({ id: 'park' });
    const trees = makeEvent({
      id: 'winter-trees',
      window: { start: '12-01', end: '02-28' },
      place_ids: ['tharandt', 'park'],
    });
    const only = makeEvent({ ...trees, id: 'only-tharandt', place_ids: ['tharandt'] });
    const rows = rank({
      bundle: makeBundle({ events: [trees, only], places: [tharandt, park] }),
      date: '2026-12-13',
      weights,
      popularity: { tharandt: 1, park: 0 },
      weather: {},
    });
    expect(rows[0].id).toBe('winter-trees');
    expect(rows[0].place?.id).toBe('park');
    expect(rows[1].id).toBe('only-tharandt');
    expect(rows[1].closed?.open).toBe(false);
    expect(rows[1].score).toBe(0);
  });
});

describe('popularity', () => {
  it('maps page views onto 0..1 on a log scale', () => {
    const p = popularityScores({ bastei: 1_000_000, gamrig: 1000, none: 0, mid: 31623 });
    expect(p.bastei).toBe(1);
    expect(p.gamrig).toBe(0);
    expect(p.mid).toBeCloseTo(0.5, 2);
    expect(p.none).toBeUndefined();
  });
});
