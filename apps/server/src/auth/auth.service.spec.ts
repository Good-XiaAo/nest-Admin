import { beforeAll, beforeEach, describe, expect, it } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { argon2id, hash } from 'argon2';
import { createTestJwtService } from '../../test/support/jwt';
import {
  createDatabaseError,
  createUserRepositoryMock,
} from '../../test/support/user-repository.mock';
import { User } from '../user/entities/user.entity';
import { UserService } from '../user/user.service';
import { AuthModule } from './auth.module';
import { AuthService } from './auth.service';

const input = { userName: 'reviewUser', password: 'Review1!' };
const unauthorized = {
  status: HttpStatus.UNAUTHORIZED,
  response: {
    statusCode: HttpStatus.UNAUTHORIZED,
    error: 'Unauthorized',
    message: '用户名或密码错误',
  },
};

describe('AuthService', () => {
  let service: AuthService;
  let userService: UserService;
  let jwtService: JwtService;
  let repository: ReturnType<typeof createUserRepositoryMock>;
  let passwordHash: string;

  beforeAll(async () => {
    passwordHash = await hash(input.password, {
      type: argon2id,
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });
  });

  beforeEach(async () => {
    repository = createUserRepositoryMock();
    jwtService = createTestJwtService();
    const module = await Test.createTestingModule({ imports: [AuthModule] })
      .overrideProvider(getRepositoryToken(User))
      .useValue(repository)
      .overrideProvider(JwtService)
      .useValue(jwtService)
      .compile();
    service = module.get(AuthService);
    userService = module.get(UserService);
  });

  it('authenticates a registered user with the plaintext password without exposing the hash', async () => {
    const registration = await userService.createUser(input);
    const user = Object.assign(new User(), registration.data, {
      password: repository.save.mock.calls[0][0].password,
    });
    const query = repository.createQueryBuilder('user');
    repository.createQueryBuilder.mockClear();
    query.getOne.mockResolvedValueOnce(user);

    const result = await service.signIn(input.userName, input.password);

    expect(result).toEqual({
      status: HttpStatus.OK,
      message: '登录成功',
      data: registration.data,
      token: expect.any(String),
    });
    const payload = await jwtService.verifyAsync<Record<string, unknown>>(
      result.token,
    );
    expect(payload).toEqual({
      sub: registration.data.id,
      username: input.userName,
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(result.data).not.toHaveProperty('password');
    expect(JSON.stringify(result)).not.toContain(user.password);
    expect(JSON.stringify(result)).not.toContain(input.password);
    expect(user.password).toMatch(/^\$argon2id\$/);
    expect(repository.createQueryBuilder).toHaveBeenCalledWith('user');
    expect(query.addSelect).toHaveBeenCalledWith('user.password');
    expect(query.where).toHaveBeenCalledWith('user.userName = :username', {
      username: input.userName,
    });
    expect(repository.findOneBy).not.toHaveBeenCalled();
  });

  it.each(['Incorrect1!', 'stored hash'])(
    'rejects %s with a 401 exception',
    async (password) => {
      repository.createQueryBuilder('user').getOne.mockResolvedValueOnce(
        Object.assign(new User(), {
          userName: input.userName,
          password: passwordHash,
        }),
      );

      await expect(
        service.signIn(
          input.userName,
          password === 'stored hash' ? passwordHash : password,
        ),
      ).rejects.toMatchObject({
        ...unauthorized,
        response: { ...unauthorized.response, message: '密码错误' },
      });
    },
  );

  it('rejects a missing user with a 401 exception', async () => {
    await expect(
      service.signIn('missingUser', input.password),
    ).rejects.toMatchObject(unauthorized);
  });

  it('preserves database errors instead of converting them to authentication failures', async () => {
    const error = createDatabaseError({ code: 'ECONNREFUSED' });
    repository.createQueryBuilder('user').getOne.mockRejectedValueOnce(error);

    await expect(service.signIn(input.userName, input.password)).rejects.toBe(
      error,
    );
  });

  it('keeps ordinary user lookups separate from the password-loading query', async () => {
    const user = Object.assign(new User(), { userName: input.userName });
    repository.findOneBy.mockResolvedValueOnce(user);

    await expect(userService.findOne(input.userName)).resolves.toBe(user);
    expect(user.password).toBeUndefined();
    expect(repository.findOneBy).toHaveBeenCalledWith({
      userName: input.userName,
    });
    expect(repository.createQueryBuilder).not.toHaveBeenCalled();
  });

  it('keeps USER_NOT_FOUND for missing users in ordinary user lookups', async () => {
    await expect(userService.findOne('missingUser')).rejects.toMatchObject({
      status: HttpStatus.NOT_FOUND,
      response: { code: 'USER_NOT_FOUND' },
    });
  });
});
