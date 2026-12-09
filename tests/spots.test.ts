import { describe, expect, it } from 'vitest';
import { cluster } from '../jobs/inat-spots';
import { photoPath } from '../src/lib/schema';

const obs = (location: string, observed_on: string, obscured = false) => ({
  location,
  observed_on,
  obscured,
});

describe('recorded squares', () => {
  it('counts records per square and keeps the latest date', () => {
    const r = cluster([
      obs('50.9841,14.0801', '2024-09-03'),
      obs('50.9843,14.0805', '2025-10-13'),
      obs('50.9962,13.9939', '2025-06-05'),
    ]);
    expect(r.total).toBe(3);
    expect(r.spots[0]).toMatchObject({ n: 2, last: '2025-10-13', lat: 50.984, lon: 14.08 });
    expect(r.spots[1].n).toBe(1);
  });

  it('skips records with hidden coordinates', () => {
    const r = cluster([
      obs('50.98,14.08', '2025-01-01', true),
      { location: null, observed_on: null, obscured: false },
    ]);
    expect(r).toEqual({ total: 0, spots: [] });
  });

  it('gives the square box for the iNaturalist link', () => {
    const [s] = cluster([obs('50.9841,14.0801', '2024-09-03')]).spots;
    expect(s.box[0]).toBeLessThanOrEqual(50.9841);
    expect(s.box[2]).toBeGreaterThan(50.9841);
    expect(s.box[1]).toBeLessThanOrEqual(14.0801);
    expect(s.box[3]).toBeGreaterThan(14.0801);
  });
});

describe('photo file names', () => {
  it('turns Commons names into plain paths', () => {
    expect(photoPath('Südtiroler Lärchen im Herbst.jpg')).toBe(
      'photos/sudtiroler-larchen-im-herbst.jpg',
    );
    expect(photoPath('Blühende Große Brennnessel.jpg')).toBe(
      'photos/bluhende-grosse-brennnessel.jpg',
    );
  });
  it('adds a hash when little of the name is left', () => {
    expect(photoPath('DSC3853 Терен.jpg')).toMatch(/^photos\/dsc3853-[a-z0-9]+\.jpg$/);
    const a = photoPath('Молодые почки сосны.jpg');
    expect(a).toMatch(/^photos\/[a-z0-9]+\.jpg$/);
    expect(a).not.toBe(photoPath('Скален дъб – жълъд 4.jpg'));
  });
});
