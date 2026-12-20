import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { isWithinCallingHours } from '../common/timezones.js';
import { PrismaService } from '../database/prisma.service.js';
import { LeadsService, periodRange } from '../leads/leads.service.js';
import { PhoneNumbersService } from '../phone-numbers/phone-numbers.service.js';
import { FollowUpsService } from '../tasks/follow-ups.service.js';
import type { CallEventInput, DispositionInput, ListCallsQuery, QueueQuery, StartCallInput } from './calls.schemas.js';

export const callViewSelect = {
  id: true,
  userId: true,
  leadId: true,
  campaignId: true,
  direction: true,
  fromNumber: true,
  toNumber: true,
  status: true,
  startedAt: true,
  answeredAt: true,
  endedAt: true,
  durationSec: true,
  outcome: true,
  notes: true,
  recordingUrl: true,
  dispositionAt: true,
  failureReason: true,
  lead: { select: { id: true, businessName: true, contactName: true } },
} satisfies Prisma.CallSelect;

/** Leads in these stage kinds are finished: they never come back as cold leads. */
const CLOSED_KINDS = ['DNC', 'WON', 'LOST', 'BOOKED'] as const;
/** A cold lead just dialed waits this long before it can come up again. */
const RETRY_AFTER_MS = 60 * 60_000;

/**
 * Call log and the SDR calling workflow: start → progress events →
 * disposition (outcome, stage, follow-up) → next lead from the queue.
 */
@Injectable()
export class CallsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly leads: LeadsService,
    private readonly followUps: FollowUpsService,
    private readonly audit: AuditService,
    private readonly phoneNumbers: PhoneNumbersService,
  ) {}

  async start(input: StartCallInput) {
    const actor = this.access.actor();
    if (input.fromNumber) await this.phoneNumbers.assertCanCallFrom(actor, input.fromNumber);
    let campaignId: string | null = null;
    if (input.leadId) {
      const lead = await this.leads.findVisible(input.leadId, actor);
      if (lead.doNotContact || lead.stage.kind === 'DNC') {
        throw new ConflictException('This lead is marked “do not contact”');
      }
      campaignId = lead.campaignId;
    }
    return this.prisma.call.create({
      data: {
        companyId: actor.companyId,
        userId: actor.id,
        leadId: input.leadId ?? null,
        campaignId,
        toNumber: input.toNumber,
        fromNumber: input.fromNumber ?? null,
      },
      select: callViewSelect,
    });
  }

  async event(id: string, input: CallEventInput) {
    const actor = this.access.actor();
    const call = await this.ownCall(id, actor);
    const now = new Date();
    const data: Prisma.CallUpdateInput = { providerCallId: input.providerCallId };
    if (input.event === 'ringing' && call.status === 'INITIATED') data.status = 'RINGING';
    if (input.event === 'answered' && !call.answeredAt) {
      data.status = 'ANSWERED';
      data.answeredAt = now;
    }
    if ((input.event === 'ended' || input.event === 'failed') && !call.endedAt) {
      data.endedAt = now;
      data.status = input.event === 'failed' && !call.answeredAt ? 'FAILED' : 'COMPLETED';
      data.failureReason = input.failureReason;
      data.durationSec = call.answeredAt ? Math.max(0, Math.round((now.getTime() - call.answeredAt.getTime()) / 1000)) : 0;
    }
    return this.prisma.call.update({ where: { id }, data, select: callViewSelect });
  }

  /**
   * The after-call panel. Records the outcome on the call and the lead, moves
   * the lead's stage (with history), keeps the notes and creates the
   * follow-up, all in one transaction.
   */
  async disposition(id: string, input: DispositionInput, meta: RequestMeta) {
    const actor = this.access.actor();
    const call = await this.ownCall(id, actor);
    if (call.dispositionAt) throw new ConflictException('This call already has an outcome');

    return this.prisma.$transaction(async (tx) => {
      const now = new Date();
      await tx.call.update({
        where: { id },
        data: {
          outcome: input.outcome,
          notes: input.notes || null,
          dispositionAt: now,
          // A call saved before its "ended" event arrived is closed here.
          ...(!call.endedAt && {
            endedAt: now,
            status: call.answeredAt ? 'COMPLETED' : 'FAILED',
            durationSec: call.answeredAt ? Math.round((now.getTime() - call.answeredAt.getTime()) / 1000) : 0,
          }),
        },
      });

      let followUpId: string | null = null;
      if (call.leadId) {
        const lead = await tx.lead.findUniqueOrThrow({ where: { id: call.leadId }, select: { stageId: true, campaignId: true, timezone: true } });
        let stageId = input.stageId;
        if (!stageId && input.outcome === 'DO_NOT_CONTACT') {
          stageId = (await tx.pipelineStage.findFirst({ where: { campaignId: lead.campaignId, kind: 'DNC' }, select: { id: true } }))?.id;
        }
        let dnc = input.outcome === 'DO_NOT_CONTACT';
        if (stageId && stageId !== lead.stageId) {
          const stage = await tx.pipelineStage.findFirst({ where: { id: stageId, campaignId: lead.campaignId }, select: { kind: true } });
          if (!stage) throw new BadRequestException('Stage is not part of this lead\'s campaign');
          if (stage.kind === 'DNC') dnc = true;
          await tx.leadStageChange.create({
            data: { companyId: actor.companyId, leadId: call.leadId, fromStageId: lead.stageId, toStageId: stageId, changedById: actor.id },
          });
        }
        await tx.lead.update({
          where: { id: call.leadId },
          data: {
            stageId: stageId ?? undefined,
            callAttempts: { increment: 1 },
            lastCalledAt: call.startedAt,
            lastOutcome: input.outcome,
            ...(dnc && { doNotContact: true }),
          },
        });
        if (input.notes) {
          await tx.leadNote.create({ data: { companyId: actor.companyId, leadId: call.leadId, authorId: actor.id, body: input.notes } });
        }
        // An outcome on a lead completes its due callbacks: they were this call.
        await this.followUps.completeDueCallbacks(tx, actor, call.leadId, now);
        if (dnc) await this.followUps.cancelOpenCallbacks(tx, actor, call.leadId);
        else followUpId = await this.followUps.create(tx, actor, call.leadId, lead.timezone, input.followUp);
        await this.followUps.syncNextFollowUp(tx, call.leadId);
      } else if (input.followUp.type !== 'none') {
        throw new BadRequestException('Follow-ups need a lead');
      }

      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: 'call.disposition',
          entityType: 'call',
          entityId: id,
          metadata: { outcome: input.outcome, followUp: input.followUp.type },
          meta,
        },
        tx,
      );
      const saved = await tx.call.findUniqueOrThrow({ where: { id }, select: callViewSelect });
      return { call: saved, followUpId };
    });
  }

  async list(query: ListCallsQuery) {
    const actor = this.access.actor();
    const and: Prisma.CallWhereInput[] = [{ companyId: actor.companyId }];
    if (query.leadId) {
      // Everyone who can see the lead sees its whole call history.
      await this.leads.findVisible(query.leadId, actor);
      and.push({ leadId: query.leadId });
    } else {
      const visible = await this.access.visibleUserIds(actor);
      if (visible) and.push({ userId: { in: visible } });
    }
    if (query.userId) and.push({ userId: query.userId });
    if (query.fromNumber) and.push({ fromNumber: query.fromNumber });
    if (query.from || query.to) {
      and.push({ startedAt: { ...(query.from && { gte: new Date(query.from) }), ...(query.to && { lt: new Date(query.to) }) } });
    }
    const where = { AND: and };
    const [items, total] = await Promise.all([
      this.prisma.call.findMany({
        where,
        select: callViewSelect,
        orderBy: { startedAt: 'desc' },
        skip: (query.page - 1) * query.pageSize,
        take: query.pageSize,
      }),
      this.prisma.call.count({ where }),
    ]);
    const users = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(items.map((c) => c.userId))] } },
      select: { id: true, firstName: true, lastName: true },
    });
    const byId = new Map(users.map((u) => [u.id, u]));
    return { items: items.map((c) => ({ ...c, user: byId.get(c.userId) ?? null })), total };
  }

  /**
   * The caller's calling queue: due and overdue callbacks first (oldest
   * first), then cold leads (fewest attempts, longest untouched). Cold leads
   * only while it is calling time in the prospect's zone; callbacks keep the
   * time the prospect asked for. Do-not-contact and closed leads never appear.
   */
  async queue(query: QueueQuery) {
    const actor = this.access.actor();
    const now = new Date();
    const range = periodRange(query);
    const base: Prisma.LeadWhereInput = {
      companyId: actor.companyId,
      assignedToId: actor.id,
      doNotContact: false,
      campaign: { isActive: true },
      stage: { kind: { not: 'DNC' } },
      ...(query.campaignId && { campaignId: query.campaignId }),
      ...(range && { listDate: range }),
    };
    const select = {
      id: true,
      businessName: true,
      contactName: true,
      phone: true,
      timezone: true,
      callAttempts: true,
      lastCalledAt: true,
      lastOutcome: true,
      nextFollowUpAt: true,
      listDate: true,
      stage: { select: { id: true, name: true, color: true, kind: true } },
      campaign: { select: { id: true, name: true, callingHoursStart: true, callingHoursEnd: true, callingDays: true } },
    } satisfies Prisma.LeadSelect;

    const [due, cold, scheduled] = await Promise.all([
      this.prisma.lead.findMany({
        where: { ...base, nextFollowUpAt: { lte: now } },
        select,
        orderBy: { nextFollowUpAt: 'asc' },
        take: query.limit,
      }),
      this.prisma.lead.findMany({
        where: {
          ...base,
          nextFollowUpAt: null,
          stage: { kind: { notIn: [...CLOSED_KINDS] } },
          OR: [{ lastCalledAt: null }, { lastCalledAt: { lt: new Date(now.getTime() - RETRY_AFTER_MS) } }],
        },
        select,
        orderBy: [{ callAttempts: 'asc' }, { lastCalledAt: { sort: 'asc', nulls: 'first' } }, { listDate: 'asc' }, { id: 'asc' }],
        take: 500,
      }),
      this.prisma.lead.count({ where: { ...base, nextFollowUpAt: { gt: now } } }),
    ]);

    let outsideHours = 0;
    const callableCold = cold.filter((l) => {
      const ok = isWithinCallingHours(now, l.timezone, {
        start: l.campaign.callingHoursStart,
        end: l.campaign.callingHoursEnd,
        days: l.campaign.callingDays,
      });
      if (!ok) outsideHours++;
      return ok;
    });

    const items = [
      ...due.map((l) => ({ ...l, reason: l.nextFollowUpAt! < new Date(now.getTime() - 15 * 60_000) ? ('overdue' as const) : ('due' as const) })),
      ...callableCold.map((l) => ({ ...l, reason: l.callAttempts === 0 ? ('new' as const) : ('retry' as const) })),
    ].slice(0, query.limit);
    return { items, outsideHours, scheduledLater: scheduled };
  }

  private async ownCall(id: string, actor: AuthUser) {
    const call = await this.prisma.call.findFirst({ where: { id, companyId: actor.companyId, userId: actor.id } });
    if (!call) throw new NotFoundException('Call not found');
    return call;
  }
}
