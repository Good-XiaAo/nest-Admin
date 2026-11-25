import {
  ConflictException,
  ForbiddenException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { CreateUserDto } from './dto/create-user.dto';
import { InjectRepository } from '@nestjs/typeorm';
import { QueryFailedError, Repository } from 'typeorm';
import { User, UserRole } from './entities/user.entity';
import { argon2id, hash } from 'argon2';
import * as svgCaptcha from 'svg-captcha';
import type { SessionData } from 'express-session';
import { CAPTCHA_LENGTH, CAPTCHA_TTL_MS } from '../common/captcha';

export type PublicUser = Omit<User, 'password'>;

export const toPublicUser = (user: User): PublicUser => ({
  id: user.id,
  userName: user.userName,
  nickname: user.nickname,
  email: user.email,
  phone: user.phone,
  avatar: user.avatar,
  role: user.role,
  isActive: user.isActive,
  lastLoginAt: user.lastLoginAt,
  createdAt: user.createdAt,
  updatedAt: user.updatedAt,
  deletedAt: user.deletedAt,
});

export interface CreateUserResponse {
  status: HttpStatus.OK;
  message: string;
  data: PublicUser;
}

@Injectable()
export class UserService {
  constructor(
    @InjectRepository(User)
    private readonly userRepository: Repository<User>,
  ) {}
  async createUser(createUserDto: CreateUserDto): Promise<CreateUserResponse> {
    const user = this.userRepository.create({
      userName: createUserDto.userName,
      password: await hash(createUserDto.password, {
        type: argon2id,
        memoryCost: 19456,
        timeCost: 2,
        parallelism: 1,
      }),
      nickname: createUserDto.nickname ?? null,
      email: createUserDto.email ?? null,
      phone: createUserDto.phone ?? null,
      avatar: createUserDto.avatar ?? null,
      role: UserRole.USER,
      isActive: true,
    });

    try {
      const savedUser = await this.userRepository.save(user);
      return {
        status: HttpStatus.OK,
        message: '创建成功',
        data: toPublicUser(savedUser),
      };
    } catch (error: unknown) {
      if (this.isDuplicateEntry(error)) {
        throw new ConflictException({
          statusCode: HttpStatus.CONFLICT,
          error: 'Conflict',
          code: 'USER_ALREADY_EXISTS',
          message: '用户名、邮箱或手机号已存在',
        });
      }
      throw error;
    }
  }

  private isDuplicateEntry(error: unknown): boolean {
    if (!(error instanceof QueryFailedError)) return false;

    const driverError: unknown = error.driverError;
    if (driverError === null || typeof driverError !== 'object') return false;

    return (
      ('code' in driverError && driverError.code === 'ER_DUP_ENTRY') ||
      ('errno' in driverError && driverError.errno === 1062)
    );
  }

  createCode(session: Pick<SessionData, 'captcha'>) {
    const captcha = svgCaptcha.create({
      size: CAPTCHA_LENGTH,
      fontSize: 50,
      width: 120,
      height: 38,
      background: '#cc9966',
    });
    session.captcha = {
      text: captcha.text,
      expiresAt: Date.now() + CAPTCHA_TTL_MS,
    };
    return captcha.data;
  }

  async findOne(username: string): Promise<User> {
    const user = await this.userRepository.findOneBy({ userName: username });
    if (!user) {
      throw new NotFoundException({
        statusCode: HttpStatus.NOT_FOUND,
        error: 'Not Found',
        code: 'USER_NOT_FOUND',
        message: '用户不存在',
      });
    }
    return user;
  }

  // 登录查询需要额外读取密码哈希
  async findForAuthentication(username: string): Promise<User | null> {
    return this.userRepository
      .createQueryBuilder('user')
      .addSelect('user.password')
      .where('user.userName = :username', { username })
      .getOne();
  }

  findPublicById(id: number): Promise<User | null> {
    return this.userRepository.findOneBy({ id });
  }

  async findOneForRequester(
    username: string,
    requesterId: number,
  ): Promise<PublicUser> {
    const requester = await this.findPublicById(requesterId);
    if (!requester?.isActive) {
      throw new UnauthorizedException('账号不可用，请重新登录');
    }
    const user = await this.findOne(username);
    if (requester.role !== UserRole.ADMIN && requester.id !== user.id) {
      throw new ForbiddenException('无权查看其他用户资料');
    }
    return toPublicUser(user);
  }
}
