import { useEffect, useState } from 'preact/hooks';
import type { DayWeather } from '../lib/score';
import type { Place } from '../lib/schema';
import { fetchDaily } from '../lib/weather';
import { getKV, setKV } from '../store/db';

type ByPlace = Record<string, Record<string, DayWeather>>;
const MAX_AGE = 3 * 3600_000;

let memo: { at: number; data: ByPlace } | null = null;

// One Open-Meteo call for all places, kept for three hours and stored for offline use.
export function useWeather(places: Place[]): { data: ByPlace; state: 'loading' | 'ok' | 'failed' } {
  const [data, setData] = useState<ByPlace>(memo?.data ?? {});
  const [state, setState] = useState<'loading' | 'ok' | 'failed'>(memo ? 'ok' : 'loading');

  useEffect(() => {
    let alive = true;
    (async () => {
      if (memo && Date.now() - memo.at < MAX_AGE) return;
      const cached = await getKV<{ at: number; data: ByPlace }>('weather');
      if (cached && alive) {
        setData(cached.data);
        setState('ok');
        if (Date.now() - cached.at < MAX_AGE) {
          memo = cached;
          return;
        }
      }
      try {
        const rows = await fetchDaily(places.map((p) => ({ lat: p.coords[0], lon: p.coords[1] })));
        const next: ByPlace = {};
        places.forEach((p, i) => (next[p.id] = rows[i]));
        memo = { at: Date.now(), data: next };
        await setKV('weather', memo);
        if (alive) {
          setData(next);
          setState('ok');
        }
      } catch {
        if (alive && !cached) setState('failed');
      }
    })();
    return () => {
      alive = false;
    };
  }, [places.length]);

  return { data, state };
}
