import { describe, expect, it } from 'vitest';
import {
  activeRange,
  addDays,
  eventRanges,
  isAllYear,
  mondayOf,
  occurrencesBetween,
  weekday,
  windowContains,
  windowScore,
} from '../src/lib/season';
import { makeEvent } from './helpers';

const wp = { edgeDays: 7, edgeFloor: 0.5, lastChanceDays: 7, lastChanceBonus: 0.3 };

describe('windows', () => {
  it('handles a window inside one year', () => {
    const w = { start: '03-01', end: '04-30' };
    expect(windowContains(w, '2027-03-01')).toEqual({ start: '2027-03-01', end: '2027-04-30' });
    expect(windowContains(w, '2027-04-30')).not.toBeNull();
    expect(windowContains(w, '2027-05-01')).toBeNull();
    expect(windowContains(w, '2027-02-28')).toBeNull();
  });

  it('handles windows across the new year', () => {
    const w = { start: '12-01', end: '02-28' };
    expect(windowContains(w, '2026-12-15')).toEqual({ start: '2026-12-01', end: '2027-02-28' });
    expect(windowContains(w, '2027-01-10')).toEqual({ start: '2026-12-01', end: '2027-02-28' });
    expect(windowContains(w, '2027-03-01')).toBeNull();
    expect(windowContains(w, '2027-11-30')).toBeNull();
  });

  it('keeps Feb 29 sensible in non-leap years', () => {
    const w = { start: '12-01', end: '02-29' };
    expect(windowContains(w, '2027-02-28')?.end).toBe('2027-02-28');
    expect(windowContains(w, '2028-02-29')?.end).toBe('2028-02-29');
  });

  it('lists occurrences across a range', () => {
    const r = occurrencesBetween({ start: '12-01', end: '02-28' }, '2026-11-01', '2027-12-31');
    expect(r.map((x) => x.start)).toEqual(['2026-12-01', '2027-12-01']);
  });

  it('detects all-year windows', () => {
    expect(isAllYear({ start: '01-01', end: '12-31' })).toBe(true);
    expect(isAllYear({ start: '03-01', end: '04-30' })).toBe(false);
  });

  it('prefers fixed dates in their year', () => {
    const e = makeEvent({
      window: { start: '01-05', end: '01-12' },
      fixed_dates: ['2027-01-08', '2027-01-09', '2027-01-10'],
    });
    expect(activeRange(e, '2027-01-07')).toBeNull();
    expect(activeRange(e, '2027-01-09')).toEqual({ start: '2027-01-08', end: '2027-01-10' });
    expect(activeRange(e, '2028-01-06')).not.toBeNull();
    expect(eventRanges(e, '2027-01-01', '2027-01-31')).toHaveLength(1);
  });

  it('respects weekday recurrence', () => {
    const e = makeEvent({
      window: { start: '01-01', end: '12-31' },
      recurrence: { weekdays: [3, 7], time: '11:00' },
    });
    expect(weekday('2026-12-02')).toBe(3);
    expect(activeRange(e, '2026-12-02')).not.toBeNull();
    expect(activeRange(e, '2026-12-03')).toBeNull();
    expect(activeRange(e, '2026-12-06')).not.toBeNull();
  });

  it('finds the monday of a week', () => {
    expect(mondayOf('2026-12-04')).toBe('2026-11-30');
    expect(mondayOf('2026-11-30')).toBe('2026-11-30');
    expect(mondayOf('2027-01-03')).toBe('2026-12-28');
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01');
  });
});

describe('window score', () => {
  const r = { start: '2027-03-01', end: '2027-04-30' };
  it('is 1 in the middle', () => {
    expect(windowScore(r, '2027-03-31', wp)).toMatchObject({ value: 1, lastChance: false });
  });
  it('slopes toward the edges', () => {
    const first = windowScore(r, '2027-03-01', wp).value;
    const fourth = windowScore(r, '2027-03-04', wp).value;
    expect(first).toBe(0.5);
    expect(fourth).toBeGreaterThan(first);
    expect(fourth).toBeLessThan(1);
  });
  it('adds a last-chance bonus in the final week', () => {
    const s = windowScore(r, '2027-04-27', wp);
    expect(s.lastChance).toBe(true);
    expect(s.daysLeft).toBe(3);
    expect(s.value).toBeCloseTo(0.5 + 0.5 * (3 / 7) + 0.3);
  });
  it('is 0 outside', () => {
    expect(windowScore(r, '2027-05-01', wp).value).toBe(0);
    expect(windowScore(null, '2027-05-01', wp).value).toBe(0);
  });
  it('does not flag short events as last chance', () => {
    const s = windowScore({ start: '2027-01-08', end: '2027-01-10' }, '2027-01-09', wp);
    expect(s.lastChance).toBe(false);
    expect(s.value).toBe(1);
  });
});
