import type { Bundle, Event, Place } from '../src/lib/schema';

const l = (s: string) => ({ en: s, de: s, tr: s });

export function makeEvent(p: Partial<Event> = {}): Event {
  return {
    id: 'test',
    name: l('Test'),
    category: 'animal',
    window: { start: '03-01', end: '04-30' },
    fixed_dates: [],
    recurrence: null,
    confidence: 'general',
    google_from: null,
    place_ids: [],
    where: null,
    look: null,
    photos: [],
    taxon_id: null,
    phenology: null,
    calibrate: true,
    wiki: null,
    foraging_id: null,
    sources: ['general'],
    warnings: [],
    alert: null,
    in_week: true,
    notes: null,
    ...p,
  };
}

export function makePlace(p: Partial<Place> = {}): Place {
  return {
    id: 'place',
    name: l('Place'),
    region: 'saxon_switzerland',
    coords: [50.96, 14.07],
    osm_id: null,
    start_stops: [],
    wiki_articles: [],
    open: [],
    status: null,
    tags: [],
    flags: [],
    info: null,
    history: null,
    facts: [],
    painter_motif_ids: [],
    warnings: [],
    rules: false,
    sources: ['general'],
    children: [],
    ...p,
  };
}

export function makeBundle(p: Partial<Bundle> = {}): Bundle {
  return {
    events: [],
    places: [],
    trees: [],
    foraging: [],
    zoos: [],
    warnings: [],
    painters: [],
    ...p,
  };
}
