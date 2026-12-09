import { z } from 'zod';

export const LANGS = ['en', 'de', 'tr'] as const;
export type Lang = (typeof LANGS)[number];

export const L = z.object({ en: z.string().min(1), de: z.string().min(1), tr: z.string().min(1) });
export type L = z.infer<typeof L>;

const mmdd = z.string().regex(/^(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/);
const isoDate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const yearMonth = z.string().regex(/^\d{4}-(0[1-9]|1[0-2])$/);
const latLon = z.tuple([z.number().min(-90).max(90), z.number().min(-180).max(180)]);

// A source is either a URL or the word "general" (seasonal knowledge, to be calibrated).
const source = z.union([z.url(), z.literal('general')]);
const sources = z.array(source).min(1);

export const CATEGORIES = [
  'animal',
  'plant',
  'tree',
  'foraging',
  'culture_nature',
  'boat',
  'landscape',
] as const;
export type Category = (typeof CATEGORIES)[number];

export const ALERTS = [
  'sea_of_clouds',
  'frog_night',
  'first_frost',
  'firefly_night',
  'ice_days',
] as const;
export type AlertType = (typeof ALERTS)[number];

export const Window = z.object({ start: mmdd, end: mmdd });

// A photo from Wikimedia Commons. scripts/fetch-photos.ts downloads it and checks the license;
// image and credit are filled in at build time from public/build-data/photo-credits.json.
export const Photo = z.object({
  file: z.string(),
  caption: L,
  image: z.string().optional(),
  credit: z.object({ artist: z.string(), license: z.string(), page: z.url() }).optional(),
});
export type Photo = z.infer<typeof Photo>;

// Where fetch-photos.ts saves a Commons file, relative to public/. Names in Cyrillic and the like
// leave almost nothing after the cleanup, so those get a short hash of the full name added.
export const photoPath = (file: string) => {
  const slug = file
    .replace(/\.[a-z]+$/i, '')
    .toLowerCase()
    .replace(/ß/g, 'ss')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '')
    .slice(0, 60);
  if (slug.length >= 8) return `photos/${slug}.jpg`;
  let h = 0;
  for (const c of file) h = (Math.imul(h, 31) + c.codePointAt(0)!) >>> 0;
  return `photos/${slug ? slug + '-' : ''}${h.toString(36)}.jpg`;
};
export type Window = z.infer<typeof Window>;

export const Event = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: L,
    category: z.enum(CATEGORIES),
    window: Window,
    fixed_dates: z.array(isoDate).default([]),
    // Weekly things like the koala weighing: ISO weekday numbers, 1 = Monday.
    recurrence: z
      .object({ weekdays: z.array(z.number().int().min(1).max(7)).min(1), time: z.string() })
      .nullable()
      .default(null),
    confidence: z.enum(['sourced', 'general', 'date_unknown']),
    google_from: yearMonth.nullable().default(null),
    place_ids: z.array(z.string()).default([]),
    where: L.nullable().default(null),
    // What to look for, in a sentence or two.
    look: L.nullable().default(null),
    photos: z.array(Photo).default([]),
    taxon_id: z.number().int().nullable().default(null),
    // iNaturalist phenology filter for calibration; false turns calibration off for this event.
    phenology: z.enum(['flowering', 'fruiting']).nullable().default(null),
    calibrate: z.boolean().default(true),
    wiki: z.url().nullable().default(null),
    foraging_id: z.string().nullable().default(null),
    sources,
    warnings: z.array(z.string()).default([]),
    alert: z.enum(ALERTS).nullable().default(null),
    // false: shown on its places and pages but not as a row in the week (long seasons, or
    // things an alert announces).
    in_week: z.boolean().default(true),
    notes: L.nullable().default(null),
  })
  .refine((e) => e.confidence !== 'date_unknown' || e.google_from !== null, {
    message: 'date_unknown needs google_from',
  })
  .refine((e) => e.confidence !== 'sourced' || e.sources.some((s) => s !== 'general'), {
    message: 'sourced needs at least one URL',
  });
export type Event = z.infer<typeof Event>;

const Child = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: L,
  coords: latLon,
  osm_id: z.string().nullable().default(null),
  info: L.nullable().default(null),
  facts: z.array(L).default([]),
  sources,
});
export type Child = z.infer<typeof Child>;

export const Stop = z.object({ name: z.string(), coords: latLon, osm_id: z.string().nullable() });
export type Stop = z.infer<typeof Stop>;

// When a place can be visited at all. No entry means always. Weekdays are ISO, 1 = Monday.
export const OpenPeriod = z.object({
  window: Window,
  weekdays: z.array(z.number().int().min(1).max(7)).nullable().default(null),
  hours: z.string().nullable().default(null),
  note: L.nullable().default(null),
});
export type OpenPeriod = z.infer<typeof OpenPeriod>;

// What I found out about closures and transport on the day I last checked. A note with
// closes: true keeps the place out of the suggestions until its `until` date (or for good).
export const StatusNote = z.object({
  text: L,
  closes: z.boolean().default(false),
  until: isoDate.nullable().default(null),
});
export const Status = z.object({
  checked: isoDate,
  notes: z.array(StatusNote).default([]),
  sources,
});
export type Status = z.infer<typeof Status>;

export const Place = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: L,
  region: z.enum(['saxon_switzerland', 'near_dresden', 'bohemian_switzerland']),
  coords: latLon,
  osm_id: z.string().nullable().default(null),
  start_stops: z.array(Stop).default([]),
  // Wikipedia articles whose page views measure how popular the place is, as "de:Bastei".
  // Empty: the Wikipedia links in sources are used.
  wiki_articles: z.array(z.string().regex(/^[a-z]{2}:.+/)).default([]),
  open: z.array(OpenPeriod).default([]),
  status: Status.nullable().default(null),
  tags: z.array(z.string()).default([]),
  flags: z.array(L).default([]),
  info: L.nullable().default(null),
  history: L.nullable().default(null),
  facts: z.array(L).default([]),
  painter_motif_ids: z.array(z.string()).default([]),
  warnings: z.array(z.string()).default([]),
  rules: z.boolean().default(false),
  sources,
  children: z.array(Child).default([]),
});
export type Place = z.infer<typeof Place>;

export const ICONS = ['leaf', 'silhouette', 'bark', 'fruit', 'bud'] as const;

// A photo for one feature of a tree; features that change over the year have a summer and a
// winter photo.
export const TreePhoto = Photo.extend({
  feature: z.enum(ICONS),
  season: z.enum(['summer', 'winter']).nullable().default(null),
});
export type TreePhoto = z.infer<typeof TreePhoto>;

export const Tree = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  taxon_id: z.number().int(),
  latin: z.string(),
  wiki: z.url(),
  name: L,
  group: z.enum(['broadleaf', 'conifer']),
  id_features: z.array(L).min(1),
  winter_features: z.array(L).min(1),
  interesting: L,
  toxic: z.boolean(),
  icons: z.array(z.enum(ICONS)),
  photos: z.array(TreePhoto).default([]),
  sources,
});
export type Tree = z.infer<typeof Tree>;

export const Lookalike = z.object({
  name: L,
  latin: z.string(),
  taxon_id: z.number().int().nullable().default(null),
  wiki: z.url().nullable().default(null),
  toxicity: z.enum(['deadly', 'toxic', 'harmful']),
  tell: L,
});

export const Foraging = z
  .object({
    id: z.string().regex(/^[a-z0-9-]+$/),
    name: L,
    latin: z.string().nullable().default(null),
    taxon_id: z.number().int().nullable().default(null),
    wiki: z.url().nullable().default(null),
    window: Window,
    confidence: z.enum(['sourced', 'general']),
    lookalikes: z.array(Lookalike).default([]),
    safety: L.nullable().default(null),
    rules: z.array(L).default([]),
    search_names: z.array(z.string()).default([]),
    look: L.nullable().default(null),
    where: L.nullable().default(null),
    photos: z.array(Photo).default([]),
    in_digest: z.boolean().default(true),
    sources,
  })
  .refine((f) => f.confidence !== 'sourced' || f.sources.some((s) => s !== 'general'));
export type Foraging = z.infer<typeof Foraging>;

export const Zoo = z.object({
  id: z.string(),
  name: L,
  place_id: z.string(),
  events_url: z.url(),
  recurring: z.array(z.object({ text: L, event_id: z.string().nullable().default(null) })),
  seasonal: z.array(z.object({ text: L, event_id: z.string().nullable().default(null) })),
  sources,
});
export type Zoo = z.infer<typeof Zoo>;

export const Warning = z.object({
  id: z.string(),
  label: L,
  url: z.url().nullable(),
});
export type Warning = z.infer<typeof Warning>;

export const Painting = z.object({
  id: z.string(),
  motif: L,
  painter: z.string(),
  title: z.string(),
  year: z.string(),
  place_id: z.string().nullable(),
  coords: latLon,
  commons_file: z.string(),
  image: z.string(),
  license: z.string(),
  set: z.string().nullable().default(null),
  sources,
});
export type Painting = z.infer<typeof Painting>;

export const Bundle = z.object({
  events: z.array(Event),
  places: z.array(Place),
  trees: z.array(Tree),
  foraging: z.array(Foraging),
  zoos: z.array(Zoo),
  warnings: z.array(Warning),
  painters: z.array(Painting),
});
export type Bundle = z.infer<typeof Bundle>;

// Cross-file references are checked here instead of in the per-item schemas.
export function checkRefs(b: Bundle): string[] {
  const errors: string[] = [];
  const placeIds = new Set(b.places.map((p) => p.id));
  const warnIds = new Set(b.warnings.map((w) => w.id));
  const forIds = new Set(b.foraging.map((f) => f.id));
  const eventIds = new Set(b.events.map((e) => e.id));
  const all = [
    ...b.events.map((e) => e.id),
    ...b.places.map((p) => p.id),
    ...b.places.flatMap((p) => p.children.map((c) => c.id)),
  ];
  const seen = new Set<string>();
  for (const id of all) {
    if (seen.has(id)) errors.push(`duplicate id ${id}`);
    seen.add(id);
  }
  for (const e of b.events) {
    for (const p of e.place_ids) if (!placeIds.has(p)) errors.push(`${e.id}: unknown place ${p}`);
    for (const w of e.warnings) if (!warnIds.has(w)) errors.push(`${e.id}: unknown warning ${w}`);
    if (e.foraging_id && !forIds.has(e.foraging_id))
      errors.push(`${e.id}: unknown foraging ${e.foraging_id}`);
  }
  for (const p of b.places)
    for (const w of p.warnings) if (!warnIds.has(w)) errors.push(`${p.id}: unknown warning ${w}`);
  for (const z of b.zoos) {
    if (!placeIds.has(z.place_id)) errors.push(`${z.id}: unknown place ${z.place_id}`);
    for (const r of [...z.recurring, ...z.seasonal])
      if (r.event_id && !eventIds.has(r.event_id))
        errors.push(`${z.id}: unknown event ${r.event_id}`);
  }
  for (const m of b.painters)
    if (m.place_id && !placeIds.has(m.place_id))
      errors.push(`${m.id}: unknown place ${m.place_id}`);
  return errors;
}
