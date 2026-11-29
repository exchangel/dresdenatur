import { describe, expect, it } from 'vitest';
import {
  berlinToday,
  buildDigest,
  isBerlinHour,
  inBerlinWindow,
  isEmpty,
  isoWeekKey,
  nextWeek,
} from '../src/lib/digest';
import type { Foraging } from '../src/lib/schema';
import { makeBundle, makeEvent } from './helpers';

const l = (s: string) => ({ en: s, de: s, tr: s });

describe('digest week', () => {
  it('covers Monday to Sunday after a Friday', () => {
    expect(nextWeek('2026-12-04')).toEqual({ start: '2026-12-07', end: '2026-12-13' });
    expect(nextWeek('2027-12-31')).toEqual({ start: '2028-01-03', end: '2028-01-09' });
  });
});

describe('digest content', () => {
  const toads = makeEvent({ id: 'toads', window: { start: '03-01', end: '04-30' } });
  const birds = makeEvent({
    id: 'birds',
    window: { start: '01-08', end: '01-10' },
    fixed_dates: ['2027-01-08', '2027-01-09', '2027-01-10'],
    confidence: 'sourced',
    sources: ['https://www.nabu.de/'],
  });
  const koala = makeEvent({
    id: 'koala',
    window: { start: '01-01', end: '12-31' },
    recurrence: { weekdays: [3, 7], time: '11:00' },
  });
  const fest = makeEvent({
    id: 'fest',
    window: { start: '04-01', end: '04-30' },
    confidence: 'date_unknown',
    google_from: '2027-03',
  });
  const wildGarlic: Foraging = {
    id: 'wild-garlic',
    name: l('Wild garlic'),
    latin: 'Allium ursinum',
    taxon_id: 56152,
    wiki: null,
    window: { start: '03-15', end: '05-05' },
    confidence: 'general',
    lookalikes: [],
    look: null,
    where: null,
    photos: [],
    safety: null,
    rules: [],
    search_names: ['Farm A'],
    in_digest: true,
    sources: ['general'],
  };
  const bundle = makeBundle({ events: [toads, birds, koala, fest], foraging: [wildGarlic] });

  it('lists starts and ends in the coming week', () => {
    const d = buildDigest(bundle, '2027-02-26'); // week of Mar 1
    expect(d.events.map((x) => [x.event.id, x.change])).toEqual([['toads', 'starts']]);
    const end = buildDigest(bundle, '2027-04-23'); // week of Apr 26
    expect(end.events.map((x) => [x.event.id, x.change])).toEqual([['toads', 'ends']]);
  });

  it('shows short fixed-date events once', () => {
    const d = buildDigest(bundle, '2027-01-01'); // week of Jan 4-10
    expect(d.events.map((x) => [x.event.id, x.change, x.date])).toEqual([
      ['birds', 'on', '2027-01-08'],
    ]);
  });

  it('leaves out all-year events', () => {
    const d = buildDigest(bundle, '2027-06-04');
    expect(d.events.find((x) => x.event.id === 'koala')).toBeUndefined();
  });

  it('includes foraging starts with names to search', () => {
    const d = buildDigest(bundle, '2027-03-12'); // week of Mar 15
    expect(d.foraging.map((f) => f.item.search_names)).toEqual([['Farm A']]);
  });

  it('asks to check the date once google_from is reached', () => {
    expect(buildDigest(bundle, '2027-02-19').checkDate).toEqual([]);
    expect(buildDigest(bundle, '2027-02-26').checkDate.map((e) => e.id)).toEqual(['fest']);
    expect(buildDigest(bundle, '2027-04-16').checkDate.map((e) => e.id)).toEqual(['fest']);
    expect(buildDigest(bundle, '2027-05-07').checkDate).toEqual([]);
  });

  it('can be empty', () => {
    expect(isEmpty(buildDigest(makeBundle(), '2027-06-04'))).toBe(true);
  });

  it('keeps weather alerts inside the week', () => {
    const d = buildDigest(makeBundle(), '2027-03-12', [
      { type: 'frog_night', date: '2027-03-16', level: 'likely', values: {} },
      { type: 'frog_night', date: '2027-03-25', level: 'likely', values: {} },
    ]);
    expect(d.weather).toHaveLength(1);
  });

  it('keeps Sunday sea of clouds and only the first frost', () => {
    const d = buildDigest(makeBundle(), '2027-10-15', [
      { type: 'sea_of_clouds', date: '2027-10-17', level: 'possible', values: {} },
      { type: 'first_frost', date: '2027-10-17', level: 'likely', values: {} },
      { type: 'first_frost', date: '2027-10-19', level: 'likely', values: {} },
      { type: 'first_frost', date: '2027-10-20', level: 'likely', values: {} },
    ]);
    expect(d.weather.map((w) => [w.type, w.date])).toEqual([
      ['sea_of_clouds', '2027-10-17'],
      ['first_frost', '2027-10-19'],
    ]);
  });
});

describe('Berlin time', () => {
  it('sends at 17:00 UTC in winter', () => {
    expect(isBerlinHour(new Date('2026-12-04T17:00:00Z'), 18)).toBe(true);
    expect(isBerlinHour(new Date('2026-12-04T16:00:00Z'), 18)).toBe(false);
  });
  it('sends at 16:00 UTC in summer', () => {
    expect(isBerlinHour(new Date('2027-07-02T16:00:00Z'), 18)).toBe(true);
    expect(isBerlinHour(new Date('2027-07-02T17:00:00Z'), 18)).toBe(false);
  });
  it('handles the switch weekends', () => {
    // Clocks go forward on 2027-03-28 and back on 2027-10-31.
    expect(isBerlinHour(new Date('2027-03-26T17:00:00Z'), 18)).toBe(true);
    expect(isBerlinHour(new Date('2027-04-02T16:00:00Z'), 18)).toBe(true);
    expect(isBerlinHour(new Date('2027-10-29T16:00:00Z'), 18)).toBe(true);
    expect(isBerlinHour(new Date('2027-11-05T17:00:00Z'), 18)).toBe(true);
  });

  it('accepts a late run inside the evening window', () => {
    // Friday 4 Dec 2026, winter time: 21:40 UTC is 22:40 in Berlin.
    expect(inBerlinWindow(new Date('2026-12-04T21:40:00Z'), 18, 23, 5)).toBe(true);
    expect(inBerlinWindow(new Date('2026-12-04T16:40:00Z'), 18, 23, 5)).toBe(false);
    // Saturday just after midnight in Berlin is no longer Friday.
    expect(inBerlinWindow(new Date('2026-12-04T23:10:00Z'), 18, 23, 5)).toBe(false);
    // Summer: 20:50 UTC is 22:50 in Berlin, still inside 18-22 for the alerts.
    expect(inBerlinWindow(new Date('2027-07-02T20:50:00Z'), 18, 22)).toBe(true);
    expect(inBerlinWindow(new Date('2027-07-02T21:10:00Z'), 18, 22)).toBe(false);
  });
  it('knows the Berlin date near midnight', () => {
    expect(berlinToday(new Date('2026-12-31T23:30:00Z'))).toBe('2027-01-01');
  });
  it('has stable week keys', () => {
    expect(isoWeekKey('2027-01-01')).toBe('2026-W53');
    expect(isoWeekKey('2026-12-04')).toBe('2026-W49');
  });
});
