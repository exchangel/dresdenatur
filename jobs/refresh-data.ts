// Weekly: calibrate the "general" season windows with iNaturalist and re-check the data files.
// Polite on purpose: one request a second and a User-Agent that points at this repo.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { calibrate, type Calibrated, type WeekHistogram } from '../src/lib/inat';
import { INAT } from '../src/lib/config';
import { loadBundle as loadYaml } from '../scripts/build-data';
import { checkRefs } from '../src/lib/schema';
import { buildData, loadState, saveState, writeJSON } from './common';
import { fetchSpots } from './inat-spots';
import { fetchPopularity } from '../scripts/fetch-popularity';

const API = 'https://api.inaturalist.org/v1/observations/histogram';
const PHENOLOGY = { flowering: 13, fruiting: 14 } as const; // controlled term 12, "Flowers and Fruits"
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

async function histogram(params: Record<string, string | number>): Promise<WeekHistogram> {
  const q = new URLSearchParams({
    ...Object.fromEntries(Object.entries(INAT.box).map(([k, v]) => [k, String(v)])),
    verifiable: 'true',
    interval: 'week_of_year',
    date_field: 'observed',
    ...Object.fromEntries(Object.entries(params).map(([k, v]) => [k, String(v)])),
  });
  for (let attempt = 0; attempt < 3; attempt++) {
    const res = await fetch(`${API}?${q}`, { headers: { 'User-Agent': INAT.userAgent } });
    await sleep(INAT.delayMs);
    if (res.ok) return (await res.json()).results.week_of_year as WeekHistogram;
    if (res.status !== 429 && res.status < 500) throw new Error(`iNaturalist ${res.status}`);
    await sleep(10_000 * (attempt + 1));
  }
  throw new Error('iNaturalist kept failing');
}

const bundle = loadYaml();
const errors = checkRefs(bundle);
if (errors.length) throw new Error(errors.join('\n'));

const all = await histogram({});
const out: Record<string, Calibrated> = {};
for (const e of bundle.events) {
  if (e.confidence !== 'general' || !e.calibrate || !e.taxon_id) continue;
  const extra: Record<string, number> = e.phenology
    ? { term_id: 12, term_value_id: PHENOLOGY[e.phenology] }
    : {};
  const species = await histogram({ taxon_id: e.taxon_id, ...extra });
  out[e.id] = calibrate(e.taxon_id, species, all, e.window);
  const c = out[e.id];
  console.log(
    `${e.id}: ${c.observations} obs, ` +
      (c.used
        ? `${c.window!.start}..${c.window!.end} (was ${e.window.start}..${e.window.end})`
        : 'kept hand-written window'),
  );
}

const before = (() => {
  try {
    return readFileSync(join(buildData, 'inat-windows.json'), 'utf8');
  } catch {
    return '';
  }
})();
writeJSON('inat-windows.json', out);
writeJSON('inat-spots.json', await fetchSpots(bundle));
// Page views change slowly, so once a month is plenty.
const state = loadState();
const month = new Date().toISOString().slice(0, 7);
if (state.lastPopularityMonth !== month) {
  writeJSON('popularity.json', await fetchPopularity(bundle));
  state.lastPopularityMonth = month;
}
// Writing the run date every week also keeps the repository active, which stops GitHub from
// disabling the scheduled workflows after 60 days.
saveState({ ...state, lastRefresh: new Date().toISOString().slice(0, 10) });
console.log(
  before === JSON.stringify(out, null, 1) + '\n' ? 'windows unchanged' : 'windows updated',
);
