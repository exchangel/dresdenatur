// Every evening from 18:00 Berlin (the workflow retries every 20 minutes until 22:59, because
// GitHub starts scheduled runs late): run the alert models for tonight and tomorrow morning and
// send at most one alert per type per day, to the phone only. Every alert is logged so the
// "seen it / didn't see it" answers in the app can be used to tune the thresholds.
import { berlinToday, inBerlinWindow } from '../src/lib/digest';
import { runAlerts } from '../src/lib/alerts';
import { t } from '../src/i18n';
import {
  FORCE,
  LANG,
  loadState,
  readJSON,
  saveState,
  sendPhone,
  weatherInputs,
  writeJSON,
  type AlertLogEntry,
} from './common';

const now = new Date();
if (!FORCE && !inBerlinWindow(now, 18, 22)) {
  console.log('not between 18:00 and 23:00 in Berlin, nothing to do');
  process.exit(0);
}

const today = process.env.ALERT_DATE ?? berlinToday(now);
const state = loadState();
const log = readJSON<AlertLogEntry[]>('alerts-log.json', []);
const season = Number(today.slice(0, 4));

const inputs = await weatherInputs(3);
const results = runAlerts({ ...inputs, firstFrostSent: state.firstFrostSeason === season }, today);

let changed = false;
for (const a of results) {
  const id = `${a.type}-${a.date}`;
  if (log.some((l) => l.id === id)) {
    console.log(`${id} already sent`);
    continue;
  }
  const title = t(LANG, `alert.${a.type}` as never);
  const body = `${t(LANG, `level.${a.level}` as never)} (${Object.entries(a.values)
    .map(([k, v]) => `${k} ${v}`)
    .join(', ')})`;
  // Only what reached the phone counts as sent; a failed one is tried again 20 minutes later.
  // The tap opens the sky page for that day, which explains the forecast.
  if ((await sendPhone(title, body, `#/sky?day=${a.date}`)) === false) continue;
  log.unshift({
    id,
    type: a.type,
    date: a.date,
    level: a.level,
    sentAt: now.toISOString(),
    values: a.values,
  });
  if (a.type === 'first_frost') state.firstFrostSeason = season;
  changed = true;
}

if (changed) {
  writeJSON('alerts-log.json', log.slice(0, 300));
  saveState(state);
}
console.log(results.length ? `${results.length} alert(s)` : 'no alerts tonight');
