import { readFileSync, writeFileSync, existsSync, mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { z } from 'zod';
import {
  Bundle,
  Event,
  Foraging,
  Painting,
  Place,
  Tree,
  Warning,
  Zoo,
  checkRefs,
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

function main() {
  const bundle = loadBundle();
  const errors = checkRefs(bundle);
  if (errors.length) throw new Error(`Reference errors:\n  ${errors.join('\n  ')}`);

  const calFile = join(out, 'inat-windows.json');
  const cal: Record<string, Calibrated> = existsSync(calFile)
    ? JSON.parse(readFileSync(calFile, 'utf8'))
    : {};
  const final = applyCalibration(bundle, cal);

  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, 'data.json'), JSON.stringify(final));
  const n = (k: keyof Bundle) => final[k].length;
  console.log(
    `data.json: ${n('events')} events, ${n('places')} places, ${n('trees')} trees, ` +
      `${n('foraging')} foraging, ${n('painters')} paintings`,
  );
}

if (process.argv[1]?.endsWith('build-data.ts')) main();
