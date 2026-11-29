import { describe, expect, it } from 'vitest';
import { climb, dinMinutes, distanceToLine, nearestStop, toGPX } from '../src/lib/routing';

describe('hiking time', () => {
  it('uses horizontal time on the flat', () => {
    expect(dinMinutes(8000, 0, 0)).toBe(120);
  });
  it('adds half of the shorter part', () => {
    // 4 km = 1 h, 300 m up = 1 h -> 1.5 h
    expect(dinMinutes(4000, 300, 0)).toBe(90);
  });
  it('counts descent at 500 m/h', () => {
    expect(dinMinutes(0, 0, 500)).toBe(60);
  });
});

describe('climb', () => {
  it('ignores noise below the step', () => {
    const c: [number, number, number][] = [
      [0, 0, 100],
      [0, 0, 101],
      [0, 0, 100],
      [0, 0, 110],
      [0, 0, 105],
      [0, 0, 120],
      [0, 0, 100],
    ];
    // the 1 m wobble is ignored, the 5 m dip is not
    expect(climb(c)).toEqual({ ascent: 25, descent: 25 });
  });
});

describe('geometry', () => {
  it('measures distance to a line', () => {
    const line: [number, number][] = [
      [14.0, 50.9],
      [14.01, 50.9],
    ];
    const d = distanceToLine([14.005, 50.9027], line);
    expect(d).toBeGreaterThan(290);
    expect(d).toBeLessThan(310);
  });
  it('finds the nearest stop', () => {
    const stops = [
      { name: 'Rathen', coords: [50.95673, 14.07557] as [number, number] },
      { name: 'Wehlen', coords: [50.95372, 14.03223] as [number, number] },
    ];
    expect(nearestStop(stops, 50.96, 14.07)?.name).toBe('Rathen');
  });
});

describe('GPX', () => {
  it('writes a valid track with escaped names', () => {
    const g = toGPX('Bastei & Schwedenlöcher', [
      [14.07, 50.96, 300],
      [14.071, 50.961, 305.5],
    ]);
    expect(g).toContain('<gpx version="1.1"');
    expect(g).toContain('Bastei &amp; Schwedenlöcher');
    expect(g.match(/<trkpt /g)).toHaveLength(2);
    expect(g).toContain('<ele>305.5</ele>');
  });
});
