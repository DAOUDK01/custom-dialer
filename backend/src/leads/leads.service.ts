import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import { CampaignsService } from '../campaigns/campaigns.service.js';
import { toE164 } from '../common/phone.js';
import type { RequestMeta } from '../common/request-meta.js';
import { normalizeState, resolveLeadTimezone } from '../common/timezones.js';
import { PrismaService } from '../database/prisma.service.js';
import type {
  BulkInput,
  CreateLeadInput,
  ImportInput,
  ImportRow,
  ListLeadsQuery,
  UpdateLeadInput,
} from './leads.schemas.js';

type Tx = Prisma.TransactionClient;

export const leadViewSelect = {
  id: true,
  campaignId: true,
  batchId: true,
  stageId: true,
  assignedToId: true,
  listDate: true,
  businessName: true,
  contactName: true,
  title: true,
  phone: true,
  altPhones: true,
  email: true,
  website: true,
  address: true,
  city: true,
  state: true,
  zip: true,
  timezone: true,
  decisionMakerName: true,
  decisionMakerTitle: true,
  decisionMakerEmail: true,
  decisionMakerPhone: true,
  customFields: true,
  doNotContact: true,
  callAttempts: true,
  lastCalledAt: true,
  lastOutcome: true,
  nextFollowUpAt: true,
  createdAt: true,
  updatedAt: true,
  stage: { select: { id: true, name: true, color: true, kind: true, position: true } },
  assignedTo: { select: { id: true, firstName: true, lastName: true } },
} satisfies Prisma.LeadSelect;

export type LeadView = Prisma.LeadGetPayload<{ select: typeof leadViewSelect }>;

export interface ImportReport {
  total: number;
  valid: number;
  imported: number;
  invalid: { row: number; reason: string }[];
  duplicates: { row: number; phone: string; inFile: boolean }[];
  batchId: string | null;
}

/** Prisma accepts `nulls: 'last'` only on nullable columns. */
const NOT_NULL_SORTS = new Set(['phone', 'listDate', 'createdAt', 'updatedAt', 'callAttempts']);

/** "2026-01-15" → a Date at UTC midnight (how Prisma stores @db.Date). */
function day(date: string): Date {
  return new Date(`${date}T00:00:00.000Z`);
}

function todayUtc(): Date {
  return day(new Date().toISOString().slice(0, 10));
}

function blankToNull<T extends string | null | undefined>(v: T): string | null {
  const t = v?.trim();
  return t ? t : null;
}

/**
 * Leads. Who sees what:
 * - SDR: leads assigned to them;
 * - manager: in campaigns they can see, leads that are unassigned or assigned
 *   to their teams' SDRs (or themselves);
 * - admin: everything in the company.
 */
@Injectable()
export class LeadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly campaigns: CampaignsService,
    private readonly audit: AuditService,
  ) {}

  async scopeWhere(actor: AuthUser = this.access.actor()): Promise<Prisma.LeadWhereInput> {
    if (actor.role === 'ADMIN') return { companyId: actor.companyId };
    if (actor.role === 'AGENT') return { companyId: actor.companyId, assignedToId: actor.id };
    const [campaignWhere, visible] = await Promise.all([this.campaigns.visibleWhere(actor), this.access.visibleUserIds(actor)]);
    return {
      companyId: actor.companyId,
      campaign: campaignWhere,
      OR: [{ assignedToId: null }, { assignedToId: { in: visible ?? [] } }],
    };
  }

  /** A lead the caller may see, or 404. */
  async findVisible(id: string, actor: AuthUser = this.access.actor()) {
    const scope = await this.scopeWhere(actor);
    const lead = await this.prisma.lead.findFirst({ where: { AND: [scope, { id }] }, select: leadViewSelect });
    if (!lead) throw new NotFoundException('Lead not found');
    return lead;
  }

  async list(query: ListLeadsQuery): Promise<{ items: LeadView[]; total: number; page: number; pageSize: number }> {
    const actor = this.access.actor();
    const where = await this.filterWhere(actor, query);
    const orderBy: Prisma.LeadOrderByWithRelationInput[] =
      query.sort === 'stage'
        ? [{ stage: { position: query.order } }]
        : NOT_NULL_SORTS.has(query.sort)
          ? [{ [query.sort]: query.order } as Prisma.LeadOrderByWithRelationInput]
          : [{ [query.sort]: { sort: query.order, nulls: 'last' } } as Prisma.LeadOrderByWithRelationInput];
    orderBy.push({ id: 'asc' });

    const [items, total] = await Promise.all([
      this.prisma.lead.findMany({
        where,
        select: leadViewSelect,
        orderBy,
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.lead.count({ where }),
    ]);
    return { items, total, page: query.page, pageSize: query.pageSize };
  }

  private async filterWhere(actor: AuthUser, q: ListLeadsQuery): Promise<Prisma.LeadWhereInput> {
    const and: Prisma.LeadWhereInput[] = [await this.scopeWhere(actor)];
    if (q.campaignId) and.push({ campaignId: q.campaignId });
    if (q.batchId) and.push({ batchId: q.batchId });
    if (q.stageId) and.push({ stageId: { in: Array.isArray(q.stageId) ? q.stageId : [q.stageId] } });
    if (q.assignedTo === 'me') and.push({ assignedToId: actor.id });
    else if (q.assignedTo === 'unassigned') and.push({ assignedToId: null });
    else if (q.assignedTo) and.push({ assignedToId: q.assignedTo });
    if (q.includeDnc === 'false') and.push({ doNotContact: false, stage: { kind: { not: 'DNC' } } });
    if (q.search) {
      const s = q.search;
      const digits = s.replace(/\D/g, '');
      and.push({
        OR: [
          { businessName: { contains: s, mode: 'insensitive' } },
          { contactName: { contains: s, mode: 'insensitive' } },
          { email: { contains: s, mode: 'insensitive' } },
          { city: { contains: s, mode: 'insensitive' } },
          ...(digits.length >= 3 ? [{ phone: { contains: digits } }] : []),
        ],
      });
    }
    const range = periodRange(q);
    if (range) and.push({ listDate: range });
    return { AND: and };
  }

  /**
   * Lead counts by year → month → week of month (by list date), for the
   * "January — Week 1" navigation.
   */
  async periods(campaignId?: string) {
    const actor = this.access.actor();
    const scope = await this.scopeWhere(actor);
    const groups = await this.prisma.lead.groupBy({
      by: ['listDate'],
      where: { AND: [scope, campaignId ? { campaignId } : {}] },
      _count: { _all: true },
    });
    const tree = new Map<number, Map<number, Map<number, number>>>();
    for (const g of groups) {
      const d = g.listDate;
      const y = d.getUTCFullYear();
      const m = d.getUTCMonth() + 1;
      const w = Math.ceil(d.getUTCDate() / 7);
      const months = tree.get(y) ?? new Map<number, Map<number, number>>();
      const weeks = months.get(m) ?? new Map<number, number>();
      weeks.set(w, (weeks.get(w) ?? 0) + g._count._all);
      months.set(m, weeks);
      tree.set(y, months);
    }
    return [...tree.entries()]
      .sort(([a], [b]) => b - a)
      .map(([year, months]) => ({
        year,
        count: [...months.values()].flatMap((w) => [...w.values()]).reduce((a, b) => a + b, 0),
        months: [...months.entries()]
          .sort(([a], [b]) => b - a)
          .map(([month, weeks]) => ({
            month,
            count: [...weeks.values()].reduce((a, b) => a + b, 0),
            weeks: [...weeks.entries()].sort(([a], [b]) => a - b).map(([week, count]) => ({ week, count })),
          })),
      }));
  }

  async create(input: CreateLeadInput, meta: RequestMeta): Promise<LeadView> {
    const actor = this.access.actor();
    if (actor.role === 'AGENT') throw new ForbiddenException('Only managers and admins add leads');
    await this.access.assertPermission('IMPORT_LEADS', actor);
    const campaign = await this.campaigns.get(input.campaignId);
    if (input.assignedToId) await this.assertAssignable(actor, [input.assignedToId]);

    return this.prisma.$transaction(async (tx) => {
      const stageId = input.stageId ?? (await CampaignsService.firstStage(tx, campaign.id));
      if (!campaign.stages.some((s) => s.id === stageId)) throw new BadRequestException('Stage is not part of this campaign');
      const state = normalizeState(input.state);
      const lead = await tx.lead.create({
        data: {
          companyId: actor.companyId,
          campaignId: campaign.id,
          stageId,
          assignedToId: input.assignedToId ?? null,
          listDate: input.listDate ? day(input.listDate) : todayUtc(),
          phone: input.phone,
          altPhones: input.altPhones ?? [],
          businessName: blankToNull(input.businessName),
          contactName: blankToNull(input.contactName),
          title: blankToNull(input.title),
          email: blankToNull(input.email),
          website: blankToNull(input.website),
          address: blankToNull(input.address),
          city: blankToNull(input.city),
          state,
          zip: blankToNull(input.zip),
          timezone: resolveLeadTimezone(input.timezone, state, campaign.timezone),
          decisionMakerName: blankToNull(input.decisionMakerName),
          decisionMakerTitle: blankToNull(input.decisionMakerTitle),
          decisionMakerEmail: blankToNull(input.decisionMakerEmail),
          decisionMakerPhone: input.decisionMakerPhone ?? null,
          customFields: (input.customFields ?? {}) as Prisma.InputJsonValue,
        },
        select: leadViewSelect,
      });
      await tx.leadStageChange.create({
        data: { companyId: actor.companyId, leadId: lead.id, toStageId: stageId, changedById: actor.id },
      });
      await this.audit.record(
        { companyId: actor.companyId, actorUserId: actor.id, action: 'lead.create', entityType: 'lead', entityId: lead.id, meta },
        tx,
      );
      return lead;
    });
  }

  async update(id: string, input: UpdateLeadInput, meta: RequestMeta): Promise<LeadView> {
    const actor = this.access.actor();
    const current = await this.findVisible(id, actor);
    if (input.assignedToId !== undefined) {
      if (actor.role === 'AGENT') throw new ForbiddenException('Only managers and admins reassign leads');
      await this.access.assertPermission('ASSIGN_LEADS', actor);
      if (input.assignedToId) await this.assertAssignable(actor, [input.assignedToId]);
    }

    return this.prisma.$transaction(async (tx) => {
      let doNotContact = input.doNotContact;
      if (input.stageId && input.stageId !== current.stageId) {
        const stage = await tx.pipelineStage.findFirst({
          where: { id: input.stageId, campaignId: current.campaignId },
          select: { kind: true },
        });
        if (!stage) throw new BadRequestException('Stage is not part of this lead\'s campaign');
        if (stage.kind === 'DNC') doNotContact = true;
        await tx.leadStageChange.create({
          data: { companyId: actor.companyId, leadId: id, fromStageId: current.stageId, toStageId: input.stageId, changedById: actor.id },
        });
      }

      const { customFields, state: rawState, timezone, ...rest } = input;
      const state = rawState === undefined ? undefined : normalizeState(rawState);
      let mergedCustom: Prisma.InputJsonValue | undefined;
      if (customFields) {
        const merged: Record<string, unknown> = { ...(current.customFields as Record<string, unknown>) };
        for (const [k, v] of Object.entries(customFields)) {
          if (v === null) delete merged[k];
          else merged[k] = v;
        }
        mergedCustom = merged as Prisma.InputJsonValue;
      }
      const textFields = Object.fromEntries(
        Object.entries(rest).map(([k, v]) => [k, typeof v === 'string' ? blankToNull(v) ?? (k === 'phone' ? v : null) : v]),
      );

      const lead = await tx.lead.update({
        where: { id },
        data: {
          ...textFields,
          state,
          // A state change re-derives the zone unless one is given.
          timezone: timezone ?? (state !== undefined && state ? resolveLeadTimezone(null, state, current.timezone) : undefined),
          customFields: mergedCustom,
          doNotContact,
        },
        select: leadViewSelect,
      });
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: 'lead.update',
          entityType: 'lead',
          entityId: id,
          metadata: { fields: Object.keys(input) },
          meta,
        },
        tx,
      );
      return lead;
    });
  }

  async bulk(input: BulkInput, meta: RequestMeta): Promise<{ count: number }> {
    const actor = this.access.actor();
    if (actor.role === 'AGENT' && input.action !== 'stage') throw new ForbiddenException('Only managers and admins can do this');
    const scope = await this.scopeWhere(actor);
    const leads = await this.prisma.lead.findMany({
      where: { AND: [scope, { id: { in: input.ids } }] },
      select: { id: true, stageId: true, campaignId: true },
    });
    if (leads.length !== new Set(input.ids).size) throw new NotFoundException('Some leads were not found');
    const ids = leads.map((l) => l.id);

    return this.prisma.$transaction(async (tx) => {
      let count = 0;
      if (input.action === 'assign') {
        await this.access.assertPermission('ASSIGN_LEADS', actor);
        if (input.assignedToId) await this.assertAssignable(actor, [input.assignedToId]);
        count = (await tx.lead.updateMany({ where: { id: { in: ids } }, data: { assignedToId: input.assignedToId } })).count;
      } else if (input.action === 'stage') {
        const stage = await tx.pipelineStage.findFirst({
          where: { id: input.stageId, companyId: actor.companyId },
          select: { campaignId: true, kind: true },
        });
        if (!stage || leads.some((l) => l.campaignId !== stage.campaignId)) {
          throw new BadRequestException('All leads must be in the stage\'s campaign');
        }
        const changing = leads.filter((l) => l.stageId !== input.stageId);
        count = (
          await tx.lead.updateMany({
            where: { id: { in: changing.map((l) => l.id) } },
            data: { stageId: input.stageId, ...(stage.kind === 'DNC' && { doNotContact: true }) },
          })
        ).count;
        await tx.leadStageChange.createMany({
          data: changing.map((l) => ({
            companyId: actor.companyId,
            leadId: l.id,
            fromStageId: l.stageId,
            toStageId: input.stageId,
            changedById: actor.id,
          })),
        });
      } else {
        await this.access.assertPermission('IMPORT_LEADS', actor);
        count = (await tx.lead.deleteMany({ where: { id: { in: ids } } })).count;
      }
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: `lead.bulk_${input.action}`,
          entityType: 'lead',
          metadata: { count },
          meta,
        },
        tx,
      );
      return { count };
    });
  }

  async remove(id: string, meta: RequestMeta): Promise<void> {
    await this.bulk({ action: 'delete', ids: [id] }, meta);
  }

  async stageHistory(id: string) {
    await this.findVisible(id);
    const changes = await this.prisma.leadStageChange.findMany({
      where: { leadId: id },
      orderBy: { createdAt: 'desc' },
      take: 200,
    });
    const stageIds = [...new Set(changes.flatMap((c) => [c.fromStageId, c.toStageId]).filter((x): x is string => !!x))];
    const userIds = [...new Set(changes.map((c) => c.changedById).filter((x): x is string => !!x))];
    const [stages, users] = await Promise.all([
      this.prisma.pipelineStage.findMany({ where: { id: { in: stageIds } }, select: { id: true, name: true, color: true } }),
      this.prisma.user.findMany({ where: { id: { in: userIds } }, select: { id: true, firstName: true, lastName: true } }),
    ]);
    const stageById = new Map(stages.map((s) => [s.id, s]));
    const userById = new Map(users.map((u) => [u.id, u]));
    return changes.map((c) => ({
      id: c.id,
      createdAt: c.createdAt,
      from: c.fromStageId ? (stageById.get(c.fromStageId) ?? null) : null,
      to: stageById.get(c.toStageId) ?? null,
      changedBy: c.changedById ? (userById.get(c.changedById) ?? null) : null,
    }));
  }

  async notes(id: string) {
    await this.findVisible(id);
    const notes = await this.prisma.leadNote.findMany({ where: { leadId: id }, orderBy: { createdAt: 'desc' }, take: 200 });
    const authors = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(notes.map((n) => n.authorId).filter((x): x is string => !!x))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const byId = new Map(authors.map((a) => [a.id, a]));
    return notes.map((n) => ({ id: n.id, body: n.body, createdAt: n.createdAt, author: n.authorId ? (byId.get(n.authorId) ?? null) : null }));
  }

  async addNote(id: string, body: string) {
    const actor = this.access.actor();
    await this.findVisible(id, actor);
    const note = await this.prisma.leadNote.create({ data: { companyId: actor.companyId, leadId: id, authorId: actor.id, body } });
    return { id: note.id, body: note.body, createdAt: note.createdAt, author: { id: actor.id, firstName: actor.firstName, lastName: actor.lastName } };
  }

  /**
   * Imports a mapped sheet. Rows without a valid phone are reported, never
   * imported. A duplicate is a phone that already belongs to a lead of the
   * company (in any campaign) or appears earlier in the same sheet.
   */
  async import(input: ImportInput, meta: RequestMeta): Promise<ImportReport> {
    const actor = this.access.actor();
    if (actor.role === 'AGENT') throw new ForbiddenException('Only managers and admins import leads');
    await this.access.assertPermission('IMPORT_LEADS', actor);
    const campaign = await this.campaigns.get(input.campaignId);

    const assignees = input.assign.mode === 'none' ? [] : [...new Set(input.assign.userIds)];
    if (input.assign.mode !== 'none') {
      if (assignees.length === 0) throw new BadRequestException('Choose who receives the leads');
      if (input.assign.mode === 'single' && assignees.length !== 1) throw new BadRequestException('Choose one SDR');
      await this.access.assertPermission('ASSIGN_LEADS', actor);
      await this.assertAssignable(actor, assignees);
    }

    const report: ImportReport = { total: input.rows.length, valid: 0, imported: 0, invalid: [], duplicates: [], batchId: null };
    const parsed: { row: number; phone: string; data: ImportRow }[] = [];
    input.rows.forEach((data, i) => {
      const row = i + 1;
      const phone = data.phone ? toE164(data.phone) : null;
      if (!phone) {
        report.invalid.push({ row, reason: data.phone ? `Invalid phone number "${data.phone}"` : 'Missing phone number' });
        return;
      }
      parsed.push({ row, phone, data });
    });
    report.valid = parsed.length;

    const existing = await this.prisma.lead.findMany({
      where: { companyId: actor.companyId, phone: { in: [...new Set(parsed.map((p) => p.phone))] } },
      select: { phone: true },
    });
    const known = new Set(existing.map((e) => e.phone));
    const seen = new Set<string>();
    const toImport = parsed.filter((p) => {
      const inFile = seen.has(p.phone);
      seen.add(p.phone);
      if (inFile || known.has(p.phone)) {
        report.duplicates.push({ row: p.row, phone: p.phone, inFile });
        return input.duplicates === 'import';
      }
      return true;
    });

    const fieldKeys = new Set(campaign.fields.map((f) => f.key));
    const fallbackTz = input.timezone ?? campaign.timezone;
    if (input.dryRun || toImport.length === 0) {
      report.imported = input.dryRun ? toImport.length : 0;
      return report;
    }

    await this.prisma.$transaction(
      async (tx) => {
        const stageId = await CampaignsService.firstStage(tx, campaign.id);
        const batch = await tx.leadBatch.create({
          data: {
            companyId: actor.companyId,
            campaignId: campaign.id,
            name: input.batchName,
            fileName: input.fileName ?? null,
            listDate: day(input.listDate),
            uploadedById: actor.id,
            totalRows: report.total,
            importedRows: toImport.length,
            duplicateRows: report.duplicates.length,
            invalidRows: report.invalid.length,
          },
          select: { id: true },
        });
        report.batchId = batch.id;

        const rows: Prisma.LeadCreateManyInput[] = toImport.map((p, i) => {
          const d = p.data;
          const state = normalizeState(d.state);
          const custom = Object.fromEntries(
            Object.entries(d.customFields ?? {}).filter(([k, v]) => fieldKeys.has(k) && v.trim() !== ''),
          );
          return {
            companyId: actor.companyId,
            campaignId: campaign.id,
            batchId: batch.id,
            stageId,
            assignedToId: assignees.length ? assignees[i % assignees.length] : null,
            listDate: day(input.listDate),
            phone: p.phone,
            altPhones: (d.altPhones ?? '')
              .split(/[,;/|]/)
              .map((x) => toE164(x))
              .filter((x): x is string => !!x && x !== p.phone)
              .slice(0, 10),
            businessName: blankToNull(d.businessName),
            contactName: blankToNull(d.contactName),
            title: blankToNull(d.title),
            email: blankToNull(d.email),
            website: blankToNull(d.website),
            address: blankToNull(d.address),
            city: blankToNull(d.city),
            state,
            zip: blankToNull(d.zip),
            timezone: resolveLeadTimezone(d.timezone, state, fallbackTz),
            decisionMakerName: blankToNull(d.decisionMakerName),
            decisionMakerTitle: blankToNull(d.decisionMakerTitle),
            decisionMakerEmail: blankToNull(d.decisionMakerEmail),
            decisionMakerPhone: d.decisionMakerPhone ? toE164(d.decisionMakerPhone) : null,
            customFields: custom,
          };
        });
        for (let i = 0; i < rows.length; i += 1000) {
          await tx.lead.createMany({ data: rows.slice(i, i + 1000) });
        }
        await this.audit.record(
          {
            companyId: actor.companyId,
            actorUserId: actor.id,
            action: 'lead.import',
            entityType: 'lead_batch',
            entityId: batch.id,
            metadata: { total: report.total, imported: rows.length, duplicates: report.duplicates.length, invalid: report.invalid.length },
            meta,
          },
          tx,
        );
      },
      { timeout: 60_000 },
    );
    report.imported = toImport.length;
    return report;
  }

  async batches(campaignId?: string) {
    const actor = this.access.actor();
    const campaignWhere = await this.campaigns.visibleWhere(actor);
    return this.prisma.leadBatch.findMany({
      where: { companyId: actor.companyId, campaign: campaignWhere, ...(campaignId && { campaignId }) },
      orderBy: [{ listDate: 'desc' }, { createdAt: 'desc' }],
      take: 200,
    });
  }

  /** Leads can go to active SDRs (or managers) the caller directs. */
  private async assertAssignable(actor: AuthUser, userIds: string[]) {
    const visible = await this.access.visibleUserIds(actor);
    const users = await this.prisma.user.findMany({
      where: {
        id: { in: userIds },
        companyId: actor.companyId,
        isActive: true,
        role: { in: ['AGENT', 'MANAGER'] },
        ...(visible && { id: { in: userIds.filter((id) => visible.includes(id)) } }),
      },
      select: { id: true },
    });
    if (users.length !== new Set(userIds).size) throw new NotFoundException('SDR not found');
  }
}

/** listDate filter for year / month / week of month, or an explicit range. */
export function periodRange(q: Pick<ListLeadsQuery, 'year' | 'month' | 'week' | 'from' | 'to'>): Prisma.DateTimeFilter | null {
  if (q.from || q.to) {
    return { ...(q.from && { gte: day(q.from) }), ...(q.to && { lte: day(q.to) }) };
  }
  if (!q.year) return null;
  if (!q.month) return { gte: new Date(Date.UTC(q.year, 0, 1)), lt: new Date(Date.UTC(q.year + 1, 0, 1)) };
  const monthStart = Date.UTC(q.year, q.month - 1, 1);
  const monthEnd = Date.UTC(q.year, q.month, 1);
  if (!q.week) return { gte: new Date(monthStart), lt: new Date(monthEnd) };
  const start = Date.UTC(q.year, q.month - 1, 1 + (q.week - 1) * 7);
  const end = Math.min(Date.UTC(q.year, q.month - 1, 1 + q.week * 7), monthEnd);
  return { gte: new Date(start), lt: new Date(end) };
}
