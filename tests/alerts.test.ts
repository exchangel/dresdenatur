import { describe, expect, it } from 'vitest';
import { fireflyFixture, hourly } from './fixtures/weather';
import { fireflyNight, firstFrost, frogNight, runAlerts, seaOfClouds } from '../src/lib/alerts';

describe('sea of clouds', () => {
  const foggy = { rh: 98, low: 90, mid: 5, high: 5, wind: 1, t: 2, t925: 6 };

  it('is likely with an inversion, wet valley air and clear sky above', () => {
    const v = hourly('2026-12-09', 2, () => foggy);
    const s = hourly('2026-12-09', 2, () => ({ ...foggy, t: 5 }));
    const a = seaOfClouds(v, s, '2026-12-09');
    expect(a?.level).toBe('likely');
    expect(a?.values.hours).toBe(5);
  });

  it('is only possible when one morning hour qualifies', () => {
    const v = hourly('2026-12-09', 2, (_d, h) => (h === 6 ? foggy : { ...foggy, rh: 80 }));
    const a = seaOfClouds(v, v, '2026-12-09');
    expect(a?.level).toBe('possible');
  });

  it('needs the inversion', () => {
    const v = hourly('2026-12-09', 2, () => ({ ...foggy, t925: 1 }));
    const s = hourly('2026-12-09', 2, () => ({ ...foggy, t: 1 }));
    expect(seaOfClouds(v, s, '2026-12-09')).toBeNull();
  });

  it('is off with high cloud or wind', () => {
    const v1 = hourly('2026-12-09', 2, () => ({ ...foggy, high: 60 }));
    const v2 = hourly('2026-12-09', 2, () => ({ ...foggy, wind: 6 }));
    expect(seaOfClouds(v1, v1, '2026-12-09')).toBeNull();
    expect(seaOfClouds(v2, v2, '2026-12-09')).toBeNull();
  });
});

describe('toad night', () => {
  it('fires on mild rainy evenings in spring', () => {
    const h = hourly('2027-03-15', 1, () => ({ t: 8, rain: 0.4, prob: 80 }));
    expect(frogNight(h, '2027-03-15')?.level).toBe('likely');
  });
  it('is possible with mild air and a rain chance', () => {
    const h = hourly('2027-03-15', 1, () => ({ t: 8, rain: 0, prob: 50 }));
    expect(frogNight(h, '2027-03-15')?.level).toBe('possible');
  });
  it('stays quiet when cold or out of season', () => {
    expect(
      frogNight(
        hourly('2027-03-15', 1, () => ({ t: 3, rain: 2 })),
        '2027-03-15',
      ),
    ).toBeNull();
    expect(
      frogNight(
        hourly('2027-06-15', 1, () => ({ t: 12, rain: 2 })),
        '2027-06-15',
      ),
    ).toBeNull();
  });
});

describe('first frost', () => {
  it('fires on the first night below zero after September', () => {
    const h = hourly('2027-10-20', 2, (d, hr) => ({
      t: d === '2027-10-21' && hr === 6 ? -1.5 : 4,
    }));
    expect(firstFrost(h, '2027-10-20', false)?.values.min).toBe(-1.5);
    expect(firstFrost(h, '2027-10-20', true)).toBeNull();
  });
  it('ignores spring frost', () => {
    const h = hourly('2027-04-02', 2, () => ({ t: -3 }));
    expect(firstFrost(h, '2027-04-02', false)).toBeNull();
  });
});

describe('firefly night', () => {
  it('fires on warm still dry nights in the window', () => {
    const a = fireflyNight(fireflyFixture('2027-06-22'), '2027-06-22');
    expect(a).not.toBeNull();
    expect(['likely', 'possible']).toContain(a?.level);
  });
  it('is likely on a dark night', () => {
    expect(fireflyNight(fireflyFixture('2027-06-30'), '2027-06-30')?.level).toBe('likely');
  });
  it('drops bright-moon nights to possible', () => {
    // Full moon on 2027-06-19 (the internal moon check is the only difference here).
    expect(fireflyNight(fireflyFixture('2027-06-19'), '2027-06-19')?.level).toBe('possible');
  });
  it('needs warmth and calm', () => {
    const cold = hourly('2027-06-22', 1, () => ({ t: 11 }));
    const windy = hourly('2027-06-22', 1, () => ({ t: 18, wind: 4 }));
    expect(fireflyNight(cold, '2027-06-22')).toBeNull();
    expect(fireflyNight(windy, '2027-06-22')).toBeNull();
    expect(fireflyNight(fireflyFixture('2027-08-01'), '2027-08-01')).toBeNull();
  });
});

describe('runAlerts', () => {
  it('collects every model', () => {
    const h = hourly('2027-03-15', 2, () => ({ t: 8, rain: 0.5 }));
    const out = runAlerts(
      { valley: h, summit: h, dresden: h, firstFrostSent: false },
      '2027-03-15',
    );
    expect(out.map((a) => a.type)).toEqual(['frog_night']);
  });
});
