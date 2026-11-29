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
  // Dresden city centre, used for the frost, toad and firefly checks.
  dresden: { lat: 51.05, lon: 13.74 },
};

export const SCORE_DEFAULTS = {
  weights: { window: 3, nature: 2, weather: 2, beauty: 1 },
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
