// Photos with their credit, and the "where it was recorded" list from inat-spots.json.
import { useEffect, useState } from 'preact/hooks';
import type { Bundle, Lang, Photo } from '../lib/schema';
import { formatDate, pick, t, type Key } from '../i18n';
import { href } from './router';

const base = import.meta.env.BASE_URL;

export function Photos({ photos, lang }: { photos: Photo[]; lang: Lang }) {
  if (!photos.length) return null;
  return (
    <div class="photos">
      {photos.map((p) => (
        <figure class="photo">
          <img src={`${base}${p.image}`} alt={pick(p.caption, lang)} loading="lazy" />
          <figcaption>
            {pick(p.caption, lang)}
            <small>
              {t(lang, 'photo.credit', { artist: p.credit!.artist, license: p.credit!.license })}{' '}
              <a href={p.credit!.page} target="_blank" rel="noopener noreferrer">
                Wikimedia Commons
              </a>
            </small>
          </figcaption>
        </figure>
      ))}
    </div>
  );
}

export interface Spot {
  lat: number;
  lon: number;
  n: number;
  last: string;
  box: [number, number, number, number];
}
type SpotFile = { updated: string; taxa: Record<string, { total: number; spots: Spot[] }> };

let spotFile: Promise<SpotFile | null> | null = null;
function loadSpots() {
  spotFile ??= fetch(`${base}build-data/inat-spots.json`)
    .then((r) => (r.ok ? (r.json() as Promise<SpotFile>) : null))
    .catch(() => null);
  return spotFile;
}

export const km = (a: [number, number], b: [number, number]) =>
  Math.hypot((a[0] - b[0]) * 111.32, (a[1] - b[1]) * 111.32 * Math.cos((a[0] * Math.PI) / 180));

const DIRS = ['n', 'ne', 'e', 'se', 's', 'sw', 'w', 'nw'] as const;

// "Amselfall, 1.4 km north": the nearest place or small thing, so a square is easy to picture.
export function describe(
  bundle: Bundle,
  lat: number,
  lon: number,
  lang: Lang,
): { text: string; placeId: string } {
  const pts = bundle.places.flatMap((p) => [
    { name: pick(p.name, lang), coords: p.coords, placeId: p.id },
    ...p.children.map((c) => ({ name: pick(c.name, lang), coords: c.coords, placeId: p.id })),
  ]);
  const near = pts.map((p) => ({ ...p, d: km([lat, lon], p.coords) })).sort((a, b) => a.d - b.d)[0];
  if (near.d < 0.4)
    return { text: t(lang, 'spots.at', { place: near.name }), placeId: near.placeId };
  const dy = lat - near.coords[0];
  const dx = (lon - near.coords[1]) * Math.cos((lat * Math.PI) / 180);
  const angle = (Math.atan2(dx, dy) * 180) / Math.PI; // 0 = north, clockwise
  const dir = DIRS[Math.round(((angle + 360) % 360) / 45) % 8];
  return {
    text: t(lang, 'spots.from', {
      place: near.name,
      km: near.d.toLocaleString(lang, { maximumFractionDigits: 1 }),
      dir: t(lang, `dir.${dir}` as Key),
    }),
    placeId: near.placeId,
  };
}

export function SpotList({
  taxon,
  label,
  bundle,
  lang,
}: {
  taxon: number;
  label?: string;
  bundle: Bundle;
  lang: Lang;
}) {
  const [data, setData] = useState<{ total: number; spots: Spot[] } | null | undefined>(undefined);
  useEffect(() => {
    void loadSpots().then((f) => setData(f?.taxa[taxon] ?? null));
  }, [taxon]);
  if (data === undefined) return null;
  return (
    <div class="spots">
      {label && <h3>{label}</h3>}
      {!data || data.spots.length === 0 ? (
        <p class="muted">{t(lang, 'spots.none')}</p>
      ) : (
        <ul class="checks">
          {data.spots.map((s) => {
            const where = describe(bundle, s.lat, s.lon, lang);
            const [swlat, swlng, nelat, nelng] = s.box;
            return (
              <li>
                <span>
                  {where.text}
                  <small class="muted" style={{ display: 'block' }}>
                    {t(lang, 'spots.count', { n: s.n, date: formatDate(s.last, lang, true) })}{' '}
                    <a
                      href={
                        `https://www.inaturalist.org/observations?taxon_id=${taxon}` +
                        `&swlat=${swlat}&swlng=${swlng}&nelat=${nelat}&nelng=${nelng}`
                      }
                      target="_blank"
                      rel="noopener noreferrer"
                    >
                      iNaturalist
                    </a>
                  </small>
                </span>
                <a class="btn ghost small" href={href('map', 'route', `@${s.lat}_${s.lon}`)}>
                  {t(lang, 'spots.map')}
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
