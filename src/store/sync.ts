import { SYNC } from '../lib/config';
import { decrypt, encrypt, type Blob1 } from '../lib/crypto';
import { changedFrom, mergeRecords, type SyncRecord } from '../lib/merge';
import { delKV, getKV, setKV } from './db';
import { getState, onRecordsChanged, replaceRecords } from './state';

const API = 'https://api.github.com';

export interface SyncStatus {
  state: 'off' | 'idle' | 'running' | 'ok' | 'error';
  at?: string;
  message?: string;
}

let status: SyncStatus = { state: 'off' };
const listeners = new Set<(s: SyncStatus) => void>();
const setStatus = (s: SyncStatus) => {
  status = s;
  listeners.forEach((l) => l(s));
};
export const getSyncStatus = () => status;
export function onSyncStatus(l: (s: SyncStatus) => void) {
  listeners.add(l);
  return () => void listeners.delete(l);
}

interface Creds {
  token: string;
  passphrase: string;
}

// The token and passphrase stay in IndexedDB on this device and are never logged.
export async function getCreds(): Promise<Creds | null> {
  const c = await getKV<Creds>('syncCreds');
  return c?.token && c.passphrase ? c : null;
}

export async function saveCreds(c: Creds) {
  await setKV('syncCreds', c);
  setStatus({ state: 'idle' });
}

export async function forgetCreds() {
  await delKV('syncCreds');
  await delKV('gistId');
  setStatus({ state: 'off' });
}

async function gh(token: string, path: string, init: RequestInit = {}) {
  const res = await fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });
  if (!res.ok) throw new Error(`GitHub ${res.status}`);
  return res.json();
}

interface Gist {
  id: string;
  description: string;
  files: Record<string, { raw_url: string; content?: string; truncated?: boolean }>;
}

async function findGist(token: string): Promise<string | null> {
  const known = await getKV<string>('gistId');
  if (known) return known;
  for (let page = 1; page <= 5; page++) {
    const list: Gist[] = await gh(token, `/gists?per_page=100&page=${page}`);
    const hit = list.find((g) => g.description === SYNC.gistDescription && g.files[SYNC.gistFile]);
    if (hit) {
      await setKV('gistId', hit.id);
      return hit.id;
    }
    if (list.length < 100) break;
  }
  return null;
}

async function readRemote(token: string, id: string): Promise<Blob1 | null> {
  const g: Gist = await gh(token, `/gists/${id}`);
  const f = g.files[SYNC.gistFile];
  if (!f) return null;
  const text = f.truncated ? await (await fetch(f.raw_url)).text() : f.content;
  return text ? (JSON.parse(text) as Blob1) : null;
}

let running: Promise<void> | null = null;

export function syncNow(): Promise<void> {
  running ??= doSync().finally(() => (running = null));
  return running;
}

async function doSync() {
  const creds = await getCreds();
  if (!creds) {
    setStatus({ state: 'off' });
    return;
  }
  setStatus({ state: 'running' });
  try {
    const local = getState().records;
    let gistId = await findGist(creds.token);
    let remote: SyncRecord[] = [];
    let salt: string | undefined;
    if (gistId) {
      const blob = await readRemote(creds.token, gistId);
      if (blob) {
        remote = JSON.parse(await decrypt(blob, creds.passphrase));
        salt = blob.salt;
      }
    }
    const merged = mergeRecords(local, remote);
    const toLocal = changedFrom(local, merged);
    if (toLocal.length) await replaceRecords(toLocal);

    const remoteChanged = changedFrom(remote, merged).length > 0 || !gistId;
    if (remoteChanged) {
      const blob = await encrypt(JSON.stringify(merged), creds.passphrase, salt);
      const body = JSON.stringify({
        description: SYNC.gistDescription,
        files: { [SYNC.gistFile]: { content: JSON.stringify(blob) } },
        ...(gistId ? {} : { public: false }),
      });
      if (gistId) await gh(creds.token, `/gists/${gistId}`, { method: 'PATCH', body });
      else {
        const created: Gist = await gh(creds.token, '/gists', { method: 'POST', body });
        gistId = created.id;
        await setKV('gistId', gistId);
      }
    }
    const at = new Date().toISOString();
    await setKV('lastSync', at);
    setStatus({ state: 'ok', at });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    // AES-GCM fails without a message when the passphrase is wrong.
    setStatus({ state: 'error', message: msg || 'wrong passphrase?' });
  }
}

let timer: ReturnType<typeof setTimeout> | undefined;

export async function startSync() {
  const creds = await getCreds();
  const last = await getKV<string>('lastSync');
  setStatus(creds ? { state: last ? 'ok' : 'idle', at: last } : { state: 'off' });
  onRecordsChanged(() => {
    clearTimeout(timer);
    timer = setTimeout(() => void syncNow(), SYNC.debounceMs);
  });
  addEventListener('online', () => void syncNow());
  if (creds) void syncNow();
}

export function exportBackup(): string {
  return JSON.stringify(
    { app: 'dresdenatur', exportedAt: new Date().toISOString(), records: getState().records },
    null,
    1,
  );
}

export async function importBackup(text: string): Promise<number> {
  const json = JSON.parse(text) as { app?: string; records?: SyncRecord[] };
  if (json.app !== 'dresdenatur' || !Array.isArray(json.records)) throw new Error('not a backup');
  const local = getState().records;
  const merged = mergeRecords(local, json.records);
  const changed = changedFrom(local, merged);
  await replaceRecords(changed, true);
  return changed.length;
}
