import { describe, expect, it } from 'vitest';
import { rank, weatherScore } from '../src/lib/score';
import { makeBundle, makeEvent, makePlace } from './helpers';

const weights = { window: 3, nature: 2, weather: 2, beauty: 1 };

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
  const bastei = makePlace({ id: 'bastei', beauty: 5 });
  const polenztal = makePlace({ id: 'polenztal', beauty: 2 });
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
      beauty: {},
      weather: {},
    });
    expect(rows[0].id).toBe('maerzenbecher');
    expect(rows[0].place?.id).toBe('polenztal');
    expect(rows.find((r) => r.id === 'polenztal')).toBeUndefined();
    expect(rows[1].id).toBe('bastei');
  });

  it('falls back to beauty when nothing is active', () => {
    const rows = rank({
      bundle: makeBundle({ events: [flowers], places: [bastei, polenztal] }),
      date: '2027-07-20',
      weights,
      beauty: {},
      weather: {},
    });
    expect(rows.map((r) => r.id)).toEqual(['bastei', 'polenztal']);
  });

  it('uses the owner rating over the data file', () => {
    const rows = rank({
      bundle: makeBundle({ places: [bastei, polenztal] }),
      date: '2027-07-20',
      weights,
      beauty: { polenztal: 5, bastei: 1 },
      weather: {},
    });
    expect(rows[0].id).toBe('polenztal');
  });

  it('shows each factor and marks the last week', () => {
    const rows = rank({
      bundle: makeBundle({ events: [flowers], places: [polenztal] }),
      date: '2027-04-28',
      weights,
      beauty: {},
      weather: { polenztal: { precipSum: 0, precipProb: 0, tMax: 15, windMax: 2 } },
    });
    expect(rows[0].lastChance).toBe(true);
    expect(rows[0].factors.map((f) => f.key)).toEqual(['window', 'nature', 'weather', 'beauty']);
    expect(rows[0].factors.find((f) => f.key === 'weather')?.value).toBe(1);
  });

  it('changes order when weights change', () => {
    const rows = rank({
      bundle: makeBundle({ events: [flowers], places: [bastei, polenztal] }),
      date: '2027-03-20',
      weights: { window: 0, nature: 0, weather: 0, beauty: 1 },
      beauty: {},
      weather: {},
    });
    expect(rows[0].id).toBe('bastei');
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
      beauty: {},
      weather: {},
    });
    expect(rows[0].id).toBe('maerzenbecher');
    expect(rows.find((r) => r.id === 'zoo')!.factors[0].value).toBe(0.25);
  });

  it('skips hidden rows', () => {
    const rows = rank({
      bundle: makeBundle({ places: [bastei, polenztal] }),
      date: '2027-07-20',
      weights,
      beauty: {},
      weather: {},
      hidden: new Set(['bastei']),
    });
    expect(rows.map((r) => r.id)).toEqual(['polenztal']);
  });
});
