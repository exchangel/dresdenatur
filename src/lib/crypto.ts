import { SYNC } from './config';

export interface Blob1 {
  v: 1;
  iter: number;
  salt: string; // base64
  iv: string;
  ciphertext: string;
}

const enc = new TextEncoder();
const dec = new TextDecoder();

export function toB64(bytes: Uint8Array): string {
  let s = '';
  for (const b of bytes) s += String.fromCharCode(b);
  return btoa(s);
}

export function fromB64(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export async function deriveKey(
  passphrase: string,
  salt: Uint8Array<ArrayBuffer>,
  iterations = SYNC.pbkdf2Iterations,
): Promise<CryptoKey> {
  const base = await crypto.subtle.importKey('raw', enc.encode(passphrase), 'PBKDF2', false, [
    'deriveKey',
  ]);
  return crypto.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    base,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

// Deriving the key takes a noticeable moment on a phone, so keep it per passphrase and salt.
const keyCache = new Map<string, Promise<CryptoKey>>();
function cachedKey(passphrase: string, salt: string, iter: number): Promise<CryptoKey> {
  const k = `${iter}:${salt}:${passphrase.length}:${passphrase}`;
  let p = keyCache.get(k);
  if (!p) {
    p = deriveKey(passphrase, fromB64(salt), iter);
    keyCache.set(k, p);
  }
  return p;
}

export async function encrypt(
  plaintext: string,
  passphrase: string,
  reuseSalt?: string,
  iterations = SYNC.pbkdf2Iterations,
): Promise<Blob1> {
  const salt = reuseSalt ?? toB64(crypto.getRandomValues(new Uint8Array(16)));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await cachedKey(passphrase, salt, iterations);
  const ct = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc.encode(plaintext));
  return { v: 1, iter: iterations, salt, iv: toB64(iv), ciphertext: toB64(new Uint8Array(ct)) };
}

export async function decrypt(blob: Blob1, passphrase: string): Promise<string> {
  if (blob.v !== 1) throw new Error(`unknown blob version ${blob.v}`);
  const key = await cachedKey(passphrase, blob.salt, blob.iter);
  const pt = await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: fromB64(blob.iv) },
    key,
    fromB64(blob.ciphertext),
  );
  return dec.decode(pt);
}
