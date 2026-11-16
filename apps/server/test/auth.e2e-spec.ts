import {
  afterEach,
  beforeAll,
  beforeEach,
  describe,
  expect,
  it,
} from '@jest/globals';
import type { INestApplication } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { argon2id, hash } from 'argon2';
import type { Server } from 'node:http';
import request from 'supertest';
import { AuthModule } from '../src/auth/auth.module';
import type { LoginAuthResponse } from '../src/auth/auth.service';
import { createValidationPipe } from '../src/common/validation.pipe';
import { User } from '../src/user/entities/user.entity';
import { createTestJwtService } from './support/jwt';
import { createUserRepositoryMock } from './support/user-repository.mock';

const credentials = { username: 'reviewUser', password: 'Review1!' };

describe('Authentication (HTTP regression)', () => {
  let app: INestApplication<Server>;
  let repository: ReturnType<typeof createUserRepositoryMock>;
  let passwordHash: string;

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
    repository.createQueryBuilder('user').getOne.mockResolvedValue(
      Object.assign(new User(), {
        id: 1,
        userName: credentials.username,
        password: passwordHash,
      }),
    );
    repository.createQueryBuilder.mockClear();

    const module = await Test.createTestingModule({ imports: [AuthModule] })
      .overrideProvider(getRepositoryToken(User))
      .useValue(repository)
      .overrideProvider(JwtService)
      .useValue(createTestJwtService())
      .compile();
    app = module.createNestApplication<INestApplication<Server>>({
      logger: false,
    });
    app.useGlobalPipes(createValidationPipe());
    await app.init();
  });

  afterEach(async () => {
    if (app) await app.close();
  });

  it.each([
    ['missing username', { password: credentials.password }],
    ['null username', { ...credentials, username: null }],
    ['empty username', { ...credentials, username: '' }],
    ['numeric username', { ...credentials, username: 123 }],
    ['object username', { ...credentials, username: {} }],
    ['array username', { ...credentials, username: ['reviewUser'] }],
    ['missing password', { username: credentials.username }],
    ['null password', { ...credentials, password: null }],
    ['empty password', { ...credentials, password: '' }],
    ['numeric password', { ...credentials, password: 123 }],
    ['object password', { ...credentials, password: {} }],
    ['array password', { ...credentials, password: ['Review1!'] }],
    ['boolean password', { ...credentials, password: false }],
    ['unexpected field', { ...credentials, role: 'admin' }],
  ])('rejects %s with 400 before querying users', async (_label, body) => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send(body)
      .expect(400);
    expect(repository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('returns a usable JWT without exposing the password or hash', async () => {
    const response = await request(app.getHttpServer())
      .post('/auth/login')
      .send(credentials)
      .expect(200);
    const body = response.body as LoginAuthResponse;

    expect(body).toEqual({
      status: 200,
      message: '登录成功',
      data: { id: 1, userName: credentials.username },
      token: expect.any(String),
    });
    expect(response.text).not.toContain(credentials.password);
    expect(response.text).not.toContain(passwordHash);

    await request(app.getHttpServer())
      .get('/auth/prifle')
      .set('Authorization', `Bearer ${body.token}`)
      .expect(200);
  });

  it('keeps incorrect string passwords as authentication failures', async () => {
    await request(app.getHttpServer())
      .post('/auth/login')
      .send({ ...credentials, password: 'Incorrect1!' })
      .expect(401);
  });
});
