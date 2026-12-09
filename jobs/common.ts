import { readFileSync, writeFileSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import nodemailer from 'nodemailer';
import * as webpush from 'web-push';
import type { Bundle, Lang } from '../src/lib/schema';
import { ALERT_CONFIG } from '../src/lib/config';
import { fetchHourly, type Hourly } from '../src/lib/weather';

export const root = join(import.meta.dirname, '..');
export const buildData = join(root, 'public', 'build-data');
export const APP_URL = process.env.APP_URL ?? 'https://exchangel.github.io/dresdenatur/';
export const DRY = process.env.DRY_RUN === '1';
export const FORCE = process.env.FORCE === '1';
export const LANG = (
  ['en', 'de', 'tr'].includes(process.env.DIGEST_LANG ?? '') ? process.env.DIGEST_LANG : 'en'
) as Lang;

export function readJSON<T>(file: string, fallback: T): T {
  const p = join(buildData, file);
  return existsSync(p) ? (JSON.parse(readFileSync(p, 'utf8')) as T) : fallback;
}

export function writeJSON(file: string, data: unknown) {
  if (DRY) return console.log(`(dry run, not writing ${file})`);
  writeFileSync(join(buildData, file), JSON.stringify(data, null, 1) + '\n');
}

export const loadBundle = () => readJSON<Bundle>('data.json', null as unknown as Bundle);

export interface JobState {
  lastDigestWeek?: string;
  firstFrostSeason?: number;
  lastRefresh?: string;
  lastPopularityMonth?: string;
  lastSundayPicks?: string;
}
export const loadState = () => readJSON<JobState>('job-state.json', {});
export const saveState = (s: JobState) => writeJSON('job-state.json', s);

export interface AlertLogEntry {
  id: string;
  type: string;
  date: string;
  level: string;
  sentAt: string;
  values: Record<string, number>;
}

export async function weatherInputs(
  days: number,
): Promise<{ valley: Hourly; summit: Hourly; dresden: Hourly }> {
  const bundle = loadBundle();
  const bastei = bundle.places.find((p) => p.id === ALERT_CONFIG.seaOfClouds.viewpoints[0])!;
  const [valley, summit, dresden] = await fetchHourly(
    [
      ALERT_CONFIG.seaOfClouds.valley,
      { lat: bastei.coords[0], lon: bastei.coords[1] },
      ALERT_CONFIG.dresden,
    ],
    days,
    // The ice check looks back over the last few days.
    ALERT_CONFIG.iceDays.maxRun - 2,
  );
  return { valley, summit, dresden };
}

// Secrets come from GitHub Actions; a missing one just skips that channel.
export async function sendEmail(subject: string, text: string) {
  const { GMAIL_USER, GMAIL_APP_PASSWORD, MAIL_TO } = process.env;
  if (DRY) return console.log(`--- email: ${subject}\n${text}`);
  if (!GMAIL_USER || !GMAIL_APP_PASSWORD) return console.log('email skipped: no Gmail secrets');
  const t = nodemailer.createTransport({
    service: 'gmail',
    auth: { user: GMAIL_USER, pass: GMAIL_APP_PASSWORD },
  });
  await t.sendMail({ from: GMAIL_USER, to: MAIL_TO || GMAIL_USER, subject, text });
  console.log('email sent');
}

// true: reached at least one device. false: every device failed (worth trying again).
// null: nothing to do (dry run or push not set up).
export async function sendPhone(title: string, body: string, path = ''): Promise<boolean | null> {
  const url = APP_URL + path;
  if (DRY) {
    console.log(`--- phone: ${title}\n${body}\n${url}`);
    return null;
  }
  const { VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY, VAPID_SUBJECT, PUSH_SUBSCRIPTION } = process.env;
  if (!VAPID_PUBLIC_KEY || !VAPID_PRIVATE_KEY || !PUSH_SUBSCRIPTION) {
    console.log('push skipped: VAPID keys or PUSH_SUBSCRIPTION missing');
    return null;
  }
  webpush.setVapidDetails(VAPID_SUBJECT || APP_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
  const subs = parseSubscriptions(PUSH_SUBSCRIPTION);
  const payload = JSON.stringify({ title, body, url });
  let ok = 0;
  for (const [i, sub] of subs.entries()) {
    const where = `device ${i + 1}/${subs.length} (${new URL(sub.endpoint).host})`;
    try {
      // A day is plenty: a digest or alert that arrives later than that is useless anyway.
      await webpush.sendNotification(sub, payload, { TTL: 24 * 3600, urgency: 'high' });
      console.log(`push sent to ${where}`);
      ok++;
    } catch (e) {
      const code = (e as { statusCode?: number }).statusCode;
      if (code === 404 || code === 410)
        console.log(`push to ${where} gone (${code}): turn notifications on again in the app`);
      else console.log(`push to ${where} failed: ${code ?? ''} ${(e as Error).message}`);
    }
  }
  // A red run in Actions is the only way I notice that nothing arrives.
  if (ok === 0) process.exitCode = 1;
  return ok > 0;
}

// The secret holds one subscription or the list the app copies (one per device).
export function parseSubscriptions(raw: string): webpush.PushSubscription[] {
  const v = JSON.parse(raw) as webpush.PushSubscription | webpush.PushSubscription[];
  return (Array.isArray(v) ? v : [v]).filter((s) => s?.endpoint && s.keys?.p256dh && s.keys.auth);
}
