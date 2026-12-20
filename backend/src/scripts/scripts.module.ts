import { Body, Controller, Delete, Get, HttpCode, Injectable, Module, NotFoundException, Param, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import type { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { StaffPolicy } from '../access/staff.policy.js';
import { AuditService } from '../audit/audit.service.js';
import { CampaignsModule } from '../campaigns/campaigns.module.js';
import { CampaignsService } from '../campaigns/campaigns.service.js';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../database/prisma.service.js';

const objections = z.array(z.object({ objection: z.string().trim().min(1).max(500), response: z.string().trim().min(1).max(3000) })).max(50);
const scriptFields = {
  name: z.string().trim().min(1).max(120),
  campaignId: z.uuid().nullable(),
  body: z.string().max(20_000),
  objections,
  isActive: z.boolean(),
};
const createSchema = z.object({ ...scriptFields, campaignId: scriptFields.campaignId.default(null), objections: objections.default([]), isActive: z.boolean().default(true) });
const updateSchema = z.object(scriptFields).partial().refine((v) => Object.keys(v).length > 0, 'Nothing to update');
const listSchema = z.object({ campaignId: z.uuid().optional(), includeInactive: z.enum(['true', 'false']).default('false') });
const idParam = z.uuid('Invalid id');

const scriptSelect = {
  id: true,
  campaignId: true,
  name: true,
  body: true,
  objections: true,
  isActive: true,
  createdAt: true,
  updatedAt: true,
  campaign: { select: { id: true, name: true } },
} satisfies Prisma.ScriptSelect;

/**
 * Calling scripts with objection handling. Everyone reads the scripts of the
 * campaigns they see (plus company-wide ones); MANAGE_SCRIPTS changes them.
 */
@Injectable()
export class ScriptsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly campaigns: CampaignsService,
    private readonly audit: AuditService,
  ) {}

  async list(q: z.infer<typeof listSchema>) {
    const actor = this.access.actor();
    const campaignWhere = await this.campaigns.visibleWhere(actor);
    return this.prisma.script.findMany({
      where: {
        companyId: actor.companyId,
        ...(q.includeInactive === 'false' && { isActive: true }),
        OR: q.campaignId
          ? [{ campaignId: null }, { campaignId: q.campaignId, campaign: campaignWhere }]
          : [{ campaignId: null }, { campaign: campaignWhere }],
      },
      select: scriptSelect,
      orderBy: [{ campaignId: { sort: 'asc', nulls: 'last' } }, { name: 'asc' }],
    });
  }

  async create(input: z.infer<typeof createSchema>, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('MANAGE_SCRIPTS', actor);
    if (input.campaignId) await this.campaigns.get(input.campaignId);
    const script = await this.prisma.script.create({
      data: { ...input, companyId: actor.companyId, createdById: actor.id },
      select: scriptSelect,
    });
    await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'script.create', entityType: 'script', entityId: script.id, meta });
    return script;
  }

  async update(id: string, input: z.infer<typeof updateSchema>, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('MANAGE_SCRIPTS', actor);
    await this.findWritable(id);
    if (input.campaignId) await this.campaigns.get(input.campaignId);
    const script = await this.prisma.script.update({ where: { id }, data: input, select: scriptSelect });
    await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'script.update', entityType: 'script', entityId: id, meta });
    return script;
  }

  async remove(id: string, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('MANAGE_SCRIPTS', actor);
    await this.findWritable(id);
    await this.prisma.script.delete({ where: { id } });
    await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'script.delete', entityType: 'script', entityId: id, meta });
  }

  private async findWritable(id: string) {
    const actor = this.access.actor();
    const campaignWhere = await this.campaigns.visibleWhere(actor);
    const script = await this.prisma.script.findFirst({
      where: { id, companyId: actor.companyId, OR: [{ campaignId: null }, { campaign: campaignWhere }] },
      select: { id: true },
    });
    if (!script) throw new NotFoundException('Script not found');
  }
}

@Controller('scripts')
export class ScriptsController {
  constructor(private readonly scripts: ScriptsService) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: listSchema }) q: z.infer<typeof listSchema>) {
    return this.scripts.list(q);
  }

  @Post()
  @Can(StaffPolicy, 'staff')
  create(@Body({ schema: createSchema }) body: z.infer<typeof createSchema>, @ReqMeta() meta: RequestMeta) {
    return this.scripts.create(body, meta);
  }

  @Patch(':id')
  @Can(StaffPolicy, 'staff')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateSchema }) body: z.infer<typeof updateSchema>, @ReqMeta() meta: RequestMeta) {
    return this.scripts.update(id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(StaffPolicy, 'staff')
  async remove(@Param('id', { schema: idParam }) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    await this.scripts.remove(id, meta);
  }
}

@Module({
  imports: [CampaignsModule],
  controllers: [ScriptsController],
  providers: [ScriptsService],
})
export class ScriptsModule {}
