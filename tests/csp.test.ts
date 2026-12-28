import { readFileSync } from 'node:fs';
import { expect, test } from 'vitest';
import { MIST_API } from '../src/lib/config';

// a host missing here fails silently in the built app: the page just stays empty
test('the built page may talk to every weather host', () => {
  const config = readFileSync('vite.config.ts', 'utf8');
  for (const url of [MIST_API, 'https://api.open-meteo.com', 'https://api.brightsky.dev'])
    expect(config).toContain(`'${new URL(url).origin}'`);
});
