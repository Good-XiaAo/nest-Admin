import { randomUUID } from 'node:crypto';
import type { Request } from 'express';
import session from 'express-session';
import type { CaptchaChallenge } from '../../src/common/captcha';

export async function createCaptchaRequest(
  captcha: CaptchaChallenge,
): Promise<Request> {
  const request = {
    sessionID: randomUUID(),
    sessionStore: new session.MemoryStore(),
  } as Request;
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
