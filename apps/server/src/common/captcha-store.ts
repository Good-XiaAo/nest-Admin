import { Logger } from '@nestjs/common';
import { createClient } from 'redis';
import { CaptchaMemoryStore } from './captcha-memory-store';
import { CaptchaRedisStore } from './captcha-redis-store';
import type { CaptchaStore } from './captcha';

export async function createCaptchaStore(
  redisUrl?: string,
): Promise<CaptchaStore> {
  if (!redisUrl) return new CaptchaMemoryStore();
  const client = createClient({
    url: redisUrl,
    socket: {
      connectTimeout: 5000,
      reconnectStrategy: (retries) =>
        retries >= 3 ? new Error('Redis unavailable') : 250 * (retries + 1),
    },
  });
  client.on('error', (error: Error) =>
    Logger.warn(error.message, 'CaptchaStore'),
  );
  try {
    await client.connect();
    return new CaptchaRedisStore(client);
  } catch (error) {
    if (client.isOpen) client.destroy();
    throw error;
  }
}
