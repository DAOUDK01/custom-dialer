import { Global, Module } from '@nestjs/common';
import { AuthController } from './auth.controller.js';
import { AuthService } from './auth.service.js';
import { CredentialsService } from './credentials.service.js';
import { JwtAuth } from './jwt-auth.provider.js';
import { PrismaRefreshTokenStore } from './prisma-refresh-token.store.js';

/**
 * Sign-in, token rotation and the bearer-token provider. AuthenticationModule
 * itself (global guard, TokenService, PasswordHasher) is configured in
 * AppModule, ahead of AuthorizationModule.
 */
@Global()
@Module({
  controllers: [AuthController],
  providers: [PrismaRefreshTokenStore, JwtAuth, CredentialsService, AuthService],
  exports: [CredentialsService, AuthService],
})
export class AuthModule {}
