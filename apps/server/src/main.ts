import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createValidationPipe } from './common/validation.pipe';
import session from 'express-session';
import { Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { readSecurityConfig } from './common/security-config';
import { createCaptchaStore } from './common/captcha-store';
import { CAPTCHA_TTL_MS } from './common/captcha';

async function bootstrap() {
  const config = readSecurityConfig();
  const store = await createCaptchaStore(config.redisUrl);
  try {
    const app = await NestFactory.create<NestExpressApplication>(AppModule);
    app.enableShutdownHooks();
    if (process.env.NODE_ENV === 'production') app.set('trust proxy', 1);
    app.getHttpServer().once('close', () => {
      void store.close();
    });
    app.useGlobalPipes(createValidationPipe());
    app.use(
      session({
        secret: config.sessionSecret,
        store,
        resave: false,
        saveUninitialized: false,
        name: 'nestAdmin-session-id',
        cookie: {
          httpOnly: true,
          sameSite: 'lax',
          secure: process.env.NODE_ENV === 'production',
          maxAge: CAPTCHA_TTL_MS,
        },
      }),
    );
    await app.listen(process.env.PORT ?? 3000);
  } catch (error) {
    await store.close();
    throw error;
  }
}
void bootstrap().catch((error: unknown) => {
  Logger.error(
    error instanceof Error ? error.message : 'Server startup failed',
  );
  process.exitCode = 1;
});
