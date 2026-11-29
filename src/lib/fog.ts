import buffer from '@turf/buffer';
import union from '@turf/union';
import intersect from '@turf/intersect';
import difference from '@turf/difference';
import area from '@turf/area';
import bboxPolygon from '@turf/bbox-polygon';
import { featureCollection, lineString, point } from '@turf/helpers';
import type { Feature, MultiPolygon, Polygon } from 'geojson';

export type Area = Feature<Polygon | MultiPolygon>;

// Everything below runs on the device; tracks never leave it except inside the encrypted blob.
export function revealed(
  tracks: [number, number][][],
  points: [number, number][],
  meters: number,
): Area | null {
  const parts: Area[] = [];
  for (const t of tracks) {
    const geom = t.length > 1 ? lineString(t) : point(t[0]);
    const b = buffer(geom, meters, { units: 'meters', steps: 6 });
    if (b) parts.push(b as Area);
  }
  for (const p of points) {
    const b = buffer(point(p), meters, { units: 'meters', steps: 6 });
    if (b) parts.push(b as Area);
  }
  if (parts.length === 0) return null;
  if (parts.length === 1) return parts[0];
  return union(featureCollection(parts)) as Area | null;
}

export function percentSeen(seen: Area | null, region: Area): number {
  if (!seen) return 0;
  const inside = intersect(featureCollection([seen, region]));
  if (!inside) return 0;
  return Math.round((area(inside) / area(region)) * 1000) / 10;
}

// The wash covers a fixed box around Dresden and Saxon Switzerland with holes where I have been.
export const FOG_BOX: [number, number, number, number] = [13.4, 50.7, 14.7, 51.35];

export function fogMask(seen: Area | null): Area {
  const box = bboxPolygon(FOG_BOX) as Area;
  if (!seen) return box;
  return (difference(featureCollection([box, seen])) as Area | null) ?? box;
}
