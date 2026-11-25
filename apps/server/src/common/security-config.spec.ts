import { describe, expect, it } from '@jest/globals';
import { readSecurityConfig } from './security-config';

const secrets = { JWT_SECRET: 'j'.repeat(32), SESSION_SECRET: 's'.repeat(32) };

describe('Security configuration', () => {
  it.each(['JWT_SECRET', 'SESSION_SECRET'])(
    'rejects missing or blank %s',
    (key) => {
      for (const value of [undefined, '', '   ']) {
        expect(() => readSecurityConfig({ ...secrets, [key]: value })).toThrow(
          key,
        );
      }
    },
  );

  it('permits the bounded development store and requires Redis in production', () => {
    expect(readSecurityConfig(secrets).redisUrl).toBeUndefined();
    expect(() =>
      readSecurityConfig({ ...secrets, NODE_ENV: 'production' }),
    ).toThrow('REDIS_URL');
    expect(
      readSecurityConfig({
        ...secrets,
        NODE_ENV: 'production',
        REDIS_URL: 'redis://localhost:6379',
      }).redisUrl,
    ).toBe('redis://localhost:6379');
  });

  it('rejects short production secrets', () => {
    expect(() =>
      readSecurityConfig({
        ...secrets,
        NODE_ENV: 'production',
        JWT_SECRET: 'short',
        REDIS_URL: 'redis://localhost:6379',
      }),
    ).toThrow('JWT_SECRET');
  });
});
