import { openDB, type IDBPDatabase } from 'idb';
import { newId } from './db';

// my own photos for the yearbook. they live in their own database, only on this device: too big
// for the encrypted sync file, and the checks stay untouched if anything goes wrong here.

export interface MyPhoto {
  id: string;
  check: string; // record id of the check it belongs to
  blob: Blob;
}

const LONGEST = 1600; // px, enough for half an a4 page in print

let dbp: Promise<IDBPDatabase> | null = null;
function db() {
  dbp ??= openDB('dresdenatur-photos', 1, {
    upgrade(d) {
      d.createObjectStore('photos', { keyPath: 'id' }).createIndex('check', 'check');
    },
  });
  return dbp;
}

export function fit(width: number, height: number, longest = LONGEST): [number, number] {
  const k = Math.min(1, longest / Math.max(width, height));
  return [Math.max(1, Math.round(width * k)), Math.max(1, Math.round(height * k))];
}

// drawing it again also drops the gps position a phone writes into the file
async function shrink(file: Blob): Promise<Blob> {
  const image = await createImageBitmap(file);
  const canvas = document.createElement('canvas');
  [canvas.width, canvas.height] = fit(image.width, image.height);
  canvas.getContext('2d')!.drawImage(image, 0, 0, canvas.width, canvas.height);
  image.close();
  return new Promise((done, fail) =>
    canvas.toBlob((b) => (b ? done(b) : fail(new Error('no image'))), 'image/jpeg', 0.85),
  );
}

export async function addPhoto(check: string, file: Blob): Promise<void> {
  await storePhoto(check, await shrink(file));
}

export async function storePhoto(check: string, blob: Blob): Promise<void> {
  await (await db()).put('photos', { id: newId('photo'), check, blob });
}

export async function photosOf(check: string): Promise<MyPhoto[]> {
  return (await db()).getAllFromIndex('photos', 'check', check);
}

export async function removePhoto(id: string): Promise<void> {
  await (await db()).delete('photos', id);
}

export async function removePhotosOf(check: string): Promise<void> {
  for (const p of await photosOf(check)) await removePhoto(p.id);
}
