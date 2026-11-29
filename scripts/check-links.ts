// Checks that every source URL in data/ still answers. Run by hand: npx tsx scripts/check-links.ts
import { readFileSync, readdirSync } from 'node:fs';
import { join } from 'node:path';

const dir = join(import.meta.dirname, '..', 'data');
const urls = new Set<string>();
for (const f of readdirSync(dir)) {
  const text = readFileSync(join(dir, f), 'utf8');
  for (const m of text.matchAll(/https?:\/\/[^\s"'\],]+/g)) urls.add(m[0]);
}

const bad: string[] = [];
await Promise.all(
  [...urls].map(async (u) => {
    try {
      let res = await fetch(u, {
        method: 'HEAD',
        redirect: 'follow',
        signal: AbortSignal.timeout(20000),
      });
      if (res.status >= 400)
        res = await fetch(u, { redirect: 'follow', signal: AbortSignal.timeout(20000) });
      if (res.status >= 400) bad.push(`${res.status} ${u}`);
    } catch (e) {
      bad.push(`ERR ${u} (${(e as Error).message})`);
    }
  }),
);
console.log(`${urls.size} links, ${bad.length} not reachable`);
for (const b of bad.sort()) console.log(`  ${b}`);
