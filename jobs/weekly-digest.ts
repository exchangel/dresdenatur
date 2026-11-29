// Friday 18:00 Berlin. Scheduled at 16:00 and 17:00 UTC; only the run in the Berlin 18:00 hour
// sends, and job-state.json stops a late duplicate from sending twice in the same week.
import { berlinToday, buildDigest, isBerlinHour, isoWeekKey, nextWeek } from '../src/lib/digest';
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
if (!FORCE && !isBerlinHour(now, 18)) {
  console.log('not 18:00 in Berlin, nothing to do');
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
