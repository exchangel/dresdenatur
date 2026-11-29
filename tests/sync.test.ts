import { describe, expect, it } from 'vitest';
import { decrypt, encrypt } from '../src/lib/crypto';
import { changedFrom, mergeRecords, type SyncRecord } from '../src/lib/merge';

// Fewer iterations keep the test fast; the app uses SYNC.pbkdf2Iterations.
const ITER = 1000;

describe('crypto', () => {
  it('round-trips', async () => {
    const b = await encrypt('{"hello":"Dresden"}', 'correct horse', undefined, ITER);
    expect(b.v).toBe(1);
    expect(b.ciphertext).not.toContain('Dresden');
    expect(await decrypt(b, 'correct horse')).toBe('{"hello":"Dresden"}');
  });

  it('uses a fresh IV every write', async () => {
    const a = await encrypt('same', 'pw', undefined, ITER);
    const b = await encrypt('same', 'pw', a.salt, ITER);
    expect(a.salt).toBe(b.salt);
    expect(a.iv).not.toBe(b.iv);
    expect(a.ciphertext).not.toBe(b.ciphertext);
  });

  it('has a 16-byte salt and 12-byte IV', async () => {
    const b = await encrypt('x', 'pw', undefined, ITER);
    expect(atob(b.salt)).toHaveLength(16);
    expect(atob(b.iv)).toHaveLength(12);
  });

  it('fails with the wrong passphrase', async () => {
    const b = await encrypt('secret', 'right', undefined, ITER);
    await expect(decrypt(b, 'wrong')).rejects.toThrow();
  });

  it('defaults to at least 600,000 iterations', async () => {
    const { SYNC } = await import('../src/lib/config');
    expect(SYNC.pbkdf2Iterations).toBeGreaterThanOrEqual(600_000);
  });
});

const rec = (id: string, updatedAt: string, deviceId: string, extra: Partial<SyncRecord> = {}) =>
  ({
    id,
    kind: 'checkin',
    updatedAt,
    deviceId,
    data: { note: `${deviceId}@${updatedAt}` },
    ...extra,
  }) as SyncRecord;

describe('merge', () => {
  it('keeps the newest record', () => {
    const m = mergeRecords(
      [rec('a', '2027-01-01T10:00:00Z', 'pc')],
      [rec('a', '2027-01-01T11:00:00Z', 'phone')],
    );
    expect(m).toHaveLength(1);
    expect(m[0].deviceId).toBe('phone');
  });

  it('breaks ties by device id the same way on both sides', () => {
    const a = rec('a', '2027-01-01T10:00:00Z', 'aaa');
    const b = rec('a', '2027-01-01T10:00:00Z', 'bbb');
    expect(mergeRecords([a], [b])[0].deviceId).toBe('bbb');
    expect(mergeRecords([b], [a])[0].deviceId).toBe('bbb');
  });

  it('lets a newer delete win and keeps the tombstone', () => {
    const m = mergeRecords(
      [rec('a', '2027-01-01T10:00:00Z', 'pc')],
      [rec('a', '2027-01-02T10:00:00Z', 'phone', { deleted: true })],
    );
    expect(m[0].deleted).toBe(true);
  });

  it('lets a newer edit beat an older delete', () => {
    const m = mergeRecords(
      [rec('a', '2027-01-03T10:00:00Z', 'pc')],
      [rec('a', '2027-01-02T10:00:00Z', 'phone', { deleted: true })],
    );
    expect(m[0].deleted).toBeUndefined();
  });

  it('unions records from both sides', () => {
    const m = mergeRecords([rec('a', '1', 'pc')], [rec('b', '1', 'phone')]);
    expect(m.map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('reports what changed locally', () => {
    const local = [rec('a', '2027-01-01T10:00:00Z', 'pc')];
    const merged = mergeRecords(local, [
      rec('a', '2027-01-01T09:00:00Z', 'phone'),
      rec('b', '2027-01-01T09:00:00Z', 'phone'),
    ]);
    expect(changedFrom(local, merged).map((r) => r.id)).toEqual(['b']);
  });
});
