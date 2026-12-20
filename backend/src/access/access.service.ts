import { ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { ManagerPermission } from '../generated/prisma/enums.js';
import { PrismaService } from '../database/prisma.service.js';
import type { AuthUser } from '../auth/auth.types.js';

/**
 * Who may see and act on whose work. Every business module (leads, calls,
 * tasks, numbers, reports) asks this service instead of checking roles itself:
 *
 * - ADMIN   sees everyone in the company and has every permission.
 * - MANAGER sees the members of the teams they lead (and themselves); what
 *           they may change is limited by the permissions an admin gave them.
 * - AGENT   (an SDR) sees only themselves.
 */
@Injectable()
export class AccessService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AuthenticationContext,
  ) {}

  actor(): AuthUser {
    return this.context.requireUser();
  }

  /**
   * Ids of the users whose records the caller may see, or `null` for
   * "everyone in the company" (admins).
   */
  async visibleUserIds(actor: AuthUser = this.actor()): Promise<string[] | null> {
    if (actor.role === 'ADMIN') return null;
    if (actor.role === 'AGENT') return [actor.id];
    const members = await this.prisma.user.findMany({
      where: { companyId: actor.companyId, team: { managerId: actor.id } },
      select: { id: true },
    });
    return [actor.id, ...members.map((m) => m.id)];
  }

  /** True if the caller may see (and, as a manager, direct) this user's work. */
  async canSeeUser(userId: string, actor: AuthUser = this.actor()): Promise<boolean> {
    const visible = await this.visibleUserIds(actor);
    if (visible) return visible.includes(userId);
    const user = await this.prisma.user.findFirst({ where: { id: userId, companyId: actor.companyId }, select: { id: true } });
    return user !== null;
  }

  /** 404 for a user of another company or outside the caller's teams. */
  async assertCanSeeUser(userId: string, actor: AuthUser = this.actor()): Promise<void> {
    if (!(await this.canSeeUser(userId, actor))) throw new NotFoundException('User not found');
  }

  async hasPermission(permission: ManagerPermission, actor: AuthUser = this.actor()): Promise<boolean> {
    if (actor.role === 'ADMIN') return true;
    if (actor.role !== 'MANAGER') return false;
    const user = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { managerPermissions: true } });
    return user?.managerPermissions.includes(permission) ?? false;
  }

  async assertPermission(permission: ManagerPermission, actor: AuthUser = this.actor()): Promise<void> {
    if (!(await this.hasPermission(permission, actor))) {
      throw new ForbiddenException('You do not have permission to do this');
    }
  }

  /** Admins and managers: "staff" who direct other people's work. */
  isStaff(actor: AuthUser = this.actor()): boolean {
    return actor.role === 'ADMIN' || actor.role === 'MANAGER';
  }
}
