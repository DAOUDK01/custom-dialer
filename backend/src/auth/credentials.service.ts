import { Injectable } from '@nestjs/common';
import { PasswordHasher } from '@nestjs/authentication';
import { PrismaService } from '../database/prisma.service.js';

export interface VerifiedUser {
  id: string;
  companyId: string;
}

/** The only code that reads password hashes. */
@Injectable()
export class CredentialsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly passwordHasher: PasswordHasher,
  ) {}

  hash(password: string): Promise<string> {
    return this.passwordHasher.hash(password);
  }

  /**
   * The user when email and password match an active account of an active
   * company, otherwise null. An unknown email still runs a full hash check,
   * so response timing does not reveal which emails are registered.
   */
  async verify(email: string, password: string): Promise<VerifiedUser | null> {
    const found = await this.prisma.user.findUnique({
      where: { email: email.trim().toLowerCase() },
      select: {
        id: true,
        companyId: true,
        passwordHash: true,
        isActive: true,
        company: { select: { status: true } },
      },
    });

    const valid = await this.passwordHasher.verify(password, found?.passwordHash);
    if (!valid || !found || !found.isActive || found.company.status !== 'ACTIVE') {
      return null;
    }

    if (this.passwordHasher.needsRehash(found.passwordHash)) {
      await this.prisma.user.update({
        where: { id: found.id },
        data: { passwordHash: await this.passwordHasher.hash(password) },
      });
    }
    return { id: found.id, companyId: found.companyId };
  }

  /** Checks the current password of a signed-in user (for password change). */
  async verifyById(userId: string, password: string): Promise<boolean> {
    const found = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { passwordHash: true },
    });
    return this.passwordHasher.verify(password, found?.passwordHash);
  }
}
