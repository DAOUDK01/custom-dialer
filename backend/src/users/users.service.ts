import {
  BadRequestException,
  ConflictException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { AuthenticationContext } from '@nestjs/authentication';
import type { Prisma } from '../generated/prisma/client.js';
import { AuditService } from '../audit/audit.service.js';
import { AuthService } from '../auth/auth.service.js';
import { CredentialsService } from '../auth/credentials.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { PrismaService } from '../database/prisma.service.js';
import { userViewSelect, type UserView } from './user.view.js';
import { DEFAULT_MANAGER_PERMISSIONS, type CreateUserInput, type ListUsersQuery, type UpdateUserInput } from './users.schemas.js';

type Tx = Prisma.TransactionClient;

/**
 * Team management for admins. Every query is scoped by the caller's
 * companyId: a user of another company is never visible or writable.
 */
@Injectable()
export class UsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly context: AuthenticationContext,
    private readonly credentials: CredentialsService,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  async list(query: ListUsersQuery): Promise<UserView[]> {
    const { companyId } = this.context.requireUser();
    const where: Prisma.UserWhereInput = { companyId };
    if (query.role) where.role = query.role;
    if (query.status !== 'all') where.isActive = query.status === 'active';
    if (query.search) {
      where.OR = [
        { firstName: { contains: query.search, mode: 'insensitive' } },
        { lastName: { contains: query.search, mode: 'insensitive' } },
        { email: { contains: query.search, mode: 'insensitive' } },
      ];
    }
    return this.prisma.user.findMany({
      where,
      select: userViewSelect,
      orderBy: [{ isActive: 'desc' }, { role: 'asc' }, { firstName: 'asc' }],
      take: 500,
    });
  }

  async get(id: string): Promise<UserView> {
    const { companyId } = this.context.requireUser();
    const user = await this.prisma.user.findFirst({ where: { id, companyId }, select: userViewSelect });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  async create(input: CreateUserInput, meta: RequestMeta): Promise<UserView> {
    const actor = this.context.requireUser();
    const passwordHash = await this.credentials.hash(input.password);

    try {
      return await this.prisma.$transaction(async (tx) => {
        const teamId = input.role === 'AGENT' ? (input.teamId ?? null) : null;
        if (teamId) await this.assertTeam(tx, actor.companyId, teamId);
        const user = await tx.user.create({
          data: {
            companyId: actor.companyId,
            email: input.email,
            passwordHash,
            role: input.role,
            firstName: input.firstName,
            lastName: input.lastName,
            phone: input.phone ?? null,
            teamId,
            managerPermissions:
              input.role === 'MANAGER' ? (input.managerPermissions ?? [...DEFAULT_MANAGER_PERMISSIONS]) : [],
            ...(input.role === 'AGENT' && {
              agentProfile: {
                create: {
                  dailyCallLimit: input.agent?.dailyCallLimit ?? null,
                  dailyCallTarget: input.agent?.dailyCallTarget ?? null,
                  ...(input.agent?.timezone && { timezone: input.agent.timezone }),
                },
              },
            }),
          },
          select: userViewSelect,
        });
        await this.audit.record(
          {
            companyId: actor.companyId,
            actorUserId: actor.id,
            action: 'user.create',
            entityType: 'user',
            entityId: user.id,
            metadata: { email: user.email, role: user.role },
            meta,
          },
          tx,
        );
        return user;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A user with this email already exists');
      throw error;
    }
  }

  async update(id: string, input: UpdateUserInput, meta: RequestMeta): Promise<UserView> {
    const actor = this.context.requireUser();
    if (id === actor.id && input.role && input.role !== actor.role) {
      throw new BadRequestException('You cannot change your own role');
    }

    try {
      return await this.prisma.$transaction(async (tx) => {
        const current = await this.findForWrite(tx, id, actor.companyId);
        const demotingAdmin = current.role === 'ADMIN' && input.role !== undefined && input.role !== 'ADMIN';
        if (demotingAdmin && current.isActive) {
          await this.assertAnotherActiveAdmin(tx, actor.companyId, id);
        }

        const nextRole = input.role ?? current.role;
        const becomesAgent = nextRole === 'AGENT';
        const agent = input.agent;
        // Only agents are team members, only managers lead teams and hold
        // manager permissions: a role change clears what no longer applies.
        if (input.teamId && becomesAgent) await this.assertTeam(tx, actor.companyId, input.teamId);
        if (current.role === 'MANAGER' && nextRole !== 'MANAGER') {
          await tx.team.updateMany({ where: { companyId: actor.companyId, managerId: id }, data: { managerId: null } });
        }
        const teamId = !becomesAgent ? null : input.teamId;
        const managerPermissions =
          nextRole !== 'MANAGER'
            ? []
            : (input.managerPermissions ?? (current.role !== 'MANAGER' ? [...DEFAULT_MANAGER_PERMISSIONS] : undefined));
        const user = await tx.user.update({
          where: { id },
          data: {
            email: input.email,
            firstName: input.firstName,
            lastName: input.lastName,
            phone: input.phone,
            role: input.role,
            teamId,
            managerPermissions,
            // Agents always have a profile; it is kept (not deleted) if the
            // user later becomes an admin, so call history stays attached.
            ...(becomesAgent && {
              agentProfile: {
                upsert: {
                  create: {
                    dailyCallLimit: agent?.dailyCallLimit ?? null,
                    dailyCallTarget: agent?.dailyCallTarget ?? null,
                    ...(agent?.timezone && { timezone: agent.timezone }),
                  },
                  update: {
                    ...(agent?.dailyCallLimit !== undefined && { dailyCallLimit: agent.dailyCallLimit }),
                    ...(agent?.dailyCallTarget !== undefined && { dailyCallTarget: agent.dailyCallTarget }),
                    ...(agent?.timezone && { timezone: agent.timezone }),
                  },
                },
              },
            }),
          },
          select: userViewSelect,
        });

        await this.audit.record(
          {
            companyId: actor.companyId,
            actorUserId: actor.id,
            action: 'user.update',
            entityType: 'user',
            entityId: id,
            metadata: { fields: Object.keys(input) },
            meta,
          },
          tx,
        );
        return user;
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A user with this email already exists');
      throw error;
    }
  }

  async setActive(id: string, isActive: boolean, meta: RequestMeta): Promise<UserView> {
    const actor = this.context.requireUser();
    if (id === actor.id && !isActive) {
      throw new BadRequestException('You cannot deactivate your own account');
    }

    const user = await this.prisma.$transaction(async (tx) => {
      const current = await this.findForWrite(tx, id, actor.companyId);
      if (!isActive && current.role === 'ADMIN' && current.isActive) {
        await this.assertAnotherActiveAdmin(tx, actor.companyId, id);
      }
      const updated = await tx.user.update({ where: { id }, data: { isActive }, select: userViewSelect });
      if (!isActive && updated.agentProfile) {
        await tx.agentProfile.update({
          where: { userId: id },
          data: { status: 'OFFLINE', statusChangedAt: new Date() },
        });
      }
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: isActive ? 'user.activate' : 'user.deactivate',
          entityType: 'user',
          entityId: id,
          meta,
        },
        tx,
      );
      return updated;
    });

    // Access tokens already stop working (JwtAuth checks isActive on every
    // request); this also ends the refresh tokens.
    if (!isActive) await this.auth.revokeAllSessions(id);
    return isActive ? user : this.get(id);
  }

  async resetPassword(id: string, password: string, meta: RequestMeta): Promise<void> {
    const actor = this.context.requireUser();
    const passwordHash = await this.credentials.hash(password);
    await this.prisma.$transaction(async (tx) => {
      await this.findForWrite(tx, id, actor.companyId);
      await tx.user.update({ where: { id }, data: { passwordHash, passwordChangedAt: new Date() } });
      await this.audit.record(
        { companyId: actor.companyId, actorUserId: actor.id, action: 'user.password_reset', entityType: 'user', entityId: id, meta },
        tx,
      );
    });
    await this.auth.revokeAllSessions(id);
  }

  private async assertTeam(tx: Tx, companyId: string, teamId: string) {
    const team = await tx.team.findFirst({ where: { id: teamId, companyId }, select: { id: true } });
    if (!team) throw new NotFoundException('Team not found');
  }

  /** Loads a user of the company, or 404. */
  private async findForWrite(tx: Tx, id: string, companyId: string) {
    const user = await tx.user.findFirst({
      where: { id, companyId },
      select: { id: true, role: true, isActive: true },
    });
    if (!user) throw new NotFoundException('User not found');
    return user;
  }

  /**
   * Refuses a change that would leave the company without an active admin.
   * The company row is locked first, so two admins demoting each other at
   * the same moment cannot both succeed.
   */
  private async assertAnotherActiveAdmin(tx: Tx, companyId: string, excludingUserId: string) {
    await tx.$queryRaw`SELECT id FROM companies WHERE id = ${companyId}::uuid FOR UPDATE`;
    const others = await tx.user.count({
      where: { companyId, role: 'ADMIN', isActive: true, id: { not: excludingUserId } },
    });
    if (others === 0) {
      throw new BadRequestException('The company must keep at least one active admin');
    }
  }
}
