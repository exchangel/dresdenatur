import { openDB, type IDBPDatabase } from 'idb';
import type { RecordKind, SyncRecord } from '../lib/merge';

// Two stores: synced records (checks, ratings, routes, alert answers) and local key/value
// settings that never leave the device (token, passphrase, weights, language).
let dbp: Promise<IDBPDatabase> | null = null;

function db() {
  dbp ??= openDB('dresdenatur', 1, {
    upgrade(d) {
      d.createObjectStore('records', { keyPath: 'id' });
      d.createObjectStore('kv');
    },
  });
  return dbp;
}

export async function allRecords(): Promise<SyncRecord[]> {
  return (await db()).getAll('records');
}

export async function putRecords(recs: SyncRecord[]): Promise<void> {
  const tx = (await db()).transaction('records', 'readwrite');
  await Promise.all([...recs.map((r) => tx.store.put(r)), tx.done]);
}

export async function getKV<T>(key: string): Promise<T | undefined> {
  return (await db()).get('kv', key);
}

export async function setKV(key: string, value: unknown): Promise<void> {
  await (await db()).put('kv', value, key);
}

export async function delKV(key: string): Promise<void> {
  await (await db()).delete('kv', key);
}

export function newId(prefix: RecordKind | string): string {
  const r = crypto.getRandomValues(new Uint8Array(8));
  return `${prefix}_${Array.from(r, (b) => b.toString(16).padStart(2, '0')).join('')}`;
}
