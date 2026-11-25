import { describe, expect, it, jest } from '@jest/globals';
import { CaptchaRedisStore } from './captcha-redis-store';

describe('CaptchaRedisStore atomic consumption contract', () => {
  it('uses a shared GETDEL operation so separate application stores consume only once', async () => {
    const values = new Map([
      [
        'nest-admin:captcha:shared',
        JSON.stringify({
          captcha: { text: 'aB9x', expiresAt: Date.now() + 1000 },
        }),
      ],
    ]);
    const getDel = jest.fn((key: string) => {
      const value = values.get(key) ?? null;
      values.delete(key);
      return Promise.resolve(value);
    });
    const client = { getDel } as unknown as CaptchaRedisStore['client'];
    const first = new CaptchaRedisStore(client);
    const second = new CaptchaRedisStore(client);
    const results = await Promise.all([
      first.consumeCaptcha('shared'),
      second.consumeCaptcha('shared'),
    ]);
    expect(results.filter(Boolean)).toEqual([
      { text: 'aB9x', expiresAt: expect.any(Number) },
    ]);
    expect(await first.consumeCaptcha('shared')).toBeUndefined();
  });

  it('propagates store failures instead of treating them as an invalid captcha', async () => {
    const error = new Error('Redis unavailable');
    const client = {
      getDel: jest.fn<() => Promise<string | null>>().mockRejectedValue(error),
    } as unknown as CaptchaRedisStore['client'];
    await expect(
      new CaptchaRedisStore(client).consumeCaptcha('one'),
    ).rejects.toBe(error);
  });
});
