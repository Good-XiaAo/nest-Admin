import { beforeEach, describe, expect, it } from '@jest/globals';
import { HttpStatus } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { Test } from '@nestjs/testing';
import { getRepositoryToken } from '@nestjs/typeorm';
import { createTestJwtService } from '../../test/support/jwt';
import { createUserRepositoryMock } from '../../test/support/user-repository.mock';
import { createCaptchaRequest } from '../../test/support/session';
import { CAPTCHA_TTL_MS } from '../common/captcha';
import { User } from '../user/entities/user.entity';
import { UserService } from '../user/user.service';
import { AuthController } from './auth.controller';
import { AuthModule } from './auth.module';

describe('AuthController', () => {
  let controller: AuthController;
  let userService: UserService;
  let jwtService: JwtService;
  let repository: ReturnType<typeof createUserRepositoryMock>;

  beforeEach(async () => {
    repository = createUserRepositoryMock();
    jwtService = createTestJwtService();
    const module = await Test.createTestingModule({ imports: [AuthModule] })
      .overrideProvider(getRepositoryToken(User))
      .useValue(repository)
      .overrideProvider(JwtService)
      .useValue(jwtService)
      .compile();

    controller = module.get<AuthController>(AuthController);
    userService = module.get(UserService);
  });

  it('signs in a registered user through the configured module without exposing the password', async () => {
    const credentials = {
      username: 'reviewUser',
      password: 'Review1!',
      code: 'aB9x',
    };
    const registration = await userService.createUser({
      userName: credentials.username,
      password: credentials.password,
    });
    repository.createQueryBuilder('user').getOne.mockResolvedValueOnce(
      Object.assign(new User(), registration.data, {
        password: repository.save.mock.calls[0][0].password,
      }),
    );

    const request = await createCaptchaRequest({
      text: credentials.code,
      expiresAt: Date.now() + CAPTCHA_TTL_MS,
    });
    const result = await controller.signIn(credentials, request);
    expect(request.session).toBeUndefined();
    request.sessionStore.close();
    await expect(controller.signIn(credentials, request)).rejects.toMatchObject(
      {
        status: HttpStatus.UNAUTHORIZED,
        response: { message: '验证码错误或已过期，请刷新' },
      },
    );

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
      username: credentials.username,
      iat: expect.any(Number),
      exp: expect.any(Number),
    });
    expect(result.data).not.toHaveProperty('password');
    expect(JSON.stringify(result)).not.toContain(credentials.password);
    expect(JSON.stringify(result)).not.toContain(
      repository.save.mock.calls[0][0].password,
    );
  });
});
