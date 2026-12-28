import { useEffect, useState } from 'preact/hooks';
import { eventName, formatDate, formatDuration, pick, t } from '../i18n';
import { liveRecords, useAppState, type CheckData, type RouteData } from '../store/state';
import { useLang } from '../ui/parts';
import { revealed, percentSeen, type Area } from '../lib/fog';
import { todayISO } from '../ui/time';
import { targetLabel } from './More';

// A simple equirectangular sketch of the region, the seen area and the walked routes. It is
// drawn as SVG so it prints sharply and needs no map tiles.
function WalkedMap({
  region,
  routes,
  seen,
}: {
  region: Area | null;
  routes: RouteData[];
  seen: Area | null;
}) {
  const W = 600;
  const H = 420;
  const [w, s, e, n] = [13.85, 50.8, 14.45, 51.05];
  const k = Math.cos((50.93 * Math.PI) / 180);
  const sx = W / ((e - w) * k);
  const sy = H / (n - s);
  const scale = Math.min(sx, sy);
  const x = (lon: number) => (lon - w) * k * scale;
  const y = (lat: number) => (n - lat) * scale;
  const ring = (r: number[][]) =>
    'M' + r.map((p) => `${x(p[0]).toFixed(1)} ${y(p[1]).toFixed(1)}`).join('L') + 'Z';
  const area = (a: Area | null) => {
    if (!a) return '';
    const g = a.geometry;
    const polys = g.type === 'Polygon' ? [g.coordinates] : g.coordinates;
    return polys.map((p) => p.map(ring).join('')).join('');
  };
  return (
    <svg class="walked" viewBox={`0 0 ${W} ${H}`} role="img" aria-label="map">
      <path
        d={area(region)}
        fill="var(--pastel)"
        stroke="var(--accent)"
        stroke-width="1"
        fill-rule="evenodd"
      />
      <path d={area(seen)} fill="var(--accent)" fill-opacity="0.35" fill-rule="evenodd" />
      {routes.map((r) => (
        <polyline
          points={r.coords.map((c) => `${x(c[0]).toFixed(1)},${y(c[1]).toFixed(1)}`).join(' ')}
          fill="none"
          stroke="var(--accent)"
          stroke-width="2"
        />
      ))}
    </svg>
  );
}

export function Yearbook() {
  const { bundle, settings } = useAppState();
  const lang = useLang();
  const today = todayISO();
  const [from, setFrom] = useState('2026-12-01');
  const [to, setTo] = useState(today < '2027-11-30' ? today : '2027-11-30');
  const [region, setRegion] = useState<Area | null>(null);
  useEffect(() => {
    fetch(`${import.meta.env.BASE_URL}build-data/region.json`)
      .then((r) => r.json())
      .then(setRegion)
      .catch(() => {});
  }, []);

  const inRange = (d: string | null) => !!d && d >= from && d <= to;
  const checks = liveRecords<CheckData>('checkin')
    .filter((c) => inRange(c.data.date))
    .sort((a, b) => a.data.date.localeCompare(b.data.date));
  const routes = liveRecords<RouteData>('route')
    .filter((r) => inRange(r.data.doneOn))
    .sort((a, b) => a.data.doneOn!.localeCompare(b.data.doneOn!));
  const byKind = (k: string) => checks.filter((c) => c.data.target.startsWith(`${k}:`));
  const eventChecks = byKind('event');
  const animals = eventChecks.filter(
    (c) => bundle!.events.find((e) => `event:${e.id}` === c.data.target)?.category === 'animal',
  );
  const placeChecks = [...byKind('place'), ...byKind('child')];
  const treeChecks = byKind('tree');

  // Every checked place and small thing reveals the area around it.
  const pointOf = new Map<string, [number, number]>(
    bundle!.places.flatMap((p) => [
      [`place:${p.id}`, p.coords] as const,
      ...p.children.map((c) => [`child:${c.id}`, c.coords] as const),
    ]),
  );
  const childPts = placeChecks
    .map((c) => pointOf.get(c.data.target))
    .filter(Boolean)
    .map((c) => [c![1], c![0]] as [number, number]);
  const seen = revealed(
    routes.map((r) => r.data.coords.map((c) => [c[0], c[1]] as [number, number])),
    childPts,
    settings.revealMeters,
  );

  const line = (c: (typeof checks)[number]) => {
    const { label } = targetLabel(c.data.target, lang);
    return (
      <li>
        <b>{label}</b>, {formatDate(c.data.date, lang, true)}
        {c.data.note && <div>{c.data.note}</div>}
      </li>
    );
  };

  return (
    <article class="yearbook">
      <div class="no-print">
        <a class="back" href="#/more">
          ← {t(lang, 'common.back')}
        </a>
        <div class="btn-row">
          <label class="field">
            {t(lang, 'yearbook.from')}
            <input type="date" value={from} onInput={(e) => setFrom(e.currentTarget.value)} />
          </label>
          <label class="field">
            {t(lang, 'yearbook.to')}
            <input type="date" value={to} onInput={(e) => setTo(e.currentTarget.value)} />
          </label>
        </div>
        <button class="btn" onClick={() => print()}>
          {t(lang, 'yearbook.print')}
        </button>
      </div>

      <h1 style={{ marginTop: '24px' }}>{t(lang, 'yearbook.title')}</h1>
      <p class="sub">
        {formatDate(from, lang, true)} – {formatDate(to, lang, true)}
      </p>

      <h2>{t(lang, 'yearbook.counts')}</h2>
      <p class="yb-counts">
        {t(lang, 'yearbook.countLine', {
          events: eventChecks.length,
          places: placeChecks.length,
          trees: new Set(treeChecks.map((c) => c.data.target)).size,
        })}
        {region && (
          <>. {t(lang, 'map.seen', { pct: percentSeen(seen, region).toLocaleString(lang) })}</>
        )}
      </p>

      <h2>{t(lang, 'yearbook.map')}</h2>
      <WalkedMap region={region} routes={routes.map((r) => r.data)} seen={seen} />

      {checks.length === 0 && routes.length === 0 && <p>{t(lang, 'yearbook.empty')}</p>}

      {eventChecks.length > 0 && (
        <>
          <h2>{t(lang, 'yearbook.events')}</h2>
          <ul>{eventChecks.map(line)}</ul>
        </>
      )}
      {animals.length > 0 && (
        <>
          <h2>{t(lang, 'yearbook.animals')}</h2>
          <ul>
            {[...new Set(animals.map((c) => c.data.target))].map((tg) => {
              const e = bundle!.events.find((x) => `event:${x.id}` === tg)!;
              return <li>{eventName(e, lang)}</li>;
            })}
          </ul>
        </>
      )}
      {routes.length > 0 && (
        <>
          <h2>{t(lang, 'yearbook.hikes')}</h2>
          <ul>
            {routes.map((r) => {
              const notes = checks.filter(
                (c) =>
                  c.data.date === r.data.doneOn &&
                  c.data.note &&
                  r.data.stops.some((s) => c.data.target.endsWith(`:${s}`)),
              );
              return (
                <li>
                  <b>{r.data.name}</b>, {formatDate(r.data.doneOn!, lang, true)}:{' '}
                  {(r.data.distance / 1000).toFixed(1)} km, {r.data.ascent} m ↑,{' '}
                  {formatDuration(r.data.din, lang)}
                  {notes.map((c) => (
                    <div>{c.data.note}</div>
                  ))}
                </li>
              );
            })}
          </ul>
        </>
      )}
      {placeChecks.length > 0 && (
        <>
          <h2>{t(lang, 'yearbook.places')}</h2>
          <ul>{placeChecks.map(line)}</ul>
        </>
      )}
      {treeChecks.length > 0 && (
        <>
          <h2>{t(lang, 'yearbook.trees')}</h2>
          <ul>
            {treeChecks.map((c) => {
              const tr = bundle!.trees.find((x) => `tree:${x.id}` === c.data.target);
              return (
                <li>
                  <b>{tr ? `${pick(tr.name, lang)} (${tr.latin})` : c.data.target}</b>,{' '}
                  {formatDate(c.data.date, lang, true)}
                  {c.data.note && <div>{c.data.note}</div>}
                </li>
              );
            })}
          </ul>
        </>
      )}
    </article>
  );
}
