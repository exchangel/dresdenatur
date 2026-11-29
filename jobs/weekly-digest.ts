// Friday evening in Berlin. The workflow starts every 20 minutes between 18:00 and midnight;
// the first run that gets through sends, and job-state.json stops every later one.
import { berlinToday, buildDigest, inBerlinWindow, isoWeekKey, nextWeek } from '../src/lib/digest';
import { runAlerts, type AlertResult } from '../src/lib/alerts';
import { addDays } from '../src/lib/season';
import { digestText } from './digest-text';
import {
  APP_URL,
  FORCE,
  LANG,
  loadBundle,
  loadState,
  saveState,
  sendEmail,
  sendPhone,
  weatherInputs,
} from './common';

const now = new Date();
if (!FORCE && !inBerlinWindow(now, 18, 23, 5)) {
  console.log('not Friday evening in Berlin, nothing to do');
  process.exit(0);
}

const today = berlinToday(now);
const state = loadState();
const week = isoWeekKey(today);
if (!FORCE && state.lastDigestWeek === week) {
  console.log(`digest for ${week} already sent`);
  process.exit(0);
}

const bundle = loadBundle();
const { start, end } = nextWeek(today);

// Weather chances for next week from the same models as the daily alerts (the forecast reaches
// far enough: next Sunday is at most 10 days out).
let weather: AlertResult[] = [];
try {
  const inputs = await weatherInputs(11);
  for (let d = addDays(start, -1); d <= end; d = addDays(d, 1))
    weather.push(
      ...runAlerts(
        { ...inputs, firstFrostSent: state.firstFrostSeason === Number(d.slice(0, 4)) },
        d,
      ),
    );
} catch (e) {
  console.log(`weather skipped: ${e}`);
  weather = [];
}

const digest = buildDigest(bundle, today, weather);
const { subject, text, short } = digestText(digest, LANG, APP_URL);
await sendEmail(subject, text);
await sendPhone(subject, short);

saveState({ ...state, lastDigestWeek: week });
console.log(`digest ${week} done`);
