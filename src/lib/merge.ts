export type RecordKind = 'checkin' | 'rating' | 'alert_answer' | 'route' | 'push';

export interface SyncRecord<T = unknown> {
  id: string;
  kind: RecordKind;
  updatedAt: string; // ISO timestamp
  deviceId: string;
  deleted?: boolean; // tombstone, kept so the delete wins on other devices
  data: T;
}

// Newest updatedAt wins; on a tie the larger deviceId wins, so every device picks the same record.
export function newer(a: SyncRecord, b: SyncRecord): SyncRecord {
  if (a.updatedAt !== b.updatedAt) return a.updatedAt > b.updatedAt ? a : b;
  return a.deviceId >= b.deviceId ? a : b;
}

export function mergeRecords(local: SyncRecord[], remote: SyncRecord[]): SyncRecord[] {
  const byId = new Map<string, SyncRecord>();
  for (const r of [...local, ...remote]) {
    const cur = byId.get(r.id);
    byId.set(r.id, cur ? newer(cur, r) : r);
  }
  return [...byId.values()].sort((a, b) => a.id.localeCompare(b.id));
}

// Which merged records differ from what this device has, so only those are written back.
export function changedFrom(local: SyncRecord[], merged: SyncRecord[]): SyncRecord[] {
  const l = new Map(local.map((r) => [r.id, r]));
  return merged.filter((m) => {
    const x = l.get(m.id);
    return !x || x.updatedAt !== m.updatedAt || x.deviceId !== m.deviceId;
  });
}
