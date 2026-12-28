import { version } from '../package.json';
import { t } from './i18n';
import { useAppState } from './store/state';
import { Icon, Logo } from './ui/icons';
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

const TABS = ['week', 'map', 'places', 'trees', 'more'] as const;

// pages that use the whole width
const FULL = ['week', 'map'];

// which tab a route belongs to, so the right one is highlighted on detail pages.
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
    <>
      <header class="top">
        <a class="logo" href="#/week">
          <Logo name="dresdenatur" />
        </a>
        <nav class="menu-bar" aria-label="Main">
          <div class="menu">
            {TABS.map((name) => (
              <a href={`#/${name}`} aria-current={tab === name ? 'page' : undefined}>
                <Icon name={name} />
                {t(lang, `nav.${name}`)}
              </a>
            ))}
          </div>
        </nav>
        <span class="version">dn {version.replace(/\.0$/, '')}</span>
      </header>
      <main class={FULL.includes(page) ? 'full' : ''}>
        {!online && page !== 'map' && <p class="banner">{t(lang, 'common.offline')}</p>}
        {view}
        {page !== 'map' && (
          <footer class="made no-print" lang="en">
            made by levent berk in dresden ·{' '}
            <a href="https://github.com/exchangel/dresdenatur">code</a> · data: openstreetmap,
            open-meteo, inaturalist
          </footer>
        )}
      </main>
    </>
  );
}
