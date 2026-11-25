import { RedisStore } from 'connect-redis';
import { CAPTCHA_TTL_MS, type CaptchaStore } from './captcha';

export class CaptchaRedisStore extends RedisStore implements CaptchaStore {
  constructor(client: RedisStore['client']) {
    super({
      client,
      prefix: 'nest-admin:captcha:',
      ttl: CAPTCHA_TTL_MS / 1000,
      disableTouch: true,
    });
  }

  async consumeCaptcha(id: string) {
    // GETDEL 在存储层原子读取并删除，多个实例只能有一个获得验证码。
    const raw = await this.client.getDel(this.prefix + id);
    if (!raw) return;
    const data = await this.serializer.parse(raw);
    return data.captcha;
  }

  async close(): Promise<void> {
    if (this.client.isOpen) await this.client.close();
  }
}
