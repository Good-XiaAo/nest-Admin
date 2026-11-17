import {
  Injectable,
  UnauthorizedException,
  HttpStatus,
  Body,
} from '@nestjs/common';
import { verify } from 'argon2';
import { UserService, type PublicUser } from '../user/user.service';
import { JwtService } from '@nestjs/jwt';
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
    sessionCode: unknown,
  ): Promise<LoginAuthResponse> {
    const user = await this.userService.findForAuthentication(username);

    if (!user) {
      throw new UnauthorizedException('用户名或密码错误');
    }
    const { password, ...result } = user;
    if (!(await verify(password, pass))) {
      throw new UnauthorizedException('密码错误');
    }
    if (
      typeof sessionCode !== 'string' ||
      !sessionCode ||
      sessionCode.toLocaleLowerCase() !== code.toLocaleLowerCase()
    ) {
      throw new UnauthorizedException('验证码错误');
    }

    return {
      status: HttpStatus.OK,
      message: '登录成功',
      data: result,
      token: await this.jwtService.signAsync({
        sub: user.id,
        username: user.userName,
      }),
    };
  }
}
