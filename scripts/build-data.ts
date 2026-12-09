import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import {
  Bundle,
  Event,
  Foraging,
  Painting,
  Photo,
  Place,
  Tree,
  Warning,
  Zoo,
  checkRefs,
  photoPath,
} from '../src/lib/schema';
import type { Calibrated } from '../src/lib/inat';

const root = join(import.meta.dirname, '..');
const out = join(root, 'public', 'build-data');

function load<T extends z.ZodType>(file: string, schema: T): z.infer<T>[] {
  const raw = parse(readFileSync(join(root, 'data', file), 'utf8'));
  const res = z.array(schema).safeParse(raw);
  if (!res.success) {
    const lines = res.error.issues.map((i) => {
      const idx = i.path[0] as number;
      const id = (raw as { id?: string }[])[idx]?.id ?? `#${idx}`;
      return `  ${file} ${id} ${i.path.slice(1).join('.')}: ${i.message}`;
    });
    throw new Error(`Schema errors:\n${lines.join('\n')}`);
  }
  return res.data;
}

export function loadBundle(): Bundle {
  return {
    events: load('events.yaml', Event),
    places: load('places.yaml', Place),
    trees: load('trees.yaml', Tree),
    foraging: load('foraging.yaml', Foraging),
    zoos: load('zoos.yaml', Zoo),
    warnings: load('warnings.yaml', Warning),
    painters: load('painters.yaml', Painting),
  };
}

// Calibrated iNaturalist windows (keyed by event id) replace hand-written windows only for
// "general" events.
export function applyCalibration(b: Bundle, cal: Record<string, Calibrated>): Bundle {
  return {
    ...b,
    events: b.events.map((e) => {
      const c = cal[e.id];
      if (e.confidence !== 'general' || !e.calibrate || !c?.used || !c.window) return e;
      return { ...e, window: c.window };
    }),
  };
}

// Every foraging item shows up in the week. Those without their own event get a plain one
// here, so the foraging list and the week never drift apart. Items kept out of the digest
// (the yew, which is only there as a warning) are left out.
export function applyForagingEvents(b: Bundle): Bundle {
  const covered = new Set(b.events.map((e) => e.foraging_id).filter(Boolean));
  const extra: Event[] = b.foraging
    .filter((f) => f.in_digest && !covered.has(f.id))
    .map((f) => ({
      id: `pick-${f.id}`,
      name: f.name,
      category: 'foraging',
      window: f.window,
      fixed_dates: [],
      recurrence: null,
      confidence: f.confidence,
      google_from: null,
      place_ids: [],
      where: null,
      look: null,
      photos: [],
      taxon_id: f.taxon_id,
      phenology: null,
      calibrate: false,
      wiki: f.wiki,
      foraging_id: f.id,
      sources: f.sources,
      warnings: [],
      alert: null,
      in_week: true,
      notes: null,
    }));
  return { ...b, events: [...b.events, ...extra] };
}

type Credits = Record<string, { artist: string; license: string; page: string }>;

// Commons author fields can be long (notes, e-mail addresses, "no machine-readable author").
// The name is enough next to the photo; the link goes to the full file page.
export function shortArtist(a: string): string {
  let s = a
    .replace(/^No machine-readable author provided\.\s*/i, '')
    .replace(/\s+assumed \(based on copyright claims\)\.?\s*$/i, '');
  s = s.split(/\s\(|\s-\s|;|\n/)[0].trim();
  if (s.length > 40) s = s.slice(0, 38).trimEnd() + '…';
  return s || 'Wikimedia Commons';
}

// Photos get their local path and credit line. One that has not been downloaded yet
// (npm run fetch:photos) is left out with a warning instead of showing a broken image.
export function applyPhotos(b: Bundle, credits: Credits): Bundle {
  const fill = <P extends Photo>(list: P[], owner: string): P[] =>
    list.flatMap((ph) => {
      const c = credits[ph.file];
      if (!c) {
        console.warn(`  ${owner}: ${ph.file} not downloaded, run npm run fetch:photos`);
        return [];
      }
      return [
        { ...ph, image: photoPath(ph.file), credit: { ...c, artist: shortArtist(c.artist) } },
      ];
    });
  return {
    ...b,
    events: b.events.map((e) => ({ ...e, photos: fill(e.photos, e.id) })),
    foraging: b.foraging.map((f) => ({ ...f, photos: fill(f.photos, f.id) })),
    trees: b.trees.map((t) => ({ ...t, photos: fill(t.photos, t.id) })),
  };
}

function main() {
  const bundle = loadBundle();
  const errors = checkRefs(bundle);
  if (errors.length) throw new Error(`Reference errors:\n  ${errors.join('\n  ')}`);

  const calFile = join(out, 'inat-windows.json');
  const cal: Record<string, Calibrated> = existsSync(calFile)
    ? JSON.parse(readFileSync(calFile, 'utf8'))
    : {};
  const credFile = join(out, 'photo-credits.json');
  const credits: Credits = existsSync(credFile) ? JSON.parse(readFileSync(credFile, 'utf8')) : {};
  const final = applyForagingEvents(applyPhotos(applyCalibration(bundle, cal), credits));

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'data.json'), JSON.stringify(final));
  const n = (k: keyof Bundle) => final[k].length;
  console.log(
    `data.json: ${n('events')} events, ${n('places')} places, ${n('trees')} trees, ` +
      `${n('foraging')} foraging, ${n('painters')} paintings`,
  );
}

if (process.argv[1]?.endsWith('build-data.ts')) main();
