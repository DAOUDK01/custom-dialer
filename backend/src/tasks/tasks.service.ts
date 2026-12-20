import { BadRequestException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import type { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { AuditService } from '../audit/audit.service.js';
import type { AuthUser } from '../auth/auth.types.js';
import type { RequestMeta } from '../common/request-meta.js';
import { isValidTimezone, localParts, zonedTimeToUtc } from '../common/timezones.js';
import { PrismaService } from '../database/prisma.service.js';
import { LeadsService } from '../leads/leads.service.js';
import { NotificationsService } from './notifications.service.js';
import { FollowUpsService } from './follow-ups.service.js';
import type { CreateTaskInput, ListTasksQuery, UpdateTaskInput } from './tasks.schemas.js';

type Tx = Prisma.TransactionClient;

const person = { select: { id: true, firstName: true, lastName: true } } as const;

export const taskViewSelect = {
  id: true,
  type: true,
  title: true,
  description: true,
  assigneeId: true,
  createdById: true,
  leadId: true,
  dueAt: true,
  prospectTimezone: true,
  priority: true,
  status: true,
  reminderAt: true,
  checklist: true,
  recurrence: true,
  recurrenceEndsAt: true,
  seriesId: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  lead: { select: { id: true, businessName: true, contactName: true, phone: true, timezone: true } },
} satisfies Prisma.TaskSelect;

type TaskRow = Prisma.TaskGetPayload<{ select: typeof taskViewSelect }>;

const OPEN = ['OPEN', 'IN_PROGRESS'] as const;

/** Next occurrence of a recurring task; monthly keeps the day (clamped to the month's end). */
export function nextOccurrence(from: Date, recurrence: 'DAILY' | 'WEEKLY' | 'MONTHLY'): Date {
  const d = new Date(from);
  if (recurrence === 'DAILY') d.setUTCDate(d.getUTCDate() + 1);
  else if (recurrence === 'WEEKLY') d.setUTCDate(d.getUTCDate() + 7);
  else {
    const day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + 1);
    const last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
  }
  return d;
}

/**
 * Tasks: admins assign to anyone, managers (MANAGE_TASKS) to their teams,
 * SDRs create personal tasks. Assignees work their tasks (status,
 * checklist); creators and their managers can change everything.
 */
@Injectable()
export class TasksService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly leads: LeadsService,
    private readonly followUps: FollowUpsService,
    private readonly notifications: NotificationsService,
    private readonly audit: AuditService,
  ) {}

  async list(q: ListTasksQuery) {
    const actor = this.access.actor();
    const and: Prisma.TaskWhereInput[] = [{ companyId: actor.companyId }];

    if (q.leadId) {
      await this.leads.findVisible(q.leadId, actor);
      and.push({ leadId: q.leadId });
    } else if (q.scope === 'mine') {
      and.push({ assigneeId: actor.id });
    } else if (q.scope === 'created') {
      and.push({ createdById: actor.id });
    } else {
      const visible = await this.access.visibleUserIds(actor);
      if (visible) and.push({ assigneeId: { in: visible } });
    }
    if (q.assigneeId) and.push({ assigneeId: q.assigneeId });
    if (q.type) and.push({ type: q.type });

    const now = new Date();
    const tz = q.tz && isValidTimezone(q.tz) ? q.tz : await this.viewerTimezone(actor);
    const p = localParts(now, tz);
    const today = `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
    const startOfDay = zonedTimeToUtc(today, '00:00', tz);
    const endOfDay = new Date(startOfDay.getTime() + 24 * 3_600_000);

    let orderBy: Prisma.TaskOrderByWithRelationInput[] = [{ dueAt: { sort: 'asc', nulls: 'last' } }, { createdAt: 'desc' }];
    switch (q.view) {
      case 'today':
        and.push({ status: { in: [...OPEN] }, dueAt: { gte: startOfDay, lt: endOfDay } });
        break;
      case 'upcoming':
        and.push({ status: { in: [...OPEN] }, OR: [{ dueAt: { gte: endOfDay } }, { dueAt: null }] });
        break;
      case 'overdue':
        and.push({ status: { in: [...OPEN] }, dueAt: { lt: now } });
        break;
      case 'completed':
        and.push({ status: 'DONE' });
        orderBy = [{ completedAt: 'desc' }];
        break;
      default:
        if (!q.leadId) and.push({ status: { in: [...OPEN] } });
    }

    const tasks = await this.prisma.task.findMany({ where: { AND: and }, select: taskViewSelect, orderBy, take: q.limit });
    return this.withPeople(tasks);
  }

  /** Counts per view for the tabs and dashboards. */
  async counts(tz?: string) {
    const views = ['today', 'upcoming', 'overdue', 'completed'] as const;
    const result: Record<string, number> = {};
    for (const view of views) {
      result[view] = (await this.list({ scope: 'mine', view, tz, limit: 500 })).length;
    }
    return result;
  }

  async get(id: string) {
    const actor = this.access.actor();
    const task = await this.findVisible(id, actor);
    return (await this.withPeople([task]))[0];
  }

  async create(input: CreateTaskInput, meta: RequestMeta) {
    const actor = this.access.actor();
    const assigneeId = input.assigneeId ?? actor.id;
    await this.assertCanAssign(actor, assigneeId);
    let leadTz: string | null = null;
    if (input.leadId) leadTz = (await this.leads.findVisible(input.leadId, actor)).timezone;
    if (input.type === 'FOLLOW_UP' && (!input.leadId || !input.dueAt)) {
      throw new BadRequestException('A follow-up needs a lead and a due time');
    }
    if (input.recurrence !== 'NONE' && !input.dueAt) throw new BadRequestException('A recurring task needs a due time');
    const dueAt = input.dueAt ? new Date(input.dueAt) : null;

    const task = await this.prisma.$transaction(async (tx) => {
      const created = await tx.task.create({
        data: {
          companyId: actor.companyId,
          type: input.type,
          title: input.title,
          description: input.description ?? null,
          assigneeId,
          createdById: actor.id,
          leadId: input.leadId ?? null,
          dueAt,
          prospectTimezone: input.type === 'FOLLOW_UP' ? leadTz : null,
          priority: input.priority,
          reminderAt: dueAt && input.remindMinutesBefore !== null ? new Date(dueAt.getTime() - input.remindMinutesBefore * 60_000) : null,
          checklist: input.checklist,
          recurrence: input.recurrence,
          recurrenceEndsAt: input.recurrenceEndsAt ? new Date(input.recurrenceEndsAt) : null,
        },
        select: taskViewSelect,
      });
      if (created.recurrence !== 'NONE') await tx.task.update({ where: { id: created.id }, data: { seriesId: created.id } });
      if (created.type === 'FOLLOW_UP' && created.leadId) await this.followUps.syncNextFollowUp(tx, created.leadId);
      if (assigneeId !== actor.id) {
        await this.notifications.create(tx, {
          companyId: actor.companyId,
          userId: assigneeId,
          type: 'task.assigned',
          title: `New task: ${created.title}`,
          body: `From ${actor.firstName} ${actor.lastName}`,
          link: `/tasks?task=${created.id}`,
        });
      }
      await this.audit.record(
        { companyId: actor.companyId, actorUserId: actor.id, action: 'task.create', entityType: 'task', entityId: created.id, meta },
        tx,
      );
      return created;
    });
    return (await this.withPeople([task]))[0];
  }

  async update(id: string, input: UpdateTaskInput, meta: RequestMeta) {
    const actor = this.access.actor();
    const current = await this.findVisible(id, actor);
    const canManage = await this.canManage(actor, current);
    const workOnly = Object.keys(input).every((k) => k === 'status' || k === 'checklist');
    if (!canManage && !(workOnly && current.assigneeId === actor.id)) {
      throw new ForbiddenException('Only the task creator or a manager can change this');
    }
    if (input.assigneeId && input.assigneeId !== current.assigneeId) await this.assertCanAssign(actor, input.assigneeId);

    const task = await this.prisma.$transaction(async (tx) => {
      const dueAt = input.dueAt === undefined ? current.dueAt : input.dueAt ? new Date(input.dueAt) : null;
      const data: Prisma.TaskUncheckedUpdateInput = {
        title: input.title,
        description: input.description,
        assigneeId: input.assigneeId,
        dueAt: input.dueAt === undefined ? undefined : dueAt,
        priority: input.priority,
        checklist: input.checklist,
        recurrence: input.recurrence,
        recurrenceEndsAt: input.recurrenceEndsAt === undefined ? undefined : input.recurrenceEndsAt ? new Date(input.recurrenceEndsAt) : null,
      };
      if (input.remindMinutesBefore !== undefined || input.dueAt !== undefined) {
        const before =
          input.remindMinutesBefore !== undefined
            ? input.remindMinutesBefore
            : current.reminderAt && current.dueAt
              ? (current.dueAt.getTime() - current.reminderAt.getTime()) / 60_000
              : null;
        data.reminderAt = dueAt && before !== null ? new Date(dueAt.getTime() - before * 60_000) : null;
        data.reminderSentAt = null;
      }
      if (input.status && input.status !== current.status) {
        data.status = input.status;
        if (input.status === 'DONE') {
          data.completedAt = new Date();
          data.completedById = actor.id;
        } else {
          data.completedAt = null;
          data.completedById = null;
        }
      }
      const updated = await tx.task.update({ where: { id }, data, select: taskViewSelect });
      if (input.status === 'DONE' && current.status !== 'DONE') await this.scheduleNext(tx, updated);
      if (updated.type === 'FOLLOW_UP' && updated.leadId) await this.followUps.syncNextFollowUp(tx, updated.leadId);
      await this.audit.record(
        {
          companyId: actor.companyId,
          actorUserId: actor.id,
          action: 'task.update',
          entityType: 'task',
          entityId: id,
          metadata: { fields: Object.keys(input) },
          meta,
        },
        tx,
      );
      return updated;
    });
    return (await this.withPeople([task]))[0];
  }

  async remove(id: string, meta: RequestMeta) {
    const actor = this.access.actor();
    const current = await this.findVisible(id, actor);
    if (!(await this.canManage(actor, current))) throw new ForbiddenException('Only the task creator or a manager can delete this');
    await this.prisma.$transaction(async (tx) => {
      await tx.task.delete({ where: { id } });
      if (current.type === 'FOLLOW_UP' && current.leadId) await this.followUps.syncNextFollowUp(tx, current.leadId);
      await this.audit.record(
        { companyId: actor.companyId, actorUserId: actor.id, action: 'task.delete', entityType: 'task', entityId: id, meta },
        tx,
      );
    });
  }

  /** Completing a recurring task creates the next one (same series). */
  private async scheduleNext(tx: Tx, task: TaskRow) {
    if (task.recurrence === 'NONE' || !task.dueAt) return;
    const dueAt = nextOccurrence(task.dueAt, task.recurrence);
    if (task.recurrenceEndsAt && dueAt > task.recurrenceEndsAt) return;
    const full = await tx.task.findUniqueOrThrow({ where: { id: task.id } });
    const lead = full.reminderAt ? full.dueAt!.getTime() - full.reminderAt.getTime() : null;
    await tx.task.create({
      data: {
        companyId: full.companyId,
        type: full.type,
        title: full.title,
        description: full.description,
        assigneeId: full.assigneeId,
        createdById: full.createdById,
        leadId: full.leadId,
        dueAt,
        prospectTimezone: full.prospectTimezone,
        priority: full.priority,
        reminderAt: lead !== null ? new Date(dueAt.getTime() - lead) : null,
        checklist: (full.checklist as { text: string; done: boolean }[]).map((c) => ({ ...c, done: false })),
        recurrence: full.recurrence,
        recurrenceEndsAt: full.recurrenceEndsAt,
        seriesId: full.seriesId ?? full.id,
      },
    });
  }

  private async findVisible(id: string, actor: AuthUser) {
    const task = await this.prisma.task.findFirst({ where: { id, companyId: actor.companyId }, select: taskViewSelect });
    if (!task) throw new NotFoundException('Task not found');
    if (task.assigneeId === actor.id || task.createdById === actor.id) return task;
    if (await this.access.canSeeUser(task.assigneeId, actor)) return task;
    throw new NotFoundException('Task not found');
  }

  private async canManage(actor: AuthUser, task: { assigneeId: string; createdById: string | null }) {
    if (task.createdById === actor.id) return true;
    if (actor.role === 'ADMIN') return true;
    if (actor.role === 'MANAGER') return (await this.access.hasPermission('MANAGE_TASKS', actor)) && (await this.access.canSeeUser(task.assigneeId, actor));
    return false;
  }

  /** Admins: anyone. Managers with MANAGE_TASKS: their teams. Everyone: themselves. */
  private async assertCanAssign(actor: AuthUser, assigneeId: string) {
    if (assigneeId === actor.id) return;
    if (actor.role === 'AGENT') throw new ForbiddenException('SDRs can only create tasks for themselves');
    await this.access.assertPermission('MANAGE_TASKS', actor);
    const user = await this.prisma.user.findFirst({ where: { id: assigneeId, companyId: actor.companyId, isActive: true }, select: { id: true } });
    if (!user || !(await this.access.canSeeUser(assigneeId, actor))) throw new NotFoundException('User not found');
  }

  private async viewerTimezone(actor: AuthUser): Promise<string> {
    const user = await this.prisma.user.findUnique({
      where: { id: actor.id },
      select: { agentProfile: { select: { timezone: true } }, company: { select: { timezone: true } } },
    });
    return user?.agentProfile?.timezone ?? user?.company.timezone ?? 'UTC';
  }

  private async withPeople(tasks: TaskRow[]) {
    const ids = [...new Set(tasks.flatMap((t) => [t.assigneeId, t.createdById]).filter((x): x is string => !!x))];
    const people = await this.prisma.user.findMany({ where: { id: { in: ids } }, ...person });
    const byId = new Map(people.map((p) => [p.id, p]));
    return tasks.map((t) => ({
      ...t,
      assignee: byId.get(t.assigneeId) ?? null,
      createdBy: t.createdById ? (byId.get(t.createdById) ?? null) : null,
    }));
  }
}
