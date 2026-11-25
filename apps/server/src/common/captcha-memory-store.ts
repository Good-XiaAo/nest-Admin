import { Store, type SessionData } from 'express-session';
import { CAPTCHA_TTL_MS, type CaptchaStore } from './captcha';

type SessionCallback = (
  error: Error | null,
  session?: SessionData | null,
) => void;

/** 开发环境使用：固定 TTL、定时清理和容量上限。生产环境使用 Redis。 */
export class CaptchaMemoryStore extends Store implements CaptchaStore {
  private readonly entries = new Map<
    string,
    { value: string; expiresAt: number }
  >();
  private readonly timer: NodeJS.Timeout;

  constructor(
    private readonly ttlMs = CAPTCHA_TTL_MS,
    private readonly maxEntries = 10000,
  ) {
    super();
    this.timer = setInterval(() => this.prune(), Math.min(ttlMs, 60000));
    this.timer.unref();
  }

  private prune() {
    for (const [id, entry] of this.entries) {
      if (entry.expiresAt <= Date.now()) this.entries.delete(id);
    }
  }

  private read(id: string): SessionData | undefined {
    const entry = this.entries.get(id);
    if (!entry) return;
    if (entry.expiresAt <= Date.now()) {
      this.entries.delete(id);
      return;
    }
    return JSON.parse(entry.value) as SessionData;
  }

  get(id: string, callback: SessionCallback): void {
    callback(null, this.read(id));
  }

  set(
    id: string,
    data: SessionData,
    callback?: (error?: Error | null) => void,
  ): void {
    this.prune();
    this.entries.delete(id);
    if (this.entries.size >= this.maxEntries) {
      for (const oldest of this.entries.keys()) {
        this.entries.delete(oldest);
        break;
      }
    }
    this.entries.set(id, {
      value: JSON.stringify(data),
      expiresAt: Math.min(
        Date.now() + this.ttlMs,
        data.captcha?.expiresAt ?? Infinity,
      ),
    });
    callback?.();
  }

  destroy(id: string, callback?: (error?: Error | null) => void): void {
    this.entries.delete(id);
    callback?.();
  }

  // 验证码采用固定过期时间；其他请求不延长其生命周期，也不能复活已消费的会话。
  touch(_id: string, _data: SessionData, callback?: () => void): void {
    callback?.();
  }

  all(
    callback: (
      error: Error | null,
      sessions: Record<string, SessionData>,
    ) => void,
  ): void {
    this.prune();
    const sessions: Record<string, SessionData> = {};
    for (const id of this.entries.keys()) sessions[id] = this.read(id)!;
    callback(null, sessions);
  }

  consumeCaptcha(id: string) {
    const data = this.read(id);
    if (data) this.destroy(id);
    return Promise.resolve(data?.captcha);
  }

  length(callback: (error: Error | null, length: number) => void): void {
    callback(null, this.entries.size);
  }

  close(): void {
    clearInterval(this.timer);
  }
}
