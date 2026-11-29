import { useEffect, useState } from 'preact/hooks';
import { t } from '../i18n';
import { useAppState } from '../store/state';
import { useLang } from '../ui/parts';

interface Credit {
  file: string;
  license: string;
  artist: string;
  page: string;
}

export function SourcesView() {
  const lang = useLang();
  const { bundle } = useAppState();
  const [credits, setCredits] = useState<Record<string, Credit>>({});
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}build-data/painting-credits.json`)
      .then((r) => r.json())
      .then(setCredits)
      .catch(() => {});
  }, []);
  const ext = { target: '_blank', rel: 'noopener noreferrer' };
  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'sources.title')}</h1>
      <p class="sub">{t(lang, 'sources.intro')}</p>
      <ul>
        <li>
          <a href="https://www.openstreetmap.org/copyright" {...ext}>
            {t(lang, 'sources.osm')}
          </a>
        </li>
        <li>
          <a href="https://openfreemap.org/" {...ext}>
            {t(lang, 'sources.ofm')}
          </a>
        </li>
        <li>
          <a href="https://open-meteo.com/" {...ext}>
            {t(lang, 'sources.meteo')}
          </a>
        </li>
        <li>
          <a href="https://www.govdata.de/dl-de/by-2-0" {...ext}>
            {t(lang, 'sources.dresden')}
          </a>
        </li>
        <li>
          <a href="https://www.inaturalist.org/" {...ext}>
            {t(lang, 'sources.inat')}
          </a>
        </li>
        <li>
          {t(lang, 'sources.ors')}{' '}
          <a href="https://openrouteservice.org/" {...ext}>
            openrouteservice
          </a>
          ,{' '}
          <a href="https://brouter.de/" {...ext}>
            BRouter
          </a>
        </li>
        <li>
          <a href="https://www.wikidata.org/" {...ext}>
            {t(lang, 'sources.wikidata')}
          </a>
        </li>
      </ul>
      <h2>{t(lang, 'sources.paintings')}</h2>
      <ul>
        {[...new Map(bundle!.painters.map((p) => [p.image, p])).values()].map((p) => {
          const c = credits[p.image];
          return (
            <li>
              {p.painter}, <i>{p.title}</i>, {p.year}.{' '}
              {c ? (
                <a href={c.page} {...ext}>
                  {c.license}, Wikimedia Commons
                </a>
              ) : (
                p.license
              )}
            </li>
          );
        })}
      </ul>
    </>
  );
}
