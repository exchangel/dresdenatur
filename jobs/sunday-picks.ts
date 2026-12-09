// Saturday evening from 18:00 Berlin (the workflow retries every 20 minutes): rank the places for
// tomorrow's hike and send the top three to the phone. The check-ins are encrypted, so this cannot
// know where I have been already; the list the notification opens filters those out.
import { berlinToday, inBerlinWindow } from '../src/lib/digest';
import { runAlerts } from '../src/lib/alerts';
import { addDays, weekday } from '../src/lib/season';
import { popularityScores, type DayWeather } from '../src/lib/score';
import { areaOf, rankPlaces, warningOn } from '../src/lib/sunday';
import { fetchDaily, fetchOfficialAlerts, type OfficialAlert } from '../src/lib/weather';
import { ALERT_CONFIG } from '../src/lib/config';
import { eventName, pick, t } from '../src/i18n';
import {
  FORCE,
  LANG,
  loadBundle,
  loadState,
  readJSON,
  saveState,
  sendPhone,
  weatherInputs,
} from './common';

const now = new Date();
const today = process.env.SUNDAY_FROM ?? berlinToday(now);
if (!FORCE && (weekday(today) !== 6 || !inBerlinWindow(now, 18, 22))) {
  console.log('not Saturday evening in Berlin, nothing to do');
  process.exit(0);
}
const sunday = addDays(today, 1);
const state = loadState();
if (!FORCE && state.lastSundayPicks === sunday) {
  console.log(`picks for ${sunday} already sent`);
  process.exit(0);
}

const bundle = loadBundle();
const views = readJSON<{ views: Record<string, number> }>('popularity.json', { views: {} });

const rows = await fetchDaily(bundle.places.map((p) => ({ lat: p.coords[0], lon: p.coords[1] })));
const weather: Record<string, DayWeather | undefined> = {};
bundle.places.forEach((p, i) => (weather[p.id] = rows[i]?.[sunday]));

// Sea of fog and icicles for Sunday morning, as the evening alert job sees them.
const inputs = await weatherInputs(3);
const alerts = runAlerts({ ...inputs, firstFrostSent: true }, today).map((a) => a.type);

const lang = LANG === 'de' ? 'de' : 'en';
const area: Record<'ss' | 'dresden', OfficialAlert[]> = {
  ss: await fetchOfficialAlerts(ALERT_CONFIG.seaOfClouds.valley, lang).catch(() => []),
  dresden: await fetchOfficialAlerts(ALERT_CONFIG.dresden, lang).catch(() => []),
};
const warnings = Object.fromEntries(
  bundle.places.map((p) => [p.id, warningOn(area[areaOf(p)], sunday)?.severity]),
);

const picks = rankPlaces({
  bundle,
  date: sunday,
  popularity: popularityScores(views.views),
  weather,
  visited: new Set(),
  alerts,
  warnings,
}).filter((p) => p.open.open);

const top = picks.slice(0, 3).map((p) => {
  const name = pick(p.place.name, LANG);
  return p.active.length ? `${name} (${eventName(p.active[0], LANG)})` : name;
});
for (const p of picks.slice(0, 8)) console.log(`${p.score.toFixed(2)} ${p.place.id}`);

const sent = await sendPhone(
  t(LANG, 'sunday.pushTitle'),
  t(LANG, 'sunday.push', { list: top.join(' · ') }),
  `#/sunday?date=${sunday}`,
);
if (sent !== false) saveState({ ...state, lastSundayPicks: sunday });
