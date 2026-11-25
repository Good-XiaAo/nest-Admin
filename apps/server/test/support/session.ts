import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import session from 'express-session';
import type { CaptchaChallenge } from '../../src/common/captcha';
import { CaptchaMemoryStore } from '../../src/common/captcha-memory-store';

export async function createCaptchaRequest(
  captcha: CaptchaChallenge,
): Promise<Request & { sessionStore: CaptchaMemoryStore }> {
  const request = {
    sessionID: randomUUID(),
    sessionStore: new CaptchaMemoryStore(),
  } as unknown as Request & { sessionStore: CaptchaMemoryStore };
  request.sessionStore.createSession(request, {
    cookie: new session.Cookie(),
    captcha,
  });
  await new Promise<void>((resolve, reject) => {
    request.session.save((error?: Error | null) => {
      if (error) reject(error);
      else resolve();
    });
  });
  return request;
}
