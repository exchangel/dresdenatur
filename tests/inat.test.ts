import { describe, expect, it } from 'vitest';
import {
  calibrate,
  centralWindow,
  normalise,
  weekOf,
  weeksAround,
  weekToMMDD,
} from '../src/lib/inat';

describe('iNaturalist normalisation', () => {
  it('divides by all observations in the same week', () => {
    const n = normalise({ '1': 10, '2': 10 }, { '1': 100, '2': 1000 });
    expect(n[0]).toBe(0.1);
    expect(n[1]).toBe(0.01);
    expect(n).toHaveLength(53);
    expect(n[5]).toBe(0);
  });

  it('removes an effort spike', () => {
    // Week 18 has five times the observers (a bioblitz); the species share stays the same.
    const species: Record<string, number> = {};
    const all: Record<string, number> = {};
    for (let w = 1; w <= 53; w++) {
      all[w] = w === 18 ? 5000 : 1000;
      species[w] = w >= 10 && w <= 20 ? (w === 18 ? 250 : 50) : 0;
    }
    const win = centralWindow(normalise(species, all), 0.8);
    expect(win!.startWeek).toBeGreaterThanOrEqual(10);
    expect(win!.endWeek).toBeLessThanOrEqual(20);
    expect(win!.endWeek - win!.startWeek + 1).toBe(9);
  });

  it('finds a window across the new year', () => {
    const norm = new Array(53).fill(0);
    for (const w of [50, 51, 52, 53, 1, 2, 3]) norm[w - 1] = 1;
    const win = centralWindow(norm, 0.99);
    expect(win).toEqual({ startWeek: 50, endWeek: 3 });
  });

  it('maps weeks to dates', () => {
    expect(weekToMMDD(1, 'start')).toBe('01-04');
    expect(weekToMMDD(10, 'end')).toBe('03-14');
  });

  it('keeps the hand-written window when there is too little data', () => {
    const c = calibrate(1, { '10': 5 }, { '10': 100 });
    expect(c.used).toBe(false);
    expect(c.window).toBeNull();
  });

  it('calibrates with enough data', () => {
    const species: Record<string, number> = {};
    const all: Record<string, number> = {};
    for (let w = 1; w <= 53; w++) {
      all[w] = 100;
      species[w] = w >= 9 && w <= 16 ? 10 : 0;
    }
    const c = calibrate(1, species, all);
    expect(c.used).toBe(true);
    expect(c.window!.start >= '02-22').toBe(true);
    expect(c.window!.end <= '04-25').toBe(true);
  });

  it('keeps two seasons apart', () => {
    // A bird that passes in spring (weeks 8-12) and autumn (weeks 40-46).
    const species: Record<string, number> = {};
    const all: Record<string, number> = {};
    for (let w = 1; w <= 53; w++) {
      all[w] = 100;
      species[w] = (w >= 8 && w <= 12) || (w >= 40 && w <= 46) ? 20 : 0;
    }
    const spring = calibrate(41, species, all, { start: '02-01', end: '03-31' });
    const autumn = calibrate(41, species, all, { start: '10-01', end: '11-30' });
    expect(spring.window!.end < '04-15').toBe(true);
    expect(autumn.window!.start > '09-01').toBe(true);
  });

  it('builds the week mask around a window', () => {
    expect(weekOf('01-04')).toBe(1);
    const w = weeksAround({ start: '12-20', end: '01-10' }, 1);
    expect(w.has(52) && w.has(1) && w.has(2)).toBe(true);
    expect(w.has(10)).toBe(false);
  });
});
