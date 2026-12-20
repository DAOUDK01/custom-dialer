import { Injectable, Logger, type OnApplicationShutdown, type OnModuleInit } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { Prisma } from '../generated/prisma/client.js';
import type { Env } from '../config/env.schema.js';
import { PrismaService } from '../database/prisma.service.js';
import { dateTimeLabel } from './labels.js';

type Db = Pick<Prisma.TransactionClient, 'notification'>;

export interface NewNotification {
  companyId: string;
  userId: string;
  type: string;
  title: string;
  body?: string | null;
  link?: string | null;
}

const SWEEP_EVERY_MS = 30_000;

/**
 * In-app notifications, plus the reminder sweep: every 30 seconds, tasks and
 * callbacks whose reminder time has come notify their assignee once. Each
 * reminder is claimed with a conditional update, so two API instances never
 * send the same one twice.
 */
@Injectable()
export class NotificationsService implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(NotificationsService.name);
  private timer: NodeJS.Timeout | null = null;

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService<Env, true>,
  ) {}

  onModuleInit() {
    if (this.config.get('REMINDERS_ENABLED', { infer: true }) !== 'true') return;
    this.timer = setInterval(() => {
      this.sweepReminders().catch((e: unknown) => this.logger.error(`Reminder sweep failed: ${(e as Error).message}`));
    }, SWEEP_EVERY_MS);
    this.timer.unref();
  }

  onApplicationShutdown() {
    if (this.timer) clearInterval(this.timer);
  }

  create(db: Db, n: NewNotification) {
    return db.notification.create({ data: { ...n, body: n.body ?? null, link: n.link ?? null } });
  }

  /**
   * Sends due reminders (all of them, or only one user's); returns how many
   * were sent.
   */
  async sweepReminders(now = new Date(), assigneeId?: string): Promise<number> {
    const due = await this.prisma.task.findMany({
      where: {
        status: { in: ['OPEN', 'IN_PROGRESS'] },
        reminderAt: { lte: now },
        reminderSentAt: null,
        ...(assigneeId && { assigneeId }),
      },
      select: {
        id: true,
        companyId: true,
        assigneeId: true,
        title: true,
        type: true,
        dueAt: true,
        prospectTimezone: true,
        leadId: true,
      },
      take: 200,
    });
    let sent = 0;
    for (const t of due) {
      const claimed = await this.prisma.task.updateMany({ where: { id: t.id, reminderSentAt: null }, data: { reminderSentAt: now } });
      if (claimed.count !== 1) continue;
      const when = t.dueAt ? dateTimeLabel(t.dueAt, t.prospectTimezone) : null;
      await this.create(this.prisma, {
        companyId: t.companyId,
        userId: t.assigneeId,
        type: t.type === 'FOLLOW_UP' ? 'reminder.callback' : 'reminder.task',
        title: t.type === 'FOLLOW_UP' ? `Callback due: ${t.title.replace(/^Call back /, '')}` : `Reminder: ${t.title}`,
        body: when,
        link: t.leadId ? `/leads/${t.leadId}` : `/tasks?task=${t.id}`,
      });
      sent++;
    }
    return sent;
  }

  async list(userId: string, unreadOnly: boolean) {
    // The bell polls this every 30 s, so a user's due reminders also go out
    // here. On serverless hosting there is no always-on timer between
    // requests; the claim in sweepReminders keeps this from sending twice.
    await this.sweepReminders(new Date(), userId).catch((e: unknown) =>
      this.logger.error(`Reminder sweep failed: ${(e as Error).message}`),
    );
    const [items, unread] = await Promise.all([
      this.prisma.notification.findMany({
        where: { userId, ...(unreadOnly && { readAt: null }) },
        orderBy: { createdAt: 'desc' },
        take: 50,
      }),
      this.prisma.notification.count({ where: { userId, readAt: null } }),
    ]);
    return { items, unread };
  }

  async markRead(userId: string, ids: string[] | 'all') {
    const { count } = await this.prisma.notification.updateMany({
      where: { userId, readAt: null, ...(ids !== 'all' && { id: { in: ids } }) },
      data: { readAt: new Date() },
    });
    return { count };
  }
}
