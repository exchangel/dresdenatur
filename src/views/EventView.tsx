import { useEffect, useState } from 'preact/hooks';
import { rank } from '../lib/score';
import type { Event, Foraging, Lang } from '../lib/schema';
import { INAT } from '../lib/config';
import { monthName, pick, t } from '../i18n';
import { useAppState } from '../store/state';
import {
  CheckBlock,
  EventName,
  Factors,
  SeasonStrip,
  Sources,
  WarningLinks,
  eventWindowText,
  useLang,
  weatherText,
} from '../ui/parts';
import { href, useRoute } from '../ui/router';
import { useWeather } from '../ui/useWeather';
import { addDays } from '../lib/season';
import { todayISO } from '../ui/time';
import { Photos, SpotList } from '../ui/spots';

// safety first: look-alikes and the safety text come before anything else on the card.
export function ForagingCard({ item, lang }: { item: Foraging; lang: Lang }) {
  return (
    <>
      {(item.lookalikes.length > 0 || item.safety) && (
        <div class="danger" role="note">
          {item.lookalikes.length > 0 && (
            <>
              <h3>{t(lang, 'foraging.lookalikes')}</h3>
              <ul>
                {item.lookalikes.map((l) => (
                  <li>
                    <b>{pick(l.name, lang)}</b> <i>({l.latin})</i>,{' '}
                    {t(lang, `toxicity.${l.toxicity}`)}. {pick(l.tell, lang)}{' '}
                    {l.wiki && (
                      <a href={l.wiki} target="_blank" rel="noopener noreferrer">
                        Wikipedia
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {item.safety && (
            <>
              <h3 style={{ marginTop: item.lookalikes.length ? '12px' : 0 }}>
                {t(lang, 'foraging.safety')}
              </h3>
              <p style={{ margin: 0 }}>{pick(item.safety, lang)}</p>
            </>
          )}
        </div>
      )}
      <Photos photos={item.photos} lang={lang} />
      {(item.look || item.where) && (
        <dl class="kv">
          {item.look && (
            <>
              <dt>{t(lang, 'foraging.look')}</dt>
              <dd>{pick(item.look, lang)}</dd>
            </>
          )}
          {item.where && (
            <>
              <dt>{t(lang, 'foraging.where')}</dt>
              <dd>{pick(item.where, lang)}</dd>
            </>
          )}
        </dl>
      )}
      {item.search_names.length > 0 && (
        <p>
          {t(lang, 'foraging.search')}: {item.search_names.join(', ')}
        </p>
      )}
      <h3>{t(lang, 'foraging.rules')}</h3>
      <ul>
        {item.rules.map((r) => (
          <li>{pick(r, lang)}</li>
        ))}
        {(['foraging.rule1', 'foraging.rule2', 'foraging.rule3', 'foraging.rule4'] as const).map(
          (k) => (
            <li>{t(lang, k)}</li>
          ),
        )}
      </ul>
    </>
  );
}

function SeenNearby({ taxon }: { taxon: number }) {
  const lang = useLang();
  const [n, setN] = useState<number | null>(null);
  useEffect(() => {
    const b = INAT.box;
    const d1 = addDays(todayISO(), -7);
    fetch(
      `https://api.inaturalist.org/v1/observations?taxon_id=${taxon}&nelat=${b.nelat}&nelng=${b.nelng}` +
        `&swlat=${b.swlat}&swlng=${b.swlng}&d1=${d1}&verifiable=true&per_page=0`,
    )
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => j && setN(j.total_results))
      .catch(() => {});
  }, [taxon]);
  if (n === null) return null;
  return <p class="muted">{t(lang, 'event.seenNearby', { n })}</p>;
}

// the score from the week page, taken apart
function Why({ event, date }: { event: Event; date: string }) {
  const { bundle, settings, popularity } = useAppState();
  const lang = useLang();
  const { data } = useWeather(bundle!.places);
  const weather = Object.fromEntries(bundle!.places.map((p) => [p.id, data[p.id]?.[date]]));
  const row = rank({ bundle: bundle!, date, weights: settings.weights, popularity, weather }).find(
    (r) => r.id === event.id,
  );
  if (!row) return null;
  const others = row.activeEvents.length;
  return (
    <section>
      <h2>
        {t(lang, 'factor.why')} <span class="score">{row.score.toFixed(1)}</span>
      </h2>
      <Factors
        factors={row.factors}
        anywhere={!row.place}
        detail={{
          weather: row.place && weatherText(weather[row.place.id], lang),
          nature: others > 1 ? t(lang, 'factor.events', { n: others }) : undefined,
        }}
      />
    </section>
  );
}

export function EventView({ id }: { id: string }) {
  const { bundle, calibrated } = useAppState();
  const lang = useLang();
  const day = useRoute().query.get('day');
  const e = bundle!.events.find((x) => x.id === id);
  if (!e) return <p>{t(lang, 'event.notFound')}</p>;
  const forage = e.foraging_id ? bundle!.foraging.find((f) => f.id === e.foraging_id) : undefined;
  const places = e.place_ids
    .map((pid) => bundle!.places.find((p) => p.id === pid)!)
    .filter(Boolean);
  const when = eventWindowText(e, lang);
  // one "where recorded" list per species; the larch and sloe card has two.
  const latinOf = (taxon: number) =>
    forage?.taxon_id === taxon
      ? forage.latin
      : (bundle!.trees.find((tr) => tr.wiki && tr.wiki === e.wiki)?.latin ?? null);
  const taxa = [...new Set([e.taxon_id, forage?.taxon_id].filter((x): x is number => !!x))];
  const days = e.recurrence?.weekdays.map((d) => t(lang, `weekday.${d}` as never)).join(', ');

  return (
    <article>
      <a class="back" href="#/week">
        ← {t(lang, 'common.back')}
      </a>
      <h1>
        <EventName event={e} />
      </h1>
      <p class="sub">
        <span class="tag">{t(lang, `cat.${e.category}`)}</span>
        <span class="tag">{t(lang, `conf.${e.confidence}`)}</span>
        {calibrated.has(e.id) && <span class="tag">{t(lang, 'conf.calibrated')}</span>}
      </p>

      {forage && <ForagingCard item={forage} lang={lang} />}

      <Photos photos={e.photos} lang={lang} />

      <SeasonStrip
        window={e.window}
        fixed={e.fixed_dates}
        big
        unknown={e.confidence === 'date_unknown'}
      />
      <dl class="kv">
        {(when || days) && (
          <>
            <dt>{t(lang, 'event.when')}</dt>
            <dd>
              {when}
              {days && <div>{t(lang, 'event.every', { days, time: e.recurrence!.time })}</div>}
              {e.google_from && (
                <div class="muted">
                  {t(lang, 'event.searchFrom', { month: monthName(e.google_from, lang) })}
                </div>
              )}
            </dd>
          </>
        )}
        {e.look && (
          <>
            <dt>{t(lang, 'foraging.look')}</dt>
            <dd>{pick(e.look, lang)}</dd>
          </>
        )}
        {e.where && (
          <>
            <dt>{t(lang, 'event.where')}</dt>
            <dd>{pick(e.where, lang)}</dd>
          </>
        )}
        {places.length > 0 && (
          <>
            <dt>{t(lang, 'event.places')}</dt>
            <dd>
              {places.map((p, i) => (
                <>
                  {i > 0 && ', '}
                  <a href={href('place', p.id)}>{pick(p.name, lang)}</a>
                </>
              ))}
            </dd>
          </>
        )}
      </dl>
      {e.notes && <p>{pick(e.notes, lang)}</p>}

      {(e.wiki || e.taxon_id) && (
        <div class="links">
          {e.wiki && (
            <a href={e.wiki} target="_blank" rel="noopener noreferrer">
              {t(lang, 'event.wikipedia')}
            </a>
          )}
          {e.taxon_id && (
            <a
              href={`https://www.inaturalist.org/taxa/${e.taxon_id}`}
              target="_blank"
              rel="noopener noreferrer"
            >
              {t(lang, 'event.inat')}
            </a>
          )}
        </div>
      )}
      {e.taxon_id && <SeenNearby taxon={e.taxon_id} />}

      {taxa.length > 0 && (
        <section>
          <h2>{t(lang, 'spots.title')}</h2>
          <p class="muted">{t(lang, 'spots.hint')}</p>
          {taxa.map((tx) => (
            <SpotList
              taxon={tx}
              label={taxa.length > 1 ? (latinOf(tx) ?? undefined) : undefined}
              bundle={bundle!}
              lang={lang}
            />
          ))}
        </section>
      )}

      <CheckBlock target={`event:${e.id}`} />
      <Why event={e} date={day ?? todayISO()} />
      <Sources list={[...e.sources, ...(forage?.sources ?? [])]} />
      <WarningLinks ids={e.warnings} />
    </article>
  );
}
