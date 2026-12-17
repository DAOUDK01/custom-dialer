import { Injectable } from '@nestjs/common';
import { AuthenticationRegistry, JwtBearerProvider, type JwtClaims } from '@nestjs/authentication';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from './auth.types.js';

/**
 * Authenticates `Authorization: Bearer <access token>`. The token only proves
 * who the caller is; everything else (role, company, active flag) is read
 * fresh from the database on every request.
 */
@Injectable()
export class JwtAuth extends JwtBearerProvider<AuthUser> {
  constructor(
    private readonly prisma: PrismaService,
    registry: AuthenticationRegistry,
  ) {
    super(); // verifies with the module's accessToken options
    registry.registerProvider(this, { order: 1 });
  }

  protected async validate({ sub, iat }: JwtClaims): Promise<AuthUser | null> {
    if (!sub) return null;
    const user = await this.prisma.user.findFirst({
      where: { id: sub, isActive: true, company: { status: 'ACTIVE' } },
      select: {
        id: true,
        companyId: true,
        role: true,
        email: true,
        firstName: true,
        lastName: true,
        passwordChangedAt: true,
      },
    });
    if (!user) return null;

    // A password change or reset ends every access token issued before it.
    if (typeof iat === 'number' && Math.floor(user.passwordChangedAt.getTime() / 1000) > iat) {
      return null;
    }

    const { passwordChangedAt: _ignored, ...authUser } = user;
    return authUser;
  }
}
