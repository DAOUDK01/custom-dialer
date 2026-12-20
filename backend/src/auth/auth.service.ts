import { createHash } from 'node:crypto';
import { ConflictException, Injectable, UnauthorizedException } from '@nestjs/common';
import { AuthenticationStorage, TokenService } from '@nestjs/authentication';
import { AuditService } from '../audit/audit.service.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../database/prisma.service.js';
import { sessionUserSelect, type SessionUserView } from '../users/user.view.js';
import type { SignupInput } from './auth.schemas.js';
import { CredentialsService } from './credentials.service.js';

export interface SignedIn {
  accessToken: string;
  expiresIn: number;
  refreshToken: string;
  user: SessionUserView;
}

const INVALID = 'Invalid email or password';

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly credentials: CredentialsService,
    private readonly tokens: TokenService,
    private readonly storage: AuthenticationStorage,
    private readonly audit: AuditService,
  ) {}

  async login(email: string, password: string, meta: RequestMeta): Promise<SignedIn> {
    const verified = await this.credentials.verify(email, password);
    if (!verified) {
      // Same answer for unknown email, wrong password, inactive user or suspended company.
      throw new UnauthorizedException(INVALID);
    }

    const tokens = await this.tokens.issue(verified.id, { method: 'password' });
    const user = await this.prisma.user.update({
      where: { id: verified.id },
      data: { lastLoginAt: new Date() },
      select: sessionUserSelect,
    });

    await this.audit.recordSafe({
      companyId: user.companyId,
      actorUserId: user.id,
      action: 'auth.login',
      entityType: 'user',
      entityId: user.id,
      meta,
    });

    return { ...tokens, user };
  }

  /**
   * Public sign-up: creates a new company with the caller as its admin, then
   * signs them in. The company handle comes from the name, with a numeric
   * suffix when it is taken.
   */
  async signup(input: SignupInput, meta: RequestMeta): Promise<SignedIn> {
    const passwordHash = await this.credentials.hash(input.password);
    let userId: string;
    try {
      userId = await this.prisma.$transaction(async (tx) => {
        const slug = await uniqueSlug(input.companyName, (s) =>
          tx.company.findUnique({ where: { slug: s }, select: { id: true } }).then(Boolean),
        );
        const company = await tx.company.create({ data: { name: input.companyName, slug } });
        const user = await tx.user.create({
          data: {
            companyId: company.id,
            email: input.email,
            passwordHash,
            role: 'ADMIN',
            firstName: input.firstName,
            lastName: input.lastName,
            lastLoginAt: new Date(),
          },
          select: { id: true },
        });
        await this.audit.record(
          {
            companyId: company.id,
            actorUserId: user.id,
            action: 'company.signup',
            entityType: 'company',
            entityId: company.id,
            meta,
          },
          tx,
        );
        return user.id;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('An account with this email already exists');
      throw error;
    }
    const tokens = await this.tokens.issue(userId, { method: 'password' });
    return { ...tokens, user: await this.me(userId) };
  }

  /**
   * Rotates the refresh token. The owner must still be an active user of an
   * active company: otherwise the whole token family is revoked.
   */
  async refresh(refreshToken: string): Promise<SignedIn> {
    // Same hash TokenService uses for record ids (SHA-256, base64url).
    const record = await this.storage.refreshTokens.getRefreshToken(sha256(refreshToken));
    if (!record) throw new UnauthorizedException('Session expired');

    const owner = await this.prisma.user.findFirst({
      where: { id: record.userId, isActive: true, company: { status: 'ACTIVE' } },
      select: { id: true },
    });
    if (!owner) {
      await this.storage.refreshTokens.revokeRefreshTokenFamily(record.familyId);
      throw new UnauthorizedException('Session expired');
    }

    // Expired or reused tokens throw RefreshTokenError (401); a reused one
    // also revokes its whole family (theft detection).
    const pair = await this.tokens.refresh(refreshToken);
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: record.userId },
      select: sessionUserSelect,
    });
    return { ...pair, user };
  }

  /** Ends the session this refresh token belongs to (idempotent). */
  async logout(refreshToken: string | undefined): Promise<void> {
    if (refreshToken) await this.tokens.revoke(refreshToken);
  }

  /** Ends every session of a user (deactivation, password change/reset). */
  revokeAllSessions(userId: string): Promise<void> {
    return this.tokens.revokeAll(userId);
  }

  async me(userId: string): Promise<SessionUserView> {
    return this.prisma.user.findUniqueOrThrow({ where: { id: userId }, select: sessionUserSelect });
  }

  /**
   * Changes the caller's password, ends all their other sessions, and returns
   * a fresh token pair for the current one.
   */
  async changePassword(
    userId: string,
    companyId: string,
    currentPassword: string,
    newPassword: string,
    meta: RequestMeta,
  ): Promise<SignedIn> {
    if (!(await this.credentials.verifyById(userId, currentPassword))) {
      throw new UnauthorizedException('Current password is incorrect');
    }
    const passwordHash = await this.credentials.hash(newPassword);

    await this.prisma.$transaction(async (tx) => {
      await tx.user.update({
        where: { id: userId },
        data: { passwordHash, passwordChangedAt: new Date() },
      });
      await this.audit.record(
        { companyId, actorUserId: userId, action: 'auth.password_change', entityType: 'user', entityId: userId, meta },
        tx,
      );
    });

    await this.revokeAllSessions(userId);
    // JwtAuth compares whole seconds, so this token (iat >= the change's
    // second) stays valid while older ones are refused.
    const tokens = await this.tokens.issue(userId, { method: 'password' });
    return { ...tokens, user: await this.me(userId) };
  }
}

export function slugify(name: string): string {
  const slug = name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 50)
    .replace(/-+$/, '');
  return slug.length >= 2 ? slug : 'company';
}

async function uniqueSlug(name: string, taken: (slug: string) => Promise<boolean>): Promise<string> {
  const base = slugify(name);
  if (!(await taken(base))) return base;
  for (let n = 2; n < 1000; n++) {
    const candidate = `${base}-${n}`;
    if (!(await taken(candidate))) return candidate;
  }
  return `${base}-${Date.now().toString(36)}`;
}

function sha256(value: string): string {
  return createHash('sha256').update(value).digest('base64url');
}
