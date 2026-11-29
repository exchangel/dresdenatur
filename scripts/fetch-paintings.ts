// Downloads small copies of the paintings in data/painters.yaml from Wikimedia Commons and
// re-checks each file's license on the way. Anything that is not public domain stops the script.
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { parse } from 'yaml';

const root = join(import.meta.dirname, '..');
const UA = { 'User-Agent': 'dresdenatur/1.0 (+https://github.com/exchangel/dresdenatur)' };

interface Entry {
  commons_file: string;
  image: string;
}

const entries = parse(readFileSync(join(root, 'data', 'painters.yaml'), 'utf8')) as Entry[];
const files = new Map(entries.map((e) => [e.commons_file, e.image]));
const credits: Record<string, { file: string; license: string; artist: string; page: string }> = {};

for (const [file, image] of files) {
  const api =
    'https://commons.wikimedia.org/w/api.php?action=query&format=json&prop=imageinfo' +
    '&iiprop=url|extmetadata&iiurlwidth=900&titles=' +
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
  if (!/public domain|^pd/i.test(license)) throw new Error(`${file} is "${license}", not PD`);
  const bytes = new Uint8Array(await (await fetch(info.thumburl, { headers: UA })).arrayBuffer());
  mkdirSync(join(root, 'public', 'paintings'), { recursive: true });
  writeFileSync(join(root, 'public', image), bytes);
  credits[image] = {
    file,
    license,
    artist: (info.extmetadata.Artist?.value ?? '').replace(/<[^>]+>/g, '').trim(),
    page: info.descriptionurl,
  };
  console.log(`${image}: ${license}, ${Math.round(bytes.length / 1024)} KB`);
  await new Promise((r) => setTimeout(r, 500));
}

writeFileSync(
  join(root, 'public', 'build-data', 'painting-credits.json'),
  JSON.stringify(credits, null, 1),
);
