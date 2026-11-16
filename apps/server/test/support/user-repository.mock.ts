import { jest } from '@jest/globals';
import { QueryFailedError } from 'typeorm';
import type { DeepPartial, Repository } from 'typeorm';
import { User } from '../../src/user/entities/user.entity';

export interface AuthenticationQueryBuilderMock {
  addSelect: jest.Mock<(selection: string) => AuthenticationQueryBuilderMock>;
  where: jest.Mock<
    (
      condition: string,
      parameters: { username: string },
    ) => AuthenticationQueryBuilderMock
  >;
  getOne: jest.Mock<() => Promise<User | null>>;
}

export interface UserRepositoryMock {
  create: jest.Mock<(data: DeepPartial<User>) => User>;
  save: jest.Mock<(user: User) => Promise<User>>;
  findOneBy: jest.Mock<Repository<User>['findOneBy']>;
  createQueryBuilder: jest.Mock<
    (alias: string) => AuthenticationQueryBuilderMock
  >;
}

export function createUserRepositoryMock(): UserRepositoryMock {
  let nextId = 1;
  const queryBuilder: AuthenticationQueryBuilderMock = {
    addSelect: jest
      .fn<AuthenticationQueryBuilderMock['addSelect']>()
      .mockReturnThis(),
    where: jest.fn<AuthenticationQueryBuilderMock['where']>().mockReturnThis(),
    getOne: jest
      .fn<AuthenticationQueryBuilderMock['getOne']>()
      .mockResolvedValue(null),
  };
  return {
    findOneBy: jest.fn<Repository<User>['findOneBy']>().mockResolvedValue(null),
    createQueryBuilder: jest
      .fn<UserRepositoryMock['createQueryBuilder']>()
      .mockReturnValue(queryBuilder),
    create: jest
      .fn<(data: DeepPartial<User>) => User>()
      .mockImplementation((data) => Object.assign(new User(), data)),
    save: jest.fn<(user: User) => Promise<User>>().mockImplementation((user) =>
      Promise.resolve(
        Object.assign(new User(), user, {
          id: nextId++,
          lastLoginAt: null,
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          updatedAt: new Date('2026-01-01T00:00:00.000Z'),
          deletedAt: null,
        }),
      ),
    ),
  };
}

export function createDatabaseError(
  details: { code?: string; errno?: number },
  message = 'Database query failed',
) {
  return new QueryFailedError(
    'INSERT INTO users (...) VALUES (...)',
    ['sensitive-value'],
    Object.assign(new Error(message), details),
  );
}
