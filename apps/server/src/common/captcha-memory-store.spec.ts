import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import { Cookie, type SessionData } from 'express-session';
import { CaptchaMemoryStore } from './captcha-memory-store';

describe('CaptchaMemoryStore', () => {
  let store: CaptchaMemoryStore;
  beforeEach(() => {
    jest.useFakeTimers();
    store = new CaptchaMemoryStore(100, 2);
  });
  afterEach(() => {
    store.close();
    jest.useRealTimers();
  });
  const challenge = (): SessionData => ({
    cookie: new Cookie(),
    captcha: { text: 'aB9x', expiresAt: Date.now() + 100 },
  });

  it('automatically removes abandoned sessions without reading them', () => {
    store.set('abandoned', challenge());
    jest.advanceTimersByTime(100);
    store.length((error, length) => {
      expect(error).toBeNull();
      expect(length).toBe(0);
    });
  });

  it('bounds active sessions and returns isolated snapshots', () => {
    store.set('first', challenge());
    store.set('second', challenge());
    store.set('third', challenge());
    store.length((_error, length) => expect(length).toBe(2));
    store.get('first', (_error, data) => expect(data).toBeUndefined());
    store.get('second', (_error, data) => {
      data!.captcha!.text = 'changed';
    });
    store.get('second', (_error, data) =>
      expect(data?.captcha?.text).toBe('aB9x'),
    );
  });

  it('permits exactly one concurrent consumer and never revives a consumed session', async () => {
    const snapshot = challenge();
    store.set('one', snapshot);
    const results = await Promise.all([
      store.consumeCaptcha('one'),
      store.consumeCaptcha('one'),
    ]);
    expect(results.filter(Boolean)).toHaveLength(1);
    store.touch('one', snapshot);
    expect(await store.consumeCaptcha('one')).toBeUndefined();
  });

  it('rejects a challenge at expiry even before the cleanup timer runs', async () => {
    store.set('expired', {
      cookie: new Cookie(),
      captcha: { text: 'aB9x', expiresAt: Date.now() },
    });
    expect(await store.consumeCaptcha('expired')).toBeUndefined();
  });
});
