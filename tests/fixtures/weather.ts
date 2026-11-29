import type { Hourly } from '../../src/lib/weather';
import { addDays } from '../../src/lib/season';

export interface HourValues {
  t?: number;
  t925?: number;
  rh?: number;
  low?: number;
  mid?: number;
  high?: number;
  wind?: number;
  rain?: number;
  prob?: number;
}

// Builds an Open-Meteo style hourly block for `days` days starting at `start`.
export function hourly(
  start: string,
  days: number,
  f: (date: string, hour: number) => HourValues,
): Hourly {
  const h: Hourly = {
    time: [],
    temperature_2m: [],
    relative_humidity_2m: [],
    cloud_cover_low: [],
    cloud_cover_mid: [],
    cloud_cover_high: [],
    wind_speed_10m: [],
    precipitation: [],
    precipitation_probability: [],
    temperature_925hPa: [],
  };
  for (let d = 0; d < days; d++) {
    const date = addDays(start, d);
    for (let hr = 0; hr < 24; hr++) {
      const v = f(date, hr);
      h.time.push(`${date}T${String(hr).padStart(2, '0')}:00`);
      h.temperature_2m.push(v.t ?? 10);
      h.temperature_925hPa.push(v.t925 ?? (v.t ?? 10) - 4);
      h.relative_humidity_2m.push(v.rh ?? 70);
      h.cloud_cover_low.push(v.low ?? 20);
      h.cloud_cover_mid.push(v.mid ?? 20);
      h.cloud_cover_high.push(v.high ?? 20);
      h.wind_speed_10m.push(v.wind ?? 1);
      h.precipitation.push(v.rain ?? 0);
      h.precipitation_probability.push(v.prob ?? 0);
    }
  }
  return h;
}

export function fireflyFixture(date: string): Hourly {
  return hourly(date, 1, () => ({ t: 17, wind: 1, rain: 0 }));
}
