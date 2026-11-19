import { Injectable, UnauthorizedException, HttpStatus } from '@nestjs/common';
import { verify } from 'argon2';
import {
  UserService,
  toPublicUser,
  type PublicUser,
} from '../user/user.service';
import { JwtService } from '@nestjs/jwt';
import type { CaptchaChallenge } from '../common/captcha';
export interface LoginAuthResponse {
  status: HttpStatus.OK;
  message: string;
  data: PublicUser;
  token: string;
}
@Injectable()
export class AuthService {
  constructor(
    private readonly userService: UserService,
    private readonly jwtService: JwtService,
  ) {}
  async signIn(
    username: string,
    pass: string,
    code: string,
    sessionCaptcha: unknown,
  ): Promise<LoginAuthResponse> {
    const captcha = sessionCaptcha as Partial<CaptchaChallenge> | null;
    if (
      typeof sessionCaptcha !== 'object' ||
      !captcha ||
      typeof captcha.text !== 'string' ||
      !captcha.text ||
      typeof captcha.expiresAt !== 'number' ||
      !Number.isFinite(captcha.expiresAt) ||
      captcha.expiresAt <= Date.now() ||
      typeof code !== 'string' ||
      captcha.text.toLowerCase() !== code.toLowerCase()
    ) {
      throw new UnauthorizedException('验证码错误或已过期，请刷新');
    }

    const user = await this.userService.findForAuthentication(username);

    if (!user || !user.isActive) {
      throw new UnauthorizedException('用户名或密码错误');
    }
    if (!(await verify(user.password, pass))) {
      throw new UnauthorizedException('用户名或密码错误');
    }

    return {
      status: HttpStatus.OK,
      message: '登录成功',
      data: toPublicUser(user),
      token: await this.jwtService.signAsync({
        sub: user.id,
        username: user.userName,
      }),
    };
  }

  async getProfile(id: number) {
    const user = await this.userService.findPublicById(id);
    if (!user || !user.isActive) {
      throw new UnauthorizedException('账号不可用，请重新登录');
    }
    return {
      status: HttpStatus.OK,
      message: '获取用户信息成功',
      data: toPublicUser(user),
    };
  }
}
