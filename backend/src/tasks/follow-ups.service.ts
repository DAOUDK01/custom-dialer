import { BadRequestException, Injectable } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { FollowUpInput } from '../calls/calls.schemas.js';
import { isValidTimezone, zonedTimeToUtc } from '../common/timezones.js';

type Tx = Prisma.TransactionClient;

const OPEN: ('OPEN' | 'IN_PROGRESS')[] = ['OPEN', 'IN_PROGRESS'];
/** Reminder lead time before a callback or task is due. */
export const REMINDER_BEFORE_MS = 10 * 60_000;

/**
 * Callbacks ("follow-ups") are tasks of type FOLLOW_UP linked to a lead.
 * The lead's nextFollowUpAt mirrors the earliest open one, which is what the
 * calling queue sorts by.
 */
@Injectable()
export class FollowUpsService {
  /**
   * Creates what the after-call panel asked for. A callback time is the
   * prospect's local wall time; it is converted with their zone, so US
   * daylight-saving changes are applied for the actual date.
   */
  async create(tx: Tx, actor: AuthUser, leadId: string, leadTimezone: string, input: FollowUpInput): Promise<string | null> {
    if (input.type === 'none') return null;
    const lead = await tx.lead.findUniqueOrThrow({
      where: { id: leadId },
      select: { assignedToId: true, businessName: true, contactName: true, phone: true },
    });
    const name = lead.businessName ?? lead.contactName ?? lead.phone;

    if (input.type === 'callback') {
      const zone = input.timezone && isValidTimezone(input.timezone) ? input.timezone : leadTimezone;
      const dueAt = zonedTimeToUtc(input.date, input.time, zone);
      if (dueAt.getTime() < Date.now() - 5 * 60_000) throw new BadRequestException('The callback time is in the past');
      const task = await tx.task.create({
        data: {
          companyId: actor.companyId,
          type: 'FOLLOW_UP',
          title: `Call back ${name}`,
          description: input.note || null,
          assigneeId: lead.assignedToId ?? actor.id,
          createdById: actor.id,
          leadId,
          dueAt,
          prospectTimezone: zone,
          priority: 'HIGH',
          reminderAt: new Date(dueAt.getTime() - REMINDER_BEFORE_MS),
        },
        select: { id: true },
      });
      return task.id;
    }

    const dueAt = new Date(input.dueAt);
    const task = await tx.task.create({
      data: {
        companyId: actor.companyId,
        type: 'TASK',
        title: input.title,
        description: input.description || null,
        assigneeId: actor.id,
        createdById: actor.id,
        leadId,
        dueAt,
        priority: input.priority,
        reminderAt: new Date(dueAt.getTime() - REMINDER_BEFORE_MS),
      },
      select: { id: true },
    });
    return task.id;
  }

  /** Callbacks due now (or within 15 minutes) are done once the lead was called. */
  async completeDueCallbacks(tx: Tx, actor: AuthUser, leadId: string, now: Date): Promise<void> {
    await tx.task.updateMany({
      where: { leadId, type: 'FOLLOW_UP', status: { in: OPEN }, dueAt: { lte: new Date(now.getTime() + 15 * 60_000) } },
      data: { status: 'DONE', completedAt: now, completedById: actor.id },
    });
  }

  async cancelOpenCallbacks(tx: Tx, _actor: AuthUser, leadId: string): Promise<void> {
    await tx.task.updateMany({ where: { leadId, type: 'FOLLOW_UP', status: { in: OPEN } }, data: { status: 'CANCELLED' } });
  }

  async syncNextFollowUp(tx: Tx, leadId: string): Promise<void> {
    const next = await tx.task.findFirst({
      where: { leadId, type: 'FOLLOW_UP', status: { in: OPEN }, dueAt: { not: null } },
      orderBy: { dueAt: 'asc' },
      select: { dueAt: true },
    });
    await tx.lead.update({ where: { id: leadId }, data: { nextFollowUpAt: next?.dueAt ?? null } });
  }
}
