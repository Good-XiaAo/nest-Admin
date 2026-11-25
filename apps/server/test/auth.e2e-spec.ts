import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
  jest,
} from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { argon2id, hash } from 'argon2';
import type { Server } from 'node:http';
import session, { type SessionData } from 'express-session';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module';
import type { LoginAuthResponse } from '../src/auth/auth.service';
import { CAPTCHA_TTL_MS } from '../src/common/captcha';
import { createValidationPipe } from '../src/common/validation.pipe';
import { User, UserRole } from '../src/user/entities/user.entity';
import { UserService } from '../src/user/user.service';
import { createTestJwtService } from './support/jwt';
import { createUserRepositoryMock } from './support/user-repository.mock';
import { CaptchaMemoryStore } from '../src/common/captcha-memory-store';

const credentials = {
  username: 'reviewUser',
  password: 'Review1!',
  code: 'aB9x',
};

describe('Authentication (HTTP regression)', () => {
  let app: INestApplication<Server>;
  let repository: ReturnType<typeof createUserRepositoryMock>;
  let passwordHash: string;
  let user: User;
  let store: CaptchaMemoryStore;
  let client: ReturnType<typeof request.agent>;
  let currentCode: string;

  beforeAll(async () => {
    passwordHash = await hash(credentials.password, {
      type: argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  });

  beforeEach(async () => {
    repository = createUserRepositoryMock();
    user = Object.assign(new User(), {
      id: 1,
      userName: credentials.username,
      password: passwordHash,
      role: UserRole.USER,
      isActive: true,
    });
    repository.createQueryBuilder('user').getOne.mockResolvedValue(user);
    repository.createQueryBuilder.mockClear();
    repository.findOneBy.mockResolvedValue(user);
    const module = await Test.createTestingModule({ imports: [AuthModule] })
      .overrideProvider(getRepositoryToken(User))
      .useValue(repository)
      .overrideProvider(JwtService)
      .useValue(createTestJwtService())
      .compile();
    let generation = 0;
    jest
      .spyOn(module.get(UserService), 'createCode')
      .mockImplementation((session) => {
        currentCode = generation++ % 2 === 0 ? 'aB9x' : 'zY8w';
        session.captcha = {
          text: currentCode,
          expiresAt: Date.now() + CAPTCHA_TTL_MS,
        };
        return `<svg xmlns="http://www.w3.org/2000/svg"><text>${currentCode}</text></svg>`;
      });
    app = module.createNestApplication<INestApplication<Server>>({
      logger: false,
    });
    store = new CaptchaMemoryStore();
    app.use(
      session({
        secret: 'authentication-regression-session-secret',
        name: 'nestAdmin-session-id',
        store,
        resave: false,
        saveUninitialized: false,
        cookie: {
          maxAge: CAPTCHA_TTL_MS,
          httpOnly: true,
          sameSite: 'lax',
        },
      }),
    );
    app.useGlobalPipes(createValidationPipe());
    await app.init();
    client = request.agent(app.getHttpServer());
  });

  afterEach(async () => {
    if (app) await app.close();
    store?.close();
    jest.restoreAllMocks();
  });

  const fetchCaptcha = async () => {
    const response = await client.get('/user/code').expect(200);
    expect(response.headers['content-type']).toContain('image/svg+xml');
    expect(response.headers['cache-control']).toBe('no-store');
    expect(response.headers['set-cookie']?.[0]).toContain('HttpOnly');
    return { ...credentials, code: currentCode };
  };

  it.each([
    [
      'missing username',
      { password: credentials.password, code: credentials.code },
    ],
    ['null username', { ...credentials, username: null }],
    ['empty username', { ...credentials, username: '' }],
    ['whitespace username', { ...credentials, username: '   ' }],
    ['numeric username', { ...credentials, username: 123 }],
    ['object username', { ...credentials, username: {} }],
    ['array username', { ...credentials, username: ['reviewUser'] }],
    [
      'missing password',
      { username: credentials.username, code: credentials.code },
    ],
    ['null password', { ...credentials, password: null }],
    ['empty password', { ...credentials, password: '' }],
    ['numeric password', { ...credentials, password: 123 }],
    ['object password', { ...credentials, password: {} }],
    ['array password', { ...credentials, password: ['Review1!'] }],
    ['boolean password', { ...credentials, password: false }],
    [
      'missing code',
      { username: credentials.username, password: credentials.password },
    ],
    ['numeric code', { ...credentials, code: 1234 }],
    ['invalid code length', { ...credentials, code: 'abc' }],
    ['unexpected field', { ...credentials, remember: true }],
    [
      'old frontend contract',
      { userName: 'reviewUser', password: 'Review1!', captcha: 'aB9x' },
    ],
  ])('rejects %s with 400 before querying users', async (_label, body) => {
    await fetchCaptcha();
    const response = await client.post('/auth/login').send(body).expect(400);
    expect(Array.isArray((response.body as { message: unknown }).message)).toBe(
      true,
    );
    expect(repository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('returns a usable JWT and the current profile without exposing private fields', async () => {
    const input = await fetchCaptcha();
    const response = await client.post('/auth/login').send(input).expect(200);
    const body = response.body as LoginAuthResponse;
    expect(body).toMatchObject({
      status: 200,
      message: '登录成功',
      data: { id: 1, userName: credentials.username, isActive: true },
      token: expect.any(String),
    });
    expect(response.text).not.toContain(credentials.password);
    expect(response.text).not.toContain(passwordHash);
    const profile = await client
      .get('/auth/profile')
      .set('Authorization', `Bearer ${body.token}`)
      .expect(200);
    expect(
      (profile.body as Pick<LoginAuthResponse, 'data'>).data,
    ).toMatchObject({
      id: 1,
      userName: credentials.username,
    });
    expect(profile.text).not.toContain(passwordHash);
    expect(repository.findOneBy).toHaveBeenCalledWith({ id: 1 });
  });

  it('accepts trimmed usernames and case-insensitive captchas without trimming passwords', async () => {
    const input = await fetchCaptcha();
    await client
      .post('/auth/login')
      .send({ ...input, username: ' reviewUser ', code: ' Ab9X ' })
      .expect(200);
    const fresh = await fetchCaptcha();
    await client
      .post('/auth/login')
      .send({ ...fresh, password: ' Review1! ' })
      .expect(401);
  });

  it('consumes the captcha even when the password is incorrect', async () => {
    const input = await fetchCaptcha();
    const wrong = await client
      .post('/auth/login')
      .send({ ...input, password: 'Incorrect1!' })
      .expect(401);
    expect((wrong.body as { message: string }).message).toBe(
      '用户名或密码错误',
    );
    const replay = await client.post('/auth/login').send(input).expect(401);
    expect((replay.body as { message: string }).message).toContain('验证码');
  });

  it('rejects a disabled account and denies its previously issued token', async () => {
    const input = await fetchCaptcha();
    const response = await client.post('/auth/login').send(input).expect(200);
    const body = response.body as LoginAuthResponse;
    user.isActive = false;
    const fresh = await fetchCaptcha();
    const rejected = await client.post('/auth/login').send(fresh).expect(401);
    expect(rejected.body).not.toHaveProperty('token');
    await client
      .get('/auth/profile')
      .set('Authorization', `Bearer ${body.token}`)
      .expect(401);
  });

  it('permits only one of two concurrent login requests using the same captcha', async () => {
    const input = await fetchCaptcha();
    const save = jest.spyOn(store, 'set');
    const destroy = jest.spyOn(store, 'destroy');
    const responses = await Promise.all([
      client.post('/auth/login').send(input),
      client.post('/auth/login').send(input),
    ]);
    expect(responses.map(({ status }) => status).sort()).toEqual([200, 401]);
    expect(repository.createQueryBuilder).toHaveBeenCalledTimes(1);
    expect(save).not.toHaveBeenCalled();
    expect(destroy).toHaveBeenCalledTimes(1);
  });

  it('invalidates the previous captcha when refreshed and permits retry with a new captcha', async () => {
    const old = await fetchCaptcha();
    await fetchCaptcha();
    await client.post('/auth/login').send(old).expect(401);
    const fresh = await fetchCaptcha();
    await client.post('/auth/login').send(fresh).expect(200);
  });

  it('keeps a fresh captcha usable when the previous login response arrives late', async () => {
    const input = await fetchCaptcha();
    let release!: (value: User) => void;
    let started!: () => void;
    const waiting = new Promise<User>((resolve) => {
      release = resolve;
    });
    const entered = new Promise<void>((resolve) => {
      started = resolve;
    });
    repository.createQueryBuilder('user').getOne.mockImplementationOnce(() => {
      started();
      return waiting;
    });
    const pending = client
      .post('/auth/login')
      .send(input)
      .then((response) => response);
    await entered;
    const fresh = await fetchCaptcha();
    release(user);
    const response = await pending;
    expect(response.status).toBe(200);
    expect(response.headers['set-cookie']).toBeUndefined();
    await client.post('/auth/login').send(fresh).expect(200);
  });

  it('rejects an expired captcha before querying the user', async () => {
    const input = await fetchCaptcha();
    const sessions = await new Promise<Record<string, SessionData>>(
      (resolve, reject) => {
        store.all((error: Error | null, sessions) => {
          if (error) reject(error);
          else resolve(sessions ?? {});
        });
      },
    );
    const id = Object.keys(sessions)[0];
    sessions[id].captcha!.expiresAt = Date.now() - 1;
    await new Promise<void>((resolve, reject) => {
      store.set(id, sessions[id], (error?: Error | null) => {
        if (error) reject(error);
        else resolve();
      });
    });
    await client.post('/auth/login').send(input).expect(401);
    expect(repository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('requires the captcha session cookie and a valid Bearer token for the profile', async () => {
    const input = await fetchCaptcha();
    await request(app.getHttpServer())
      .post('/auth/login')
      .send(input)
      .expect(401);
    await client.get('/auth/profile').expect(401);
    await client
      .get('/auth/profile')
      .set('Authorization', 'Bearer invalid')
      .expect(401);
  });

  it('does not persist empty sessions for login requests without captcha cookies', async () => {
    const save = jest.spyOn(store, 'set');
    for (let attempt = 0; attempt < 3; attempt++) {
      await request(app.getHttpServer())
        .post('/auth/login')
        .send(credentials)
        .expect(401);
    }
    expect(save).not.toHaveBeenCalled();
    expect(repository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('does not save the session again when replaying a consumed captcha', async () => {
    const input = await fetchCaptcha();
    await client.post('/auth/login').send(input).expect(200);
    const save = jest.spyOn(store, 'set');
    await client.post('/auth/login').send(input).expect(401);
    expect(save).not.toHaveBeenCalled();
  });
});
