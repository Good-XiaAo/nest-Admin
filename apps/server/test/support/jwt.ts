import { JwtService } from '@nestjs/jwt';

export function createTestJwtService(): JwtService {
  return new JwtService({
    secret: 'nest-admin-auth-tests-only-secret',
    signOptions: { expiresIn: '1h' },
  });
}
