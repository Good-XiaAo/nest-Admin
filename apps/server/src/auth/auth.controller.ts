import {
  Controller,
  Post,
  HttpCode,
  HttpStatus,
  Body,
  Get,
  UseGuards,
  Session,
} from '@nestjs/common';
import { AuthService, type LoginAuthResponse } from './auth.service';
import { AuthGuard } from './auth-guard/AuthGuard';
import { SignInDto } from './dto/sign-in.dto';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async signIn(
    @Body() signInDTO: SignInDto,
    @Session() session: Record<string, unknown>,
  ): Promise<LoginAuthResponse> {
    const { username, password, code } = signInDTO;
    const sessionCode = session.code;
    console.log(sessionCode);
    console.log('code' + code);
    return this.authService.signIn(username, password, code, sessionCode);
  }
  @UseGuards(AuthGuard)
  @Get('profile')
  getProfile() {
    return {
      status: HttpStatus.OK,
      message: '获取用户信息成功',
      data: {
        name: '测试接口',
        age: 18,
        sex: '男',
      },
    };
  }
}
