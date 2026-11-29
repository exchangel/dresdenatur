import { useState } from 'preact/hooks';
import { activeRange, isAllYear } from '../lib/season';
import { eventName, pick, t } from '../i18n';
import { beautyOverrides, saveRecord, useAppState, checksFor } from '../store/state';
import {
  CheckBlock,
  CheckItem,
  SeasonStrip,
  Sources,
  WarningLinks,
  eventWindowText,
  useLang,
  isChecked,
} from '../ui/parts';
import { TreesNear } from '../ui/spots';
import { href, go } from '../ui/router';
import { todayISO } from '../ui/time';
import type { Bundle, Place } from '../lib/schema';

const REGIONS = ['saxon_switzerland', 'near_dresden', 'bohemian_switzerland'] as const;

export function Places() {
  const { bundle } = useAppState();
  const lang = useLang();
  const [q, setQ] = useState('');
  const norm = (s: string) =>
    s
      .toLowerCase()
      .normalize('NFD')
      .replace(/\p{Diacritic}/gu, '');
  const match = (p: Place) =>
    !q ||
    norm([p.name.en, p.name.de, p.name.tr, ...p.children.map((c) => c.name.de)].join(' ')).includes(
      norm(q),
    );
  const all = bundle!.places.filter(match);
  return (
    <>
      <div class="head">
        <h1>{t(lang, 'nav.places')}</h1>
      </div>
      <input
        type="search"
        value={q}
        onInput={(e) => setQ(e.currentTarget.value)}
        aria-label="Search"
        placeholder="Bastei, Kuhstall…"
      />
      {all.length === 0 && <p class="muted">{t(lang, 'place.none')}</p>}
      {REGIONS.map((r) => {
        const ps = all.filter((p) => p.region === r);
        if (!ps.length) return null;
        return (
          <section>
            <h2>{t(lang, `region.${r}`)}</h2>
            <ul class="list">
              {ps.map((p) => {
                const seen = p.children.filter((c) => isChecked(`child:${c.id}`)).length;
                return (
                  <li class="row">
                    <a href={href('place', p.id)}>
                      <div class="row-title">
                        <h3>
                          {isChecked(`place:${p.id}`) && <span class="done-mark">✓ </span>}
                          {pick(p.name, lang)}
                        </h3>
                        {p.children.length > 0 && (
                          <span class="score">
                            {seen}/{p.children.length}
                          </span>
                        )}
                      </div>
                      {p.info && <span class="where">{pick(p.info, lang)}</span>}
                      <YearLine placeId={p.id} />
                    </a>
                  </li>
                );
              })}
            </ul>
          </section>
        );
      })}
    </>
  );
}

function Beauty({ place }: { place: Place }) {
  const lang = useLang();
  useAppState();
  const current = beautyOverrides()[place.id] ?? place.beauty;
  return (
    <section>
      <h2>{t(lang, 'place.beauty')}</h2>
      <div class="stars" role="group" aria-label={t(lang, 'place.beauty')}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            aria-pressed={n === current}
            onClick={() =>
              void saveRecord('rating', { place: place.id, beauty: n }, `rating_${place.id}`)
            }
          >
            {n}
          </button>
        ))}
      </div>
    </section>
  );
}

const eventsAt = (bundle: Bundle, placeId: string) =>
  bundle.events.filter((e) => e.place_ids.includes(placeId));

// One line in the list, so a place with a season stands out: "Mar 1 – Apr 30: Märzenbecher".
function YearLine({ placeId }: { placeId: string }) {
  const { bundle } = useAppState();
  const lang = useLang();
  const list = eventsAt(bundle!, placeId).filter(
    (e) => !isAllYear(e.window) || e.fixed_dates.length,
  );
  if (!list.length) return null;
  return (
    <span class="year-line">
      {list
        .slice(0, 3)
        .map((e) => `${eventWindowText(e, lang)}: ${pick(e.name, lang)}`)
        .join('. ')}
    </span>
  );
}

// "When to go": everything tied to this place across the year, each with its season strip.
function YearHere({ placeId }: { placeId: string }) {
  const { bundle } = useAppState();
  const lang = useLang();
  const list = eventsAt(bundle!, placeId);
  return (
    <section>
      <h2>{t(lang, 'place.whenToGo')}</h2>
      {list.length === 0 ? (
        <p class="muted">{t(lang, 'place.anyTime')}</p>
      ) : (
        <ul class="list">
          {list.map((e) => (
            <li class="row">
              <a href={href('event', e.id)}>
                <div class="row-title">
                  <h3>{eventName(e, lang)}</h3>
                  <span class="score">{eventWindowText(e, lang) || t(lang, 'place.allYear')}</span>
                </div>
                {e.notes && <span class="where">{pick(e.notes, lang)}</span>}
                <SeasonStrip
                  window={e.window}
                  fixed={e.fixed_dates}
                  unknown={e.confidence === 'date_unknown'}
                />
              </a>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export function PlaceView({ id }: { id: string }) {
  const { bundle } = useAppState();
  const lang = useLang();
  const p = bundle!.places.find((x) => x.id === id);
  if (!p) return <p>{t(lang, 'event.notFound')}</p>;
  const today = todayISO();
  const active = bundle!.events.filter((e) => e.place_ids.includes(p.id) && activeRange(e, today));
  const paintings = bundle!.painters.filter((m) => m.place_id === p.id);
  const base = import.meta.env.BASE_URL;

  return (
    <article>
      <a class="back" href="#/places">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{pick(p.name, lang)}</h1>
      <p class="sub">{t(lang, `region.${p.region}`)}</p>

      {p.flags.map((f) => (
        <div class="danger" role="note">
          <p style={{ margin: 0 }}>{pick(f, lang)}</p>
        </div>
      ))}

      {p.info && <p>{pick(p.info, lang)}</p>}

      {active.length > 0 && (
        <p>
          <b>{t(lang, 'place.activeHere')}:</b>{' '}
          {active.map((e, i) => (
            <>
              {i > 0 && ', '}
              <a href={href('event', e.id)}>{eventName(e, lang)}</a>
            </>
          ))}
        </p>
      )}

      <YearHere placeId={p.id} />

      <div class="btn-row">
        <CheckBlock target={`place:${p.id}`} />
        <button class="btn ghost" onClick={() => go('map', 'route', p.id)}>
          {t(lang, 'place.planRoute')}
        </button>
      </div>

      {p.children.length > 0 && (
        <section>
          <h2>{t(lang, 'place.children')}</h2>
          <ul class="children">
            {p.children.map((c) => (
              <li>
                <b>
                  {checksFor(`child:${c.id}`).length > 0 && <span class="done-mark">✓ </span>}
                  {pick(c.name, lang)}
                </b>
                <CheckInline target={`child:${c.id}`} />
                {c.info && <p>{pick(c.info, lang)}</p>}
                {c.facts.map((f) => (
                  <p class="muted">{pick(f, lang)}</p>
                ))}
              </li>
            ))}
          </ul>
        </section>
      )}

      <TreesNear coords={p.coords} bundle={bundle!} lang={lang} />

      {p.history && (
        <section>
          <h2>{t(lang, 'place.history')}</h2>
          <p>{pick(p.history, lang)}</p>
        </section>
      )}
      {p.facts.length > 0 && (
        <section>
          <h2>{t(lang, 'place.facts')}</h2>
          <ul>
            {p.facts.map((f) => (
              <li>{pick(f, lang)}</li>
            ))}
          </ul>
        </section>
      )}

      {paintings.length > 0 && (
        <section>
          <h2>{t(lang, 'place.paintings')}</h2>
          {paintings.map((m) => (
            <figure class="painting">
              <img src={`${base}${m.image}`} alt={`${m.painter}, ${m.title}`} loading="lazy" />
              <figcaption>
                {m.painter}, <i>{m.title}</i>, {m.year}. {pick(m.motif, lang)}. {m.license},
                Wikimedia Commons.
              </figcaption>
            </figure>
          ))}
        </section>
      )}

      {p.start_stops.length > 0 && (
        <section>
          <h2>{t(lang, 'place.stops')}</h2>
          <ul>
            {p.start_stops.map((s) => (
              <li>{s.name}</li>
            ))}
          </ul>
        </section>
      )}

      <Beauty place={p} />

      {p.rules && (
        <section>
          <h2>{t(lang, 'place.rules')}</h2>
          <ul>
            {(['place.rule1', 'place.rule2', 'place.rule3', 'place.rule4'] as const).map((k) => (
              <li>{t(lang, k)}</li>
            ))}
          </ul>
        </section>
      )}

      <Sources
        list={[...p.sources, ...p.children.flatMap((c) => c.sources)].filter(
          (v, i, a) => a.indexOf(v) === i,
        )}
      />
      <WarningLinks ids={p.warnings} />
    </article>
  );
}

function CheckInline({ target }: { target: string }) {
  const lang = useLang();
  useAppState();
  const done = checksFor(target);
  if (done.length)
    return (
      <ul class="checks">
        {done.map((c) => (
          <CheckItem rec={c} key={c.id} />
        ))}
      </ul>
    );
  return (
    <button
      class="btn ghost small"
      onClick={() => void saveRecord('checkin', { target, date: todayISO(), note: '' })}
    >
      {t(lang, 'check.add')}
    </button>
  );
}
