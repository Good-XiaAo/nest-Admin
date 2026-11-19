import type { Request } from 'express';
import type { SessionData } from 'express-session';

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

const sessionLocks = new Map<string, Promise<void>>();

/** 串行读写当前进程中同一会话的验证码，保存消费结果后再进行密码校验。 */
export async function updateCaptchaSession<T>(
  request: Request,
  update: (session: Pick<SessionData, 'captcha'>) => T,
): Promise<T> {
  const id = request.sessionID;
  const previous = sessionLocks.get(id) ?? Promise.resolve();
  let release!: () => void;
  const current = new Promise<void>((resolve) => {
    release = resolve;
  });
  sessionLocks.set(id, current);
  await previous;

  try {
    // 请求可能已提前载入旧会话，进入临界区后重新读取验证码，避免并发重放。
    const stored = await new Promise<SessionData | null | undefined>(
      (resolve, reject) => {
        request.sessionStore.get(id, (error: unknown, session) => {
          if (error)
            reject(
              error instanceof Error ? error : new Error('验证码会话读取失败'),
            );
          else resolve(session);
        });
      },
    );
    // 空请求保持原会话未修改，避免响应结束时自动保存旧会话快照。
    const session = { captcha: stored?.captcha };
    const result = update(session);
    if (!stored?.captcha && !session.captcha) return result;
    request.session.captcha = session.captcha;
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
  } finally {
    release();
    if (sessionLocks.get(id) === current) sessionLocks.delete(id);
  }
}
