// Every number in this file is a starting guess, not a sourced fact. They are here so they can be
// tuned once there are a few months of alerts with "seen it / didn't see it" answers.

export const BERLIN = 'Europe/Berlin';

export const ALERT_CONFIG = {
  seaOfClouds: {
    hours: [5, 6, 7, 8, 9],
    minValleyHumidity: 95,
    minLowCloud: 70,
    maxMidHighCloud: 30,
    maxWind: 3, // m/s
    minInversion: 1, // K, 925 hPa (or summit) warmer than the valley
    likelyHours: 2,
    // Elbe at the Bad Schandau Elbkai pier (OpenStreetMap node 27453043).
    valley: { lat: 50.9166, lon: 14.1521 },
    viewpoints: ['bastei', 'lilienstein', 'schrammsteine', 'gamrig'],
  },
  frogNight: {
    season: { start: '02-01', end: '04-30' },
    eveningHours: [18, 19, 20, 21, 22],
    minEveningTemp: 5,
    minRain: 0.1, // mm summed over the evening
    possibleRainProbability: 40, // %
  },
  firstFrost: {
    after: '09-01',
    maxNightMin: 0,
  },
  fireflyNight: {
    season: { start: '06-10', end: '07-10' },
    nightHours: [22, 23],
    minNightTemp: 14,
    maxWind: 2,
    maxRain: 0,
    maxMoonIllumination: 0.3,
  },
  // Icicles and frozen waterfalls: a run of freezing days at the Elbe in Bad Schandau. A day counts
  // when it stays at or below maxDayMax, or its night drops to maxDayMin.
  iceDays: {
    season: { start: '11-15', end: '03-15' },
    maxDayMax: 0,
    maxDayMin: -5,
    minRun: 3,
    likelyRun: 4,
    maxRun: 5, // days looked at, ending with the day after the alert
  },
  // Dresden city centre, used for the frost, toad and firefly checks.
  dresden: { lat: 51.05, lon: 13.74 },
};

export const SCORE_DEFAULTS = {
  weights: { window: 3, nature: 2, weather: 2, popularity: 1 },
  window: { edgeDays: 7, edgeFloor: 0.5, lastChanceDays: 7, lastChanceBonus: 0.3 },
  categoryWeight: {
    animal: 1,
    plant: 1,
    foraging: 0.8,
    tree: 0.6,
    landscape: 0.6,
    culture_nature: 0.4,
    boat: 0.3,
  } as Record<string, number>,
  natureCap: 3,
  // Things that run all year (zoo feeding) are not time-critical, so being "in season" counts less.
  allYearWindow: 0.25,
};

// Sunday suggestions. Something in season counts more than being the most popular place;
// a place whose season has not come (or is over) keeps 60 % of its score.
export const SUNDAY = {
  season: 3,
  popularity: 2,
  weather: 1.5,
  outOfSeason: 0.6,
  severeWarning: 0.6,
  // A general season longer than two months counts this much of a dated or short one.
  shortSeasonDays: 62,
  longSeason: 0.6,
};

export const FOG = {
  opacity: 0.12,
  revealMeters: 150,
};

export const ROUTE = {
  nearbyChildMeters: 300,
  // DIN 33466 hiking time: 4 km/h on the flat, 300 m/h up, 500 m/h down.
  flatKmh: 4,
  upMh: 300,
  downMh: 500,
};

export const INAT = {
  centralShare: 0.8,
  minObservations: 30,
  marginWeeks: 4,
  // Dresden plus Saxon Switzerland, including the Czech side.
  box: { nelat: 51.2, nelng: 14.45, swlat: 50.8, swlng: 13.55 },
  delayMs: 1100,
  userAgent: 'dresdenatur/1.0 (+https://github.com/exchangel/dresdenatur)',
};

export const SYNC = {
  pbkdf2Iterations: 600_000,
  debounceMs: 4000,
  gistDescription: 'dresdenatur sync',
  gistFile: 'dresdenatur.json',
};

// openrouteservice keys are free and end up in the client anyway. Set ORS_KEY as a repository
// variable (or paste one in settings) to rotate it; without a key routing goes to BRouter.
export const ORS_KEY: string = import.meta.env?.VITE_ORS_KEY ?? '';
export const VAPID_PUBLIC_KEY: string = import.meta.env?.VITE_VAPID_PUBLIC_KEY ?? '';

// My mist app's weather API (github.com/exchangel/mist-weather). Empty turns it off; weather then
// comes straight from Open-Meteo. VITE_MIST_API in the app, MIST_API in the jobs.
export const MIST_API: string =
  import.meta.env?.VITE_MIST_API ??
  (globalThis as { process?: { env: Record<string, string | undefined> } }).process?.env.MIST_API ??
  'https://mist-push.leventb151.workers.dev';

// the app itself, opened from the week page
export const MIST_APP = 'https://mist-weather.leventb151.workers.dev/';
