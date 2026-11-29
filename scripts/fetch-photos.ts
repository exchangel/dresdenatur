// Downloads the photos named in data/events.yaml and data/foraging.yaml from Wikimedia Commons
// and checks each license on the way. Only public domain, CC0, CC BY and CC BY-SA are allowed,
// and the author and license end up next to the photo in the app.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';
import { photoPath } from '../src/lib/schema';

const root = join(import.meta.dirname, '..');
const UA = { 'User-Agent': 'dresdenatur/1.0 (+https://github.com/exchangel/dresdenatur)' };
const ALLOWED = /^(public domain|pd|cc0|cc by(-sa)? \d)/i;

const files = new Set<string>();
for (const f of ['events.yaml', 'foraging.yaml']) {
  const items = parse(readFileSync(join(root, 'data', f), 'utf8')) as {
    photos?: { file: string }[];
  }[];
  for (const it of items) for (const p of it.photos ?? []) files.add(p.file);
}

const credFile = join(root, 'public', 'build-data', 'photo-credits.json');
const credits: Record<string, { artist: string; license: string; page: string }> = existsSync(
  credFile,
)
  ? JSON.parse(readFileSync(credFile, 'utf8'))
  : {};
mkdirSync(join(root, 'public', 'photos'), { recursive: true });

for (const file of files) {
  const out = join(root, 'public', photoPath(file));
  if (credits[file] && existsSync(out)) continue;
  const api =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo' +
    '&iiprop=url|extmetadata&iiurlwidth=500&titles=' +
    encodeURIComponent(`File:${file}`);
  const json = await (await fetch(api, { headers: UA })).json();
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
  const bytes = new Uint8Array(await (await fetch(info.thumburl, { headers: UA })).arrayBuffer());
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

writeFileSync(credFile, JSON.stringify(credits, null, 1) + '\n');
