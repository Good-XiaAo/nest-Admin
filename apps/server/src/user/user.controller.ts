import {
  Controller,
  Get,
  Post,
  Body,
  Param,
  Req,
  Res,
  HttpCode,
  UseGuards,
} from '@nestjs/common';
import type { Request, Response } from 'express';
import { saveCaptchaSession } from '../common/captcha';
import { UserService } from './user.service';
import { CreateUserDto } from './dto/create-user.dto';
import {
  AuthGuard,
  type AuthenticatedRequest,
} from '../auth/auth-guard/AuthGuard';

@Controller('user')
export class UserController {
  constructor(private readonly userService: UserService) {}
  @Post()
  @HttpCode(200)
  createUser(@Body() createUserDto: CreateUserDto) {
    return this.userService.createUser(createUserDto);
  }
  @Get('code')
  async createCode(@Res() res: Response, @Req() request: Request) {
    const code = await saveCaptchaSession(request, (session) =>
      this.userService.createCode(session),
    );
    res.set('Cache-Control', 'no-store');
    res.type('image/svg+xml');
    res.send(code);
  }

  @UseGuards(AuthGuard)
  @Get(':username')
  findOne(
    @Param('username') username: string,
    @Req() request: AuthenticatedRequest,
  ) {
    return this.userService.findOneForRequester(username, request.user.sub);
  }
}
