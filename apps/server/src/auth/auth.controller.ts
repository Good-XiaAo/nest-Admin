import {
  Controller,
  Post,
  HttpCode,
  HttpStatus,
  Body,
  Get,
  UseGuards,
  Req,
} from '@nestjs/common';
import { AuthService, type LoginAuthResponse } from './auth.service';
import { AuthGuard, type AuthenticatedRequest } from './auth-guard/AuthGuard';
import { SignInDto } from './dto/sign-in.dto';
import type { Request } from 'express';
import { updateCaptchaSession } from '../common/captcha';

@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}
  @HttpCode(HttpStatus.OK)
  @Post('login')
  async signIn(
    @Body() signInDTO: SignInDto,
    @Req() request: Request,
  ): Promise<LoginAuthResponse> {
    const { username, password, code } = signInDTO;
    const captcha = await updateCaptchaSession(request, (session) => {
      const challenge = session.captcha;
      delete session.captcha;
      return challenge;
    });
    return this.authService.signIn(username, password, code, captcha);
  }
  @UseGuards(AuthGuard)
  @Get('profile')
  getProfile(@Req() request: AuthenticatedRequest) {
    return this.authService.getProfile(request.user.sub);
  }
}
