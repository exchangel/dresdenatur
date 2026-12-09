import { useEffect, useState } from 'preact/hooks';
import type { Bundle, Lang } from '../lib/schema';
import { ALERT_CONFIG } from '../lib/config';
import {
  fetchHourlyFrom,
  fetchOfficialAlerts,
  type Hourly,
  type OfficialAlert,
  type Source,
} from '../lib/weather';
import { getKV, setKV } from '../store/db';

export interface Sky {
  valley: Hourly;
  summit: Hourly;
  dresden: Hourly;
  source: Source;
  at: number;
}

const MAX_AGE = 3 * 3600_000;
const DAYS = 16;
// The ice check looks back a few days, so the past days come along.
const PAST = ALERT_CONFIG.iceDays.maxRun - 2;

let memo: Sky | null = null;
let pending: Promise<Sky> | null = null;

// The same three points the evening job uses: the Elbe at Bad Schandau, the first sea-of-fog
// viewpoint and Dresden. Kept for three hours and stored for offline use.
async function load(bundle: Bundle): Promise<Sky> {
  if (memo && Date.now() - memo.at < MAX_AGE) return memo;
  const cached = await getKV<Sky>('sky');
  if (cached && Date.now() - cached.at < MAX_AGE) return (memo = cached);
  const top = bundle.places.find((p) => p.id === ALERT_CONFIG.seaOfClouds.viewpoints[0])!;
  try {
    const { hourly, source } = await fetchHourlyFrom(
      [
        ALERT_CONFIG.seaOfClouds.valley,
        { lat: top.coords[0], lon: top.coords[1] },
        ALERT_CONFIG.dresden,
      ],
      DAYS,
      PAST,
    );
    memo = { valley: hourly[0], summit: hourly[1], dresden: hourly[2], source, at: Date.now() };
    await setKV('sky', memo);
    return memo;
  } catch (e) {
    if (cached) return (memo = cached);
    throw e;
  }
}

export function useSky(bundle: Bundle): { sky: Sky | null; state: 'loading' | 'ok' | 'failed' } {
  const [sky, setSky] = useState<Sky | null>(memo);
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>(memo ? 'ok' : 'loading');
  useEffect(() => {
    let alive = true;
    pending ??= load(bundle).finally(() => (pending = null));
    pending
      .then((s) => alive && (setSky(s), setState('ok')))
      .catch(() => alive && setState('failed'));
    return () => void (alive = false);
  }, []);
  return { sky, state };
}

export interface AreaAlerts {
  ss: OfficialAlert[]; // Saxon Switzerland (the Elbe at Bad Schandau)
  dresden: OfficialAlert[];
}

// DWD warnings for Saxon Switzerland and Dresden. DWD writes German and English only.
export function useOfficialAlerts(lang: Lang): AreaAlerts | null {
  const [list, setList] = useState<AreaAlerts | null>(null);
  useEffect(() => {
    let alive = true;
    const l = lang === 'de' ? 'de' : 'en';
    Promise.all([
      fetchOfficialAlerts(ALERT_CONFIG.seaOfClouds.valley, l).catch(() => []),
      fetchOfficialAlerts(ALERT_CONFIG.dresden, l).catch(() => []),
    ]).then(([ss, dresden]) => alive && setList({ ss, dresden }));
    return () => void (alive = false);
  }, [lang]);
  return list;
}

export function mergeAlerts(a: AreaAlerts): OfficialAlert[] {
  const seen = new Set<string>();
  return [...a.ss, ...a.dresden]
    .filter((x) => !seen.has(x.id) && seen.add(x.id))
    .sort((x, y) => x.onset - y.onset);
}
