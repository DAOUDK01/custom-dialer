import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { isUniqueViolation } from '../common/prisma-errors.js';
import { PrismaService } from '../database/prisma.service.js';
import {
  DEFAULT_STAGES,
  fieldKey,
  type CreateCampaignInput,
  type FieldsInput,
  type StagesInput,
  type UpdateCampaignInput,
} from './campaigns.schemas.js';

type Tx = Prisma.TransactionClient;

export const campaignViewSelect = {
  id: true,
  name: true,
  description: true,
  teamId: true,
  team: { select: { id: true, name: true } },
  timezone: true,
  callingHoursStart: true,
  callingHoursEnd: true,
  callingDays: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  stages: { select: { id: true, name: true, color: true, position: true, kind: true }, orderBy: { position: 'asc' } },
  fields: {
    select: { id: true, key: true, label: true, type: true, options: true, position: true, showOnCard: true },
    orderBy: { position: 'asc' },
  },
  _count: { select: { leads: true } },
} satisfies Prisma.CampaignSelect;

export type CampaignView = Prisma.CampaignGetPayload<{ select: typeof campaignViewSelect }>;

/**
 * Campaigns with their pipeline stages and custom lead fields.
 *
 * Visibility: admins see all; managers see campaigns of the teams they lead
 * and shared ones (no team); SDRs see shared ones, their team's, and any in
 * which they have assigned leads.
 */
@Injectable()
export class CampaignsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly audit: AuditService,
  ) {}

  async visibleWhere(actor: AuthUser = this.access.actor()): Promise<Prisma.CampaignWhereInput> {
    if (actor.role === 'ADMIN') return { companyId: actor.companyId };
    if (actor.role === 'MANAGER') {
      return { companyId: actor.companyId, OR: [{ teamId: null }, { team: { managerId: actor.id } }] };
    }
    const me = await this.prisma.user.findUnique({ where: { id: actor.id }, select: { teamId: true } });
    return {
      companyId: actor.companyId,
      OR: [
        { teamId: null },
        ...(me?.teamId ? [{ teamId: me.teamId }] : []),
        { leads: { some: { assignedToId: actor.id } } },
      ],
    };
  }

  async list(includeInactive: boolean): Promise<CampaignView[]> {
    const where = await this.visibleWhere();
    return this.prisma.campaign.findMany({
      where: { AND: [where, includeInactive ? {} : { isActive: true }] },
      select: campaignViewSelect,
      orderBy: [{ isActive: 'desc' }, { name: 'asc' }],
    });
  }

  async get(id: string): Promise<CampaignView> {
    const where = await this.visibleWhere();
    const campaign = await this.prisma.campaign.findFirst({ where: { AND: [where, { id }] }, select: campaignViewSelect });
    if (!campaign) throw new NotFoundException('Campaign not found');
    return campaign;
  }

  /** Loads a campaign the caller may change (MANAGE_CAMPAIGNS + visible), or 404/403. */
  async findWritable(id: string, actor: AuthUser = this.access.actor()) {
    await this.access.assertPermission('MANAGE_CAMPAIGNS', actor);
    const where = await this.visibleWhere(actor);
    const campaign = await this.prisma.campaign.findFirst({ where: { AND: [where, { id }] }, select: { id: true } });
    if (!campaign) throw new NotFoundException('Campaign not found');
    return campaign;
  }

  async create(input: CreateCampaignInput, meta: RequestMeta): Promise<CampaignView> {
    const actor = this.access.actor();
    await this.access.assertPermission('MANAGE_CAMPAIGNS', actor);
    const teamId = await this.resolveTeam(actor, input.teamId);
    try {
      return await this.prisma.$transaction(async (tx) => {
        const campaign = await tx.campaign.create({
          data: {
            companyId: actor.companyId,
            name: input.name,
            description: input.description ?? null,
            teamId,
            timezone: input.timezone,
            callingHoursStart: input.callingHoursStart,
            callingHoursEnd: input.callingHoursEnd,
            callingDays: [...new Set(input.callingDays)].sort((a, b) => a - b),
            isActive: input.isActive,
            stages: {
              create: DEFAULT_STAGES.map((s, position) => ({ ...s, position })),
            },
          },
          select: { id: true },
        });
        await this.audit.record(
          { companyId: actor.companyId, actorUserId: actor.id, action: 'campaign.create', entityType: 'campaign', entityId: campaign.id, meta },
          tx,
        );
        return tx.campaign.findUniqueOrThrow({ where: { id: campaign.id }, select: campaignViewSelect });
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A campaign with this name already exists');
      throw error;
    }
  }

  async update(id: string, input: UpdateCampaignInput, meta: RequestMeta): Promise<CampaignView> {
    const actor = this.access.actor();
    await this.findWritable(id, actor);
    const teamId = input.teamId === undefined ? undefined : await this.resolveTeam(actor, input.teamId);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.campaign.update({
          where: { id },
          data: {
            ...input,
            teamId,
            callingDays: input.callingDays ? [...new Set(input.callingDays)].sort((a, b) => a - b) : undefined,
          },
        });
        await this.audit.record(
          {
            companyId: actor.companyId,
            actorUserId: actor.id,
            action: 'campaign.update',
            entityType: 'campaign',
            entityId: id,
            metadata: { fields: Object.keys(input) },
            meta,
          },
          tx,
        );
      });
    } catch (error) {
      if (isUniqueViolation(error)) throw new ConflictException('A campaign with this name already exists');
      throw error;
    }
    return this.get(id);
  }

  /**
   * Replaces the pipeline (order = position). Leads in a removed stage move
   * to the first stage, with the change kept in their stage history.
   */
  async replaceStages(id: string, input: StagesInput, meta: RequestMeta): Promise<CampaignView> {
    const actor = this.access.actor();
    await this.findWritable(id, actor);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.pipelineStage.findMany({ where: { campaignId: id }, select: { id: true } });
      const existingIds = new Set(existing.map((s) => s.id));
      for (const s of input.stages) {
        if (s.id && !existingIds.has(s.id)) throw new BadRequestException('Unknown stage in this campaign');
      }
      const keptIds = new Set(input.stages.flatMap((s) => (s.id ? [s.id] : [])));

      // Names are unique per campaign: park kept stages on temporary names
      // first, so renames and swaps cannot collide mid-way.
      for (const s of input.stages) {
        if (s.id) await tx.pipelineStage.update({ where: { id: s.id }, data: { name: `__tmp_${s.id}` } });
      }
      const finalIds: string[] = [];
      for (const [position, s] of input.stages.entries()) {
        const data = { name: s.name, color: s.color, kind: s.kind, position };
        const row = s.id
          ? await tx.pipelineStage.update({ where: { id: s.id }, data, select: { id: true } })
          : await tx.pipelineStage.create({ data: { ...data, campaignId: id, companyId: actor.companyId }, select: { id: true } });
        finalIds.push(row.id);
      }

      const removed = [...existingIds].filter((sid) => !keptIds.has(sid));
      if (removed.length) {
        const target = finalIds[0];
        const moved = await tx.lead.findMany({ where: { stageId: { in: removed } }, select: { id: true, stageId: true } });
        if (moved.length) {
          await tx.lead.updateMany({ where: { stageId: { in: removed } }, data: { stageId: target } });
          await tx.leadStageChange.createMany({
            data: moved.map((l) => ({
              companyId: actor.companyId,
              leadId: l.id,
              fromStageId: l.stageId,
              toStageId: target,
              changedById: actor.id,
            })),
          });
        }
        await tx.pipelineStage.deleteMany({ where: { id: { in: removed } } });
      }
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: 'campaign.stages_update',
          entityType: 'campaign',
          entityId: id,
          metadata: { stages: input.stages.length, removed: removed.length },
          meta,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Replaces the custom lead columns. Values of removed fields stay in the leads' data. */
  async replaceFields(id: string, input: FieldsInput, meta: RequestMeta): Promise<CampaignView> {
    const actor = this.access.actor();
    await this.findWritable(id, actor);
    await this.prisma.$transaction(async (tx) => {
      const existing = await tx.leadField.findMany({ where: { campaignId: id }, select: { id: true, key: true } });
      const byId = new Map(existing.map((f) => [f.id, f]));
      for (const f of input.fields) {
        if (f.id && !byId.has(f.id)) throw new BadRequestException('Unknown field in this campaign');
      }
      const keptIds = new Set(input.fields.flatMap((f) => (f.id ? [f.id] : [])));
      await tx.leadField.deleteMany({ where: { campaignId: id, id: { notIn: [...keptIds] } } });

      const usedKeys = new Set(input.fields.flatMap((f) => (f.id ? [byId.get(f.id)!.key] : [])));
      for (const [position, f] of input.fields.entries()) {
        const data = { label: f.label, type: f.type, options: f.type === 'SELECT' ? f.options : [], showOnCard: f.showOnCard, position };
        if (f.id) {
          await tx.leadField.update({ where: { id: f.id }, data });
        } else {
          const base = fieldKey(f.label);
          let key = base;
          for (let n = 2; usedKeys.has(key); n++) key = `${base}_${n}`;
          usedKeys.add(key);
          await tx.leadField.create({ data: { ...data, key, campaignId: id, companyId: actor.companyId } });
        }
      }
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: 'campaign.fields_update',
          entityType: 'campaign',
          entityId: id,
          metadata: { fields: input.fields.length },
          meta,
        },
        tx,
      );
    });
    return this.get(id);
  }

  /** Managers may only put a campaign in a team they lead (default: their only team). */
  private async resolveTeam(actor: AuthUser, teamId: string | null | undefined): Promise<string | null> {
    if (actor.role === 'ADMIN') {
      if (!teamId) return null;
      const team = await this.prisma.team.findFirst({ where: { id: teamId, companyId: actor.companyId }, select: { id: true } });
      if (!team) throw new NotFoundException('Team not found');
      return teamId;
    }
    const mine = await this.prisma.team.findMany({ where: { companyId: actor.companyId, managerId: actor.id }, select: { id: true } });
    if (teamId === undefined) return mine.length === 1 ? mine[0].id : null;
    if (teamId === null) return null;
    if (!mine.some((t) => t.id === teamId)) throw new NotFoundException('Team not found');
    return teamId;
  }

  /** Used by the leads module inside its own transactions. */
  static async firstStage(tx: Tx, campaignId: string) {
    const stage = await tx.pipelineStage.findFirst({ where: { campaignId }, orderBy: { position: 'asc' }, select: { id: true } });
    if (!stage) throw new BadRequestException('The campaign has no stages');
    return stage.id;
  }
}
