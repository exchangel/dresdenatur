import { t, type Key } from './i18n';
import { useAppState } from './store/state';
import { useRoute } from './ui/router';
import { Week } from './views/Week';
import { EventView } from './views/EventView';
import { Places, PlaceView } from './views/Places';
import { MapView } from './views/MapView';
import { Trees, TreeView } from './views/Trees';
import { AllEvents, Checks, ForagingList, More, Wanderer, Zoos } from './views/More';
import { Yearbook } from './views/Yearbook';
import { Settings } from './views/Settings';
import { SourcesView } from './views/SourcesView';
import { Sky } from './views/Sky';
import { Sunday } from './views/Sunday';

const TABS: [string, Key][] = [
  ['week', 'nav.week'],
  ['map', 'nav.map'],
  ['places', 'nav.places'],
  ['trees', 'nav.trees'],
  ['more', 'nav.more'],
];

// Which tab a route belongs to, so the right one is highlighted on detail pages.
const TAB_OF: Record<string, string> = {
  event: 'week',
  sunday: 'week',
  sky: 'more',
  place: 'places',
  tree: 'trees',
  events: 'more',
  foraging: 'more',
  wanderer: 'more',
  zoos: 'more',
  checks: 'more',
  yearbook: 'more',
  settings: 'more',
  sources: 'more',
};

export function App() {
  const { ready, settings, online } = useAppState();
  const { parts } = useRoute();
  if (!ready) return null;
  const lang = settings.lang;
  const [page = 'week', id] = parts;
  const tab = TAB_OF[page] ?? page;

  let view;
  switch (page) {
    case 'event':
      view = <EventView id={id} />;
      break;
    case 'places':
      view = <Places />;
      break;
    case 'place':
      view = <PlaceView id={id} />;
      break;
    case 'map':
      view = <MapView initial={id === 'route' ? parts[2] : undefined} key={parts.join('/')} />;
      break;
    case 'trees':
      view = <Trees />;
      break;
    case 'tree':
      view = <TreeView id={id} />;
      break;
    case 'more':
      view = <More />;
      break;
    case 'events':
      view = <AllEvents />;
      break;
    case 'foraging':
      view = <ForagingList />;
      break;
    case 'wanderer':
      view = <Wanderer />;
      break;
    case 'zoos':
      view = <Zoos />;
      break;
    case 'checks':
      view = <Checks />;
      break;
    case 'yearbook':
      view = <Yearbook />;
      break;
    case 'settings':
      view = <Settings />;
      break;
    case 'sources':
      view = <SourcesView />;
      break;
    case 'sky':
      view = <Sky />;
      break;
    case 'sunday':
      view = <Sunday />;
      break;
    default:
      view = <Week />;
  }

  return (
    <div class="app">
      <nav class="tabs" aria-label="Main">
        <span class="brand">{t(lang, 'app.name')}</span>
        {TABS.map(([p, k]) => (
          <a href={`#/${p}`} aria-current={tab === p ? 'page' : undefined}>
            {t(lang, k)}
          </a>
        ))}
      </nav>
      <main class={page === 'map' ? 'full' : ''}>
        {!online && page !== 'map' && <p class="banner">{t(lang, 'common.offline')}</p>}
        {view}
      </main>
    </div>
  );
}
