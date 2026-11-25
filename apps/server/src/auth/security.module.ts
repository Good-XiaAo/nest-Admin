import { Module } from '@nestjs/common';
import { JwtModule } from '@nestjs/jwt';
import { AuthGuard } from './auth-guard/AuthGuard';
import { requiredSecret } from '../common/security-config';

@Module({
  imports: [
    JwtModule.registerAsync({
      useFactory: () => ({
        secret: requiredSecret('JWT_SECRET'),
        signOptions: { expiresIn: '1h' },
      }),
    }),
  ],
  providers: [AuthGuard],
  exports: [JwtModule, AuthGuard],
})
export class SecurityModule {}
