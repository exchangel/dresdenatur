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

export async function sendPhone(title: string, body: string, path = '') {
  const url = APP_URL + path;
  if (DRY) return console.log(`--- phone: ${title}\n${body}\n${url}`);
  const {
    NTFY_TOPIC,
    NTFY_SERVER,
    VAPID_PUBLIC_KEY,
    VAPID_PRIVATE_KEY,
    VAPID_SUBJECT,
    PUSH_SUBSCRIPTION,
  } = process.env;
  let sent = false;
  if (NTFY_TOPIC) {
    // Header values must be Latin-1; RFC 2047 encoding keeps umlauts and Turkish letters intact.
    const res = await fetch(`${NTFY_SERVER || 'https://ntfy.sh'}/${NTFY_TOPIC}`, {
      method: 'POST',
      body,
      headers: {
        Title: `=?UTF-8?B?${Buffer.from(title).toString('base64')}?=`,
        Click: url,
        Tags: 'deciduous_tree',
      },
    });
    console.log(`ntfy: ${res.status}`);
    sent = res.ok;
  }
  if (VAPID_PUBLIC_KEY && VAPID_PRIVATE_KEY && PUSH_SUBSCRIPTION) {
    webpush.setVapidDetails(VAPID_SUBJECT || APP_URL, VAPID_PUBLIC_KEY, VAPID_PRIVATE_KEY);
    await webpush.sendNotification(
      JSON.parse(PUSH_SUBSCRIPTION),
      JSON.stringify({ title, body, url }),
    );
    console.log('web push sent');
    sent = true;
  }
  if (!sent) console.log('phone skipped: no ntfy topic or push subscription');
}
