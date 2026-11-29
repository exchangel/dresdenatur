import { describe, expect, it } from 'vitest';
import area from '@turf/area';
import { fogMask, percentSeen, revealed, type Area } from '../src/lib/fog';

// A 0.1° x 0.1° square near Rathen stands in for the region.
const region: Area = {
  type: 'Feature',
  properties: {},
  geometry: {
    type: 'Polygon',
    coordinates: [
      [
        [14.0, 50.9],
        [14.1, 50.9],
        [14.1, 51.0],
        [14.0, 51.0],
        [14.0, 50.9],
      ],
    ],
  },
};

describe('fog of war', () => {
  it('reveals nothing without tracks', () => {
    expect(revealed([], [], 150)).toBeNull();
    expect(percentSeen(null, region)).toBe(0);
  });

  it('buffers a track by the given width', () => {
    const r = revealed(
      [
        [
          [14.02, 50.95],
          [14.08, 50.95],
        ],
      ],
      [],
      150,
    )!;
    // about 4.2 km long, 300 m wide
    const km2 = area(r) / 1e6;
    expect(km2).toBeGreaterThan(1.2);
    expect(km2).toBeLessThan(1.4);
    const pct = percentSeen(r, region);
    expect(pct).toBeGreaterThan(1);
    expect(pct).toBeLessThan(2.5);
  });

  it('merges overlapping areas instead of counting them twice', () => {
    const one = revealed([], [[14.05, 50.95]], 150)!;
    const two = revealed(
      [],
      [
        [14.05, 50.95],
        [14.0501, 50.95],
      ],
      150,
    )!;
    expect(area(two)).toBeLessThan(area(one) * 1.2);
  });

  it('ignores area outside the region', () => {
    const r = revealed([], [[15, 52]], 500)!;
    expect(percentSeen(r, region)).toBe(0);
  });

  it('cuts holes into the mask', () => {
    const r = revealed([], [[14.05, 50.95]], 150);
    expect(area(fogMask(r))).toBeLessThan(area(fogMask(null)));
  });
});
