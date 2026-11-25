import type { Request } from 'express';
import type { SessionData, Store } from 'express-session';

export const CAPTCHA_LENGTH = 4;
export const CAPTCHA_TTL_MS = 5 * 60 * 1000;

export interface CaptchaChallenge {
  text: string;
  expiresAt: number;
}

declare module 'express-session' {
  interface SessionData {
    captcha?: CaptchaChallenge;
  }
}

export interface CaptchaStore extends Store {
  consumeCaptcha(id: string): Promise<CaptchaChallenge | undefined>;
  close(): void | Promise<void>;
}

export async function saveCaptchaSession<T>(
  request: Request,
  update: (session: Pick<SessionData, 'captcha'>) => T,
): Promise<T> {
  const result = update(request.session);
  await new Promise<void>((resolve, reject) => {
    request.session.save((error: unknown) => {
      if (error)
        reject(
          error instanceof Error ? error : new Error('验证码会话保存失败'),
        );
      else resolve();
    });
  });
  return result;
}

export async function consumeCaptchaSession(request: Request) {
  const store = request.sessionStore;
  if (!isCaptchaStore(store))
    throw new Error('Captcha store must support atomic consumption');
  const captcha = await store.consumeCaptcha(request.sessionID);
  // 原子删除后丢弃请求快照，阻止 express-session 在响应结束时重新保存旧验证码。
  delete (request as Partial<Request>).session;
  return captcha;
}

function isCaptchaStore(store: Store): store is CaptchaStore {
  return (
    'consumeCaptcha' in store &&
    typeof store.consumeCaptcha === 'function' &&
    'close' in store &&
    typeof store.close === 'function'
  );
}
