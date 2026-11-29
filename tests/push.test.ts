import { describe, expect, it } from 'vitest';
import { parseSubscriptions } from '../jobs/common';

const sub = (n: number) => ({
  endpoint: `https://web.push.apple.com/abc${n}`,
  keys: { p256dh: `p${n}`, auth: `a${n}` },
});

describe('PUSH_SUBSCRIPTION secret', () => {
  it('takes a single subscription', () => {
    expect(parseSubscriptions(JSON.stringify(sub(1)))).toHaveLength(1);
  });

  it('takes the list the app copies, one per device', () => {
    expect(parseSubscriptions(JSON.stringify([sub(1), sub(2)])).map((s) => s.endpoint)).toEqual([
      sub(1).endpoint,
      sub(2).endpoint,
    ]);
  });

  it('drops entries without keys', () => {
    expect(parseSubscriptions(JSON.stringify([sub(1), { endpoint: 'x' }, null]))).toHaveLength(1);
  });
});
