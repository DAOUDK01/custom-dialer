import { BadRequestException, ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../database/prisma.service.js';
import { LeadsService } from '../leads/leads.service.js';
import { dateTimeLabel } from '../tasks/labels.js';
import { NotificationsService } from '../tasks/notifications.service.js';
import type {
  BookInput,
  CreateCloserInput,
  ListAppointmentsQuery,
  SlotsQuery,
  UpdateAppointmentInput,
  UpdateCloserInput,
  WeeklyHours,
} from './calendar.schemas.js';
import { dateIn, freeSlots, withinWindows, workingWindows, addDays } from './slots.js';

const closerSelect = {
  id: true,
  name: true,
  email: true,
  userId: true,
  timezone: true,
  weeklyHours: true,
  meetingMinutes: true,
  bufferMinutes: true,
  isActive: true,
} satisfies Prisma.CloserSelect;

const appointmentSelect = {
  id: true,
  leadId: true,
  closerId: true,
  bookedById: true,
  startsAt: true,
  endsAt: true,
  prospectTimezone: true,
  status: true,
  notes: true,
  meetingUrl: true,
  cancelReason: true,
  rescheduledCount: true,
  createdAt: true,
  closer: { select: { id: true, name: true, timezone: true } },
  lead: { select: { id: true, businessName: true, contactName: true, phone: true, timezone: true, assignedToId: true } },
} satisfies Prisma.AppointmentSelect;

type Tx = Prisma.TransactionClient;

/**
 * Internal calendar: closers with weekly hours, appointments tied to leads,
 * no double bookings (checked here and enforced by an exclusion constraint).
 */
@Injectable()
export class CalendarService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly leads: LeadsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  /* ─── Closers ─────────────────────────────────────────────────────────── */

  listClosers(includeInactive: boolean) {
    const actor = this.access.actor();
    return this.prisma.closer.findMany({
      where: { companyId: actor.companyId, ...(!includeInactive && { isActive: true }) },
      select: closerSelect,
      orderBy: { name: 'asc' },
    });
  }

  async createCloser(input: CreateCloserInput, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('MANAGE_CAMPAIGNS', actor);
    if (input.userId) await this.assertUser(input.userId, actor);
    const closer = await this.prisma.closer.create({ data: { ...input, companyId: actor.companyId }, select: closerSelect });
    await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'closer.create', entityType: 'closer', entityId: closer.id, meta });
    return closer;
  }

  async updateCloser(id: string, input: UpdateCloserInput, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('MANAGE_CAMPAIGNS', actor);
    await this.findCloser(id, actor, true);
    if (input.userId) await this.assertUser(input.userId, actor);
    const closer = await this.prisma.closer.update({ where: { id }, data: input, select: closerSelect });
    await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'closer.update', entityType: 'closer', entityId: id, meta });
    return closer;
  }

  /** Free slots of a closer for some days (days counted in the closer's zone). */
  async slots(q: SlotsQuery) {
    const actor = this.access.actor();
    const closer = await this.findCloser(q.closerId, actor);
    const first = q.from ?? dateIn(closer.timezone, new Date());
    const windows = workingWindows(closer.weeklyHours as WeeklyHours, closer.timezone, first, q.days);
    if (windows.length === 0) return { closer, slots: [] };
    const booked = await this.prisma.appointment.findMany({
      where: {
        closerId: closer.id,
        status: 'SCHEDULED',
        startsAt: { lt: windows[windows.length - 1].end },
        endsAt: { gt: windows[0].start },
      },
      select: { startsAt: true, endsAt: true },
    });
    const slots = freeSlots(
      windows,
      booked.map((b) => ({ start: b.startsAt, end: b.endsAt })),
      closer.meetingMinutes,
      closer.bufferMinutes,
      new Date(),
    );
    return { closer, from: first, to: addDays(first, q.days - 1), slots: slots.map((s) => ({ startsAt: s.start, endsAt: s.end })) };
  }

  /* ─── Appointments ────────────────────────────────────────────────────── */

  async list(q: ListAppointmentsQuery) {
    const actor = this.access.actor();
    const where: Prisma.AppointmentWhereInput = {
      companyId: actor.companyId,
      AND: [await this.visibleWhere(actor)],
      ...(q.includeCancelled === 'false' && { status: { not: 'CANCELLED' } }),
      ...(q.closerId && { closerId: q.closerId }),
      ...(q.leadId && { leadId: q.leadId }),
      ...((q.from || q.to) && { startsAt: { ...(q.from && { gte: new Date(q.from) }), ...(q.to && { lt: new Date(q.to) }) } }),
    };
    return this.prisma.appointment.findMany({ where, select: appointmentSelect, orderBy: { startsAt: 'asc' }, take: 1000 });
  }

  async book(input: BookInput, meta: RequestMeta) {
    const actor = this.access.actor();
    const lead = await this.leads.findVisible(input.leadId, actor);
    const closer = await this.findCloser(input.closerId, actor);
    const startsAt = new Date(input.startsAt);
    const endsAt = new Date(startsAt.getTime() + (input.durationMinutes ?? closer.meetingMinutes) * 60_000);
    if (startsAt.getTime() < Date.now() - 60_000) throw new BadRequestException('That time has already passed');
    this.assertHours(closer, startsAt, endsAt, input.allowOutsideHours, actor);

    const appointment = await this.withOverlapGuard(() =>
      this.prisma.$transaction(async (tx) => {
        await this.assertFree(tx, closer.id, startsAt, endsAt);
        const created = await tx.appointment.create({
          data: {
            companyId: actor.companyId,
            leadId: lead.id,
            closerId: closer.id,
            bookedById: actor.id,
            startsAt,
            endsAt,
            prospectTimezone: lead.timezone,
            notes: input.notes ?? null,
            meetingUrl: input.meetingUrl ?? null,
          },
          select: appointmentSelect,
        });
        // Move the lead to the campaign's "booked" stage if it is still open.
        if (lead.stage.kind === 'OPEN') {
          const booked = await tx.pipelineStage.findFirst({ where: { campaignId: lead.campaignId, kind: 'BOOKED' }, orderBy: { position: 'asc' }, select: { id: true } });
          if (booked) {
            await tx.lead.update({ where: { id: lead.id }, data: { stageId: booked.id } });
            await tx.leadStageChange.create({ data: { companyId: actor.companyId, leadId: lead.id, fromStageId: lead.stageId, toStageId: booked.id, changedById: actor.id } });
          }
        }
        await tx.leadNote.create({
          data: {
            companyId: actor.companyId,
            leadId: lead.id,
            authorId: actor.id,
            body: `Appointment booked with ${closer.name}: ${dateTimeLabel(startsAt, lead.timezone)}`,
          },
        });
        await this.notifyPeople(tx, actor, created, 'appointment.booked', 'New appointment');
        await this.audit.record(
          { companyId: actor.companyId, actorUserId: actor.id, action: 'appointment.book', entityType: 'appointment', entityId: created.id, meta },
          tx,
        );
        return created;
      }),
    );
    return appointment;
  }

  async update(id: string, input: UpdateAppointmentInput, meta: RequestMeta) {
    const actor = this.access.actor();
    const current = await this.findVisible(id, actor);
    if (current.status === 'CANCELLED') throw new ConflictException('This appointment was cancelled');
    const moving = input.startsAt !== undefined || input.closerId !== undefined || input.durationMinutes !== undefined;
    const closer = await this.findCloser(input.closerId ?? current.closerId, actor);
    const startsAt = input.startsAt ? new Date(input.startsAt) : current.startsAt;
    const endsAt = new Date(startsAt.getTime() + (input.durationMinutes ?? (current.endsAt.getTime() - current.startsAt.getTime()) / 60_000) * 60_000);
    if (moving) {
      if (startsAt.getTime() < Date.now() - 60_000) throw new BadRequestException('That time has already passed');
      this.assertHours(closer, startsAt, endsAt, input.allowOutsideHours ?? false, actor);
    }
    return this.withOverlapGuard(() =>
      this.prisma.$transaction(async (tx) => {
        if (moving || input.status === 'SCHEDULED') await this.assertFree(tx, closer.id, startsAt, endsAt, id);
        const updated = await tx.appointment.update({
          where: { id },
          data: {
            closerId: closer.id,
            startsAt,
            endsAt,
            status: input.status,
            notes: input.notes,
            meetingUrl: input.meetingUrl,
            ...(moving && { rescheduledCount: { increment: 1 } }),
          },
          select: appointmentSelect,
        });
        if (moving) {
          await tx.leadNote.create({
            data: {
              companyId: actor.companyId,
              leadId: current.leadId,
              authorId: actor.id,
              body: `Appointment rescheduled to ${dateTimeLabel(startsAt, current.prospectTimezone)} with ${closer.name}`,
            },
          });
          await this.notifyPeople(tx, actor, updated, 'appointment.rescheduled', 'Appointment moved');
        }
        await this.audit.record(
          { companyId: actor.companyId, actorUserId: actor.id, action: moving ? 'appointment.reschedule' : 'appointment.update', entityType: 'appointment', entityId: id, meta },
          tx,
        );
        return updated;
      }),
    );
  }

  async cancel(id: string, reason: string | undefined, meta: RequestMeta) {
    const actor = this.access.actor();
    const current = await this.findVisible(id, actor);
    if (current.status === 'CANCELLED') return current;
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.appointment.update({ where: { id }, data: { status: 'CANCELLED', cancelReason: reason ?? null }, select: appointmentSelect });
      await tx.leadNote.create({
        data: {
          companyId: actor.companyId,
          leadId: current.leadId,
          authorId: actor.id,
          body: `Appointment on ${dateTimeLabel(current.startsAt, current.prospectTimezone)} cancelled${reason ? `: ${reason}` : ''}`,
        },
      });
      await this.notifyPeople(tx, actor, updated, 'appointment.cancelled', 'Appointment cancelled');
      await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'appointment.cancel', entityType: 'appointment', entityId: id, meta }, tx);
      return updated;
    });
  }

  /* ─── Helpers ─────────────────────────────────────────────────────────── */

  /** Appointments of leads you can see, that you booked, or where you are the closer. */
  private async visibleWhere(actor: AuthUser): Promise<Prisma.AppointmentWhereInput> {
    if (actor.role === 'ADMIN') return {};
    return { OR: [{ lead: await this.leads.scopeWhere(actor) }, { bookedById: actor.id }, { closer: { userId: actor.id } }] };
  }

  private async findVisible(id: string, actor: AuthUser) {
    const a = await this.prisma.appointment.findFirst({ where: { id, companyId: actor.companyId, AND: [await this.visibleWhere(actor)] }, select: appointmentSelect });
    if (!a) throw new NotFoundException('Appointment not found');
    return a;
  }

  private async findCloser(id: string, actor: AuthUser, includeInactive = false) {
    const c = await this.prisma.closer.findFirst({ where: { id, companyId: actor.companyId, ...(!includeInactive && { isActive: true }) }, select: closerSelect });
    if (!c) throw new NotFoundException('Closer not found');
    return c;
  }

  private async assertUser(userId: string, actor: AuthUser) {
    const u = await this.prisma.user.findFirst({ where: { id: userId, companyId: actor.companyId }, select: { id: true } });
    if (!u) throw new NotFoundException('User not found');
  }

  private assertHours(closer: { weeklyHours: unknown; timezone: string }, start: Date, end: Date, allowOutside: boolean, actor: AuthUser) {
    const firstDay = addDays(dateIn(closer.timezone, start), -1);
    const windows = workingWindows(closer.weeklyHours as WeeklyHours, closer.timezone, firstDay, 3);
    if (withinWindows(windows, start, end)) return;
    if (allowOutside && actor.role !== 'AGENT') return;
    if (allowOutside) throw new ForbiddenException('Only managers can book outside the closer’s hours');
    throw new BadRequestException('That time is outside the closer’s available hours');
  }

  private async assertFree(tx: Tx, closerId: string, start: Date, end: Date, exceptId?: string) {
    const clash = await tx.appointment.findFirst({
      where: { closerId, status: 'SCHEDULED', startsAt: { lt: end }, endsAt: { gt: start }, ...(exceptId && { id: { not: exceptId } }) },
      select: { id: true },
    });
    if (clash) throw new ConflictException('The closer already has an appointment at that time');
  }

  /** Two bookings racing for one slot: the database constraint has the last word. */
  private async withOverlapGuard<T>(fn: () => Promise<T>): Promise<T> {
    try {
      return await fn();
    } catch (e) {
      const text = `${(e as Error).message} ${JSON.stringify((e as { cause?: unknown }).cause ?? '')}`;
      if (text.includes('appointments_no_overlap') || text.includes('23P01')) {
        throw new ConflictException('The closer already has an appointment at that time');
      }
      throw e;
    }
  }

  private async notifyPeople(
    tx: Tx,
    actor: AuthUser,
    a: { id: string; leadId: string; startsAt: Date; prospectTimezone: string; closer: { id: string; name: string }; lead: { businessName: string | null; contactName: string | null; assignedToId: string | null } },
    type: string,
    title: string,
  ) {
    const closer = await tx.closer.findUnique({ where: { id: a.closer.id }, select: { userId: true } });
    const who = a.lead.businessName ?? a.lead.contactName ?? 'a lead';
    const recipients = new Set([closer?.userId, a.lead.assignedToId].filter((u): u is string => !!u && u !== actor.id));
    for (const userId of recipients) {
      await this.notifications.create(tx, {
        companyId: actor.companyId,
        userId,
        type,
        title: `${title}: ${who}`,
        body: `${dateTimeLabel(a.startsAt, a.prospectTimezone)} with ${a.closer.name}`,
        link: `/leads/${a.leadId}?tab=tasks`,
      });
    }
  }
}
