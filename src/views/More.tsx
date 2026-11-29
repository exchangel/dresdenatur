import { eventName, formatDate, pick, t } from '../i18n';
import { liveRecords, useAppState, type CheckData } from '../store/state';
import { SeasonStrip, useLang, isChecked, eventWindowText } from '../ui/parts';
import { href } from '../ui/router';
import { ForagingCard } from './EventView';
import { CATEGORIES } from '../lib/schema';

export function More() {
  const lang = useLang();
  const links: [string, string][] = [
    [href('events'), t(lang, 'more.events')],
    [href('foraging'), t(lang, 'more.foraging')],
    [href('wanderer'), t(lang, 'more.wanderer')],
    [href('zoos'), t(lang, 'more.zoos')],
    [href('checks'), t(lang, 'more.checks')],
    [href('yearbook'), t(lang, 'more.yearbook')],
    [href('settings'), t(lang, 'more.settings')],
    [href('sources'), t(lang, 'more.sources')],
  ];
  return (
    <>
      <div class="head">
        <h1>{t(lang, 'more.title')}</h1>
      </div>
      <ul class="menu">
        {links.map(([h, label]) => (
          <li>
            <a href={h}>{label}</a>
          </li>
        ))}
      </ul>
    </>
  );
}

export function AllEvents() {
  const { bundle } = useAppState();
  const lang = useLang();
  const sorted = [...bundle!.events].sort((a, b) => {
    // Plan year runs December to November.
    const k = (w: string) => (w >= '12-01' ? `0${w}` : `1${w}`);
    return k(a.window.start).localeCompare(k(b.window.start));
  });
  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'more.events')}</h1>
      {CATEGORIES.length > 0 && (
        <ul class="list" style={{ marginTop: '16px' }}>
          {sorted.map((e) => (
            <li class="row">
              <a href={href('event', e.id)}>
                <div class="row-title">
                  <h3>
                    {isChecked(`event:${e.id}`) && <span class="done-mark">✓ </span>}
                    {eventName(e, lang)}
                  </h3>
                  <span class="score">{t(lang, `cat.${e.category}`)}</span>
                </div>
                <span class="where">
                  {eventWindowText(e, lang) || t(lang, `conf.${e.confidence}`)}
                </span>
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
    </>
  );
}

export function ForagingList() {
  const { bundle } = useAppState();
  const lang = useLang();
  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'foraging.title')}</h1>
      {bundle!.foraging.map((f) => (
        <section>
          <h2>{pick(f.name, lang)}</h2>
          {f.latin && (
            <p class="muted">
              <i>{f.latin}</i>
            </p>
          )}
          <SeasonStrip window={f.window} />
          <ForagingCard item={f} lang={lang} />
        </section>
      ))}
    </>
  );
}

export function Wanderer() {
  const { bundle } = useAppState();
  const lang = useLang();
  const set = bundle!.painters.filter((p) => p.set === 'wanderer');
  const done = set.filter((m) => m.place_id && isChecked(`place:${m.place_id}`)).length;
  const base = import.meta.env.BASE_URL;
  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'more.wanderer')}</h1>
      <p>{t(lang, 'wanderer.intro')}</p>
      <figure class="painting">
        <img src={`${base}${set[0].image}`} alt={`${set[0].painter}, ${set[0].title}`} />
        <figcaption>
          {set[0].painter}, <i>{set[0].title}</i>, {set[0].year}. {set[0].license}, Wikimedia
          Commons.
        </figcaption>
      </figure>
      <p>
        <b>{t(lang, 'wanderer.progress', { n: done })}</b>
        {done === set.length && <> {t(lang, 'wanderer.complete')}</>}
      </p>
      <div class="progress">
        <i style={{ width: `${(done / set.length) * 100}%` }} />
      </div>
      <ul class="list">
        {set.map((m) => {
          const p = bundle!.places.find((x) => x.id === m.place_id)!;
          return (
            <li class="row">
              <a href={href('place', p.id)}>
                <h3>
                  {isChecked(`place:${p.id}`) && <span class="done-mark">✓ </span>}
                  {pick(p.name, lang)}
                </h3>
                <span class="where">{pick(m.motif, lang)}</span>
              </a>
            </li>
          );
        })}
      </ul>
    </>
  );
}

export function Zoos() {
  const { bundle } = useAppState();
  const lang = useLang();
  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'more.zoos')}</h1>
      {bundle!.zoos.map((z) => (
        <section>
          <h2>
            <a href={href('place', z.place_id)}>{pick(z.name, lang)}</a>
          </h2>
          {z.recurring.length > 0 && (
            <>
              <h3>{t(lang, 'zoos.recurring')}</h3>
              <ul>
                {z.recurring.map((r) => (
                  <li>
                    {r.event_id ? (
                      <a href={href('event', r.event_id)}>{pick(r.text, lang)}</a>
                    ) : (
                      pick(r.text, lang)
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          {z.seasonal.length > 0 && (
            <>
              <h3>{t(lang, 'zoos.seasonal')}</h3>
              <ul>
                {z.seasonal.map((r) => (
                  <li>
                    {r.event_id ? (
                      <a href={href('event', r.event_id)}>{pick(r.text, lang)}</a>
                    ) : (
                      pick(r.text, lang)
                    )}
                  </li>
                ))}
              </ul>
            </>
          )}
          <a href={z.events_url} target="_blank" rel="noopener noreferrer">
            {t(lang, 'zoos.events')}
          </a>
        </section>
      ))}
    </>
  );
}

export function targetLabel(
  target: string,
  lang: ReturnType<typeof useLang>,
): { label: string; link: string } {
  const { bundle } = useAppState();
  const [kind, id] = target.split(':');
  if (kind === 'event') {
    const e = bundle!.events.find((x) => x.id === id);
    return { label: e ? eventName(e, lang) : id, link: href('event', id) };
  }
  if (kind === 'place') {
    const p = bundle!.places.find((x) => x.id === id);
    return { label: p ? pick(p.name, lang) : id, link: href('place', id) };
  }
  if (kind === 'child') {
    const p = bundle!.places.find((x) => x.children.some((c) => c.id === id));
    const c = p?.children.find((x) => x.id === id);
    return {
      label: c ? `${pick(c.name, lang)} (${pick(p!.name, lang)})` : id,
      link: p ? href('place', p.id) : '#',
    };
  }
  const tr = bundle!.trees.find((x) => x.id === id);
  return { label: tr ? `${tr.name[lang]} (${tr.latin})` : id, link: href('tree', id) };
}

export function Checks() {
  const lang = useLang();
  useAppState();
  const checks = liveRecords<CheckData>('checkin').sort((a, b) =>
    b.data.date.localeCompare(a.data.date),
  );
  return (
    <>
      <a class="back" href="#/more">
        ← {t(lang, 'common.back')}
      </a>
      <h1>{t(lang, 'more.checks')}</h1>
      {checks.length === 0 && <p class="muted">{t(lang, 'yearbook.empty')}</p>}
      <ul class="list" style={{ marginTop: '16px' }}>
        {checks.map((c) => {
          const { label, link } = targetLabel(c.data.target, lang);
          return (
            <li class="row">
              <a href={link}>
                <div class="row-title">
                  <h3>{label}</h3>
                  <span class="score">{formatDate(c.data.date, lang, true)}</span>
                </div>
                {c.data.note && <span class="where">{c.data.note}</span>}
              </a>
            </li>
          );
        })}
      </ul>
    </>
  );
}
