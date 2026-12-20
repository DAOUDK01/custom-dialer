import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { PrismaService } from '../database/prisma.service.js';
import type { CreateTeamInput, UpdateTeamInput } from './teams.schemas.js';

type Tx = Prisma.TransactionClient;

const memberSelect = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  role: true,
  isActive: true,
} satisfies Prisma.UserSelect;

export const teamViewSelect = {
  id: true,
  name: true,
  description: true,
  managerId: true,
  createdAt: true,
  updatedAt: true,
  manager: { select: memberSelect },
  members: { select: memberSelect, orderBy: [{ isActive: 'desc' }, { firstName: 'asc' }] },
} satisfies Prisma.TeamSelect;

export type TeamView = Prisma.TeamGetPayload<{ select: typeof teamViewSelect }>;

/**
 * Teams: admins create them, pick a manager and add agents. Managers read
 * the teams they lead. An agent belongs to at most one team.
 */
@Injectable()
export class TeamsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async list(): Promise<TeamView[]> {
    const actor = this.access.actor();
    const where: Prisma.TeamWhereInput = { companyId: actor.companyId };
    if (actor.role === 'MANAGER') where.managerId = actor.id;
    return this.prisma.team.findMany({ where, select: teamViewSelect, orderBy: { name: 'asc' } });
  }

  async get(id: string): Promise<TeamView> {
    const actor = this.access.actor();
    const team = await this.prisma.team.findFirst({
      where: { id, companyId: actor.companyId, ...(actor.role === 'MANAGER' && { managerId: actor.id }) },
      select: teamViewSelect,
    });
    if (!team) throw new NotFoundException('Team not found');
    return team;
  }

  async create(input: CreateTeamInput, meta: RequestMeta): Promise<TeamView> {
    const actor = this.access.actor();
    try {
      return await this.prisma.$transaction(async (tx) => {
        if (input.managerId) await this.assertManager(tx, actor.companyId, input.managerId);
        const team = await tx.team.create({
          data: {
            companyId: actor.companyId,
            name: input.name,
            description: input.description ?? null,
            managerId: input.managerId ?? null,
          },
          select: { id: true },
        });
        if (input.memberIds?.length) await this.assignMembers(tx, actor.companyId, team.id, input.memberIds);
        await this.audit.record(
          { companyId: actor.companyId, actorUserId: actor.id, action: 'team.create', entityType: 'team', entityId: team.id, meta },
          tx,
        );
        return tx.team.findUniqueOrThrow({ where: { id: team.id }, select: teamViewSelect });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A team with this name already exists');
      throw error;
    }
  }

  async update(id: string, input: UpdateTeamInput, meta: RequestMeta): Promise<TeamView> {
    const actor = this.access.actor();
    try {
      return await this.prisma.$transaction(async (tx) => {
        await this.findForWrite(tx, actor.companyId, id);
        if (input.managerId) await this.assertManager(tx, actor.companyId, input.managerId);
        await tx.team.update({
          where: { id },
          data: { name: input.name, description: input.description, managerId: input.managerId },
        });
        await this.audit.record(
          {
            companyId: actor.companyId,
            actorUserId: actor.id,
            action: 'team.update',
            entityType: 'team',
            entityId: id,
            metadata: { fields: Object.keys(input) },
            meta,
          },
          tx,
        );
        return tx.team.findUniqueOrThrow({ where: { id }, select: teamViewSelect });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A team with this name already exists');
      throw error;
    }
  }

  /** Members keep their accounts; they simply no longer belong to a team. */
  async remove(id: string, meta: RequestMeta): Promise<void> {
    const actor = this.access.actor();
    await this.prisma.$transaction(async (tx) => {
      await this.findForWrite(tx, actor.companyId, id);
      await tx.user.updateMany({ where: { companyId: actor.companyId, teamId: id }, data: { teamId: null } });
      await tx.team.delete({ where: { id } });
      await this.audit.record(
        { companyId: actor.companyId, actorUserId: actor.id, action: 'team.delete', entityType: 'team', entityId: id, meta },
        tx,
      );
    });
  }

  async addMembers(id: string, userIds: string[], meta: RequestMeta): Promise<TeamView> {
    const actor = this.access.actor();
    return this.prisma.$transaction(async (tx) => {
      await this.findForWrite(tx, actor.companyId, id);
      await this.assignMembers(tx, actor.companyId, id, userIds);
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: 'team.members_add',
          entityType: 'team',
          entityId: id,
          metadata: { userIds },
          meta,
        },
        tx,
      );
      return tx.team.findUniqueOrThrow({ where: { id }, select: teamViewSelect });
    });
  }

  async removeMember(id: string, userId: string, meta: RequestMeta): Promise<TeamView> {
    const actor = this.access.actor();
    return this.prisma.$transaction(async (tx) => {
      await this.findForWrite(tx, actor.companyId, id);
      const { count } = await tx.user.updateMany({
        where: { id: userId, companyId: actor.companyId, teamId: id },
        data: { teamId: null },
      });
      if (count === 0) throw new NotFoundException('This user is not in the team');
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: 'team.members_remove',
          entityType: 'team',
          entityId: id,
          metadata: { userId },
          meta,
        },
        tx,
      );
      return tx.team.findUniqueOrThrow({ where: { id }, select: teamViewSelect });
    });
  }

  /** Moves agents into the team (out of any previous one). */
  private async assignMembers(tx: Tx, companyId: string, teamId: string, userIds: string[]) {
    const unique = [...new Set(userIds)];
    const users = await tx.user.findMany({ where: { id: { in: unique }, companyId }, select: { id: true, role: true } });
    if (users.length !== unique.length) throw new NotFoundException('User not found');
    if (users.some((u) => u.role !== 'AGENT')) {
      throw new BadRequestException('Only agents (SDRs) can be team members; managers lead teams instead');
    }
    await tx.user.updateMany({ where: { id: { in: unique }, companyId }, data: { teamId } });
  }

  private async assertManager(tx: Tx, companyId: string, userId: string) {
    const user = await tx.user.findFirst({ where: { id: userId, companyId }, select: { role: true } });
    if (!user) throw new NotFoundException('Manager not found');
    if (user.role !== 'MANAGER') throw new BadRequestException('The team lead must have the Manager role');
  }

  private async findForWrite(tx: Tx, companyId: string, id: string) {
    const team = await tx.team.findFirst({ where: { id, companyId }, select: { id: true } });
    if (!team) throw new NotFoundException('Team not found');
    return team;
  }
}
