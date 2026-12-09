// Downloads the photos named in data/events.yaml, foraging.yaml and trees.yaml from Wikimedia Commons
// and checks each license on the way. Only public domain, CC0, CC BY and CC BY-SA are allowed,
// and the author and license end up next to the photo in the app.
import { existsSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';
import { parse } from 'yaml';
import { photoPath } from '../src/lib/schema';

const root = join(import.meta.dirname, '..');
const UA = { 'User-Agent': 'dresdenatur/1.0 (+https://github.com/exchangel/dresdenatur)' };
const ALLOWED = /^(public domain|pd|cc0|cc by(-sa)? \d)/i;

// Width of the saved photo. Tree photos fill the screen width, so they get more pixels. Every photo
// is cropped to 4:3 around the middle and saved as a small JPEG, so the cards all look alike.
const WIDTH: Record<string, number> = {
  'events.yaml': 500,
  'foraging.yaml': 500,
  'trees.yaml': 800,
};
const files = new Map<string, number>();
for (const [f, width] of Object.entries(WIDTH)) {
  const items = parse(readFileSync(join(root, 'data', f), 'utf8')) as {
    photos?: { file: string }[];
  }[];
  for (const it of items) for (const p of it.photos ?? []) files.set(p.file, width);
}

const credFile = join(root, 'public', 'build-data', 'photo-credits.json');
const credits: Record<string, { artist: string; license: string; page: string }> = existsSync(
  credFile,
)
  ? JSON.parse(readFileSync(credFile, 'utf8'))
  : {};
mkdirSync(join(root, 'public', 'photos'), { recursive: true });

const shrink = (input: Buffer, width: number) =>
  sharp(input)
    .rotate()
    .resize(width, Math.round((width * 3) / 4), { fit: 'cover' })
    .jpeg({ quality: 76, mozjpeg: true })
    .toBuffer();

for (const [file, width] of files) {
  const out = join(root, 'public', photoPath(file));
  if (credits[file] && existsSync(out)) continue;
  const api =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo' +
    `&iiprop=url|extmetadata&iiurlwidth=${width}&titles=` +
    encodeURIComponent(`File:${file}`);
  let res = await fetch(api, { headers: UA });
  for (let i = 0; res.status === 429 && i < 4; i++) {
    await new Promise((r) => setTimeout(r, 10_000 * (i + 1)));
    res = await fetch(api, { headers: UA });
  }
  const json = await res.json();
  const page = Object.values(json.query.pages)[0] as {
    imageinfo?: {
      thumburl: string;
      descriptionurl: string;
      extmetadata: Record<string, { value: string }>;
    }[];
  };
  const info = page.imageinfo?.[0];
  if (!info) throw new Error(`not found on Commons: ${file}`);
  const license = info.extmetadata.LicenseShortName?.value ?? '';
  if (!ALLOWED.test(license)) throw new Error(`${file} is "${license}", not allowed`);
  const raw = Buffer.from(await (await fetch(info.thumburl, { headers: UA })).arrayBuffer());
  const bytes = await shrink(raw, width);
  writeFileSync(out, bytes);
  credits[file] = {
    artist: (info.extmetadata.Artist?.value ?? '')
      .replace(/<[^>]+>/g, '')
      .replace(/\s+/g, ' ')
      .trim(),
    license,
    page: info.descriptionurl,
  };
  console.log(`${photoPath(file)}: ${license}, ${Math.round(bytes.length / 1024)} KB`);
  await new Promise((r) => setTimeout(r, 500));
}

// Photos downloaded before the crop rule get the same treatment.
for (const [file, width] of files) {
  const out = join(root, 'public', photoPath(file));
  const meta = await sharp(out).metadata();
  if (meta.width === width && meta.height === Math.round((width * 3) / 4)) continue;
  writeFileSync(out, await shrink(readFileSync(out), width));
  console.log(`${photoPath(file)}: cropped`);
}

// Drop photos that no data file names any more.
const keep = new Set([...files.keys()].map((f) => photoPath(f).replace('photos/', '')));
for (const f of Object.keys(credits)) if (!files.has(f)) delete credits[f];
for (const f of readdirSync(join(root, 'public', 'photos')))
  if (!keep.has(f)) {
    rmSync(join(root, 'public', 'photos', f));
    console.log(`photos/${f}: removed`);
  }

writeFileSync(credFile, JSON.stringify(credits, null, 1) + '\n');
