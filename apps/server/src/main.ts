import 'dotenv/config';
import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { createValidationPipe } from './common/validation.pipe';
import session from 'express-session';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  app.useGlobalPipes(createValidationPipe());
  app.use(
    session({
      secret: process.env.SESSION_SECRET ?? 'nestAdmin-session-secret',
      rolling: true,
      resave: false,
      saveUninitialized: false,
      name: 'nestAdmin-session-id',
      cookie: {
        httpOnly: true,
        sameSite: 'lax',
        maxAge: 1000 * 60 * 60 * 24,
      },
    }),
  );
  await app.listen(process.env.PORT ?? 3000);
}
void bootstrap();
