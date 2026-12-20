import { Injectable } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import { localParts, zonedTimeToUtc } from '../common/timezones.js';
import { PrismaService } from '../database/prisma.service.js';
import { LeadsService } from '../leads/leads.service.js';
import { TelephonyProvider } from '../telephony/telephony.provider.js';

export type Range = 'today' | 'week' | 'month';

function pad(n: number) {
  return String(n).padStart(2, '0');
}

/** [from, to) of the range containing `at`, in `tz` (weeks start on Monday). */
export function rangeBounds(range: Range, tz: string, at: Date = new Date()): { from: Date; to: Date; bucket: 'hour' | 'day' } {
  const p = localParts(at, tz);
  const day = (y: number, m: number, d: number) => {
    const x = new Date(Date.UTC(y, m - 1, d));
    return `${x.getUTCFullYear()}-${pad(x.getUTCMonth() + 1)}-${pad(x.getUTCDate())}`;
  };
  if (range === 'today') {
    return { from: zonedTimeToUtc(day(p.year, p.month, p.day), '00:00', tz), to: zonedTimeToUtc(day(p.year, p.month, p.day + 1), '00:00', tz), bucket: 'hour' };
  }
  if (range === 'week') {
    const first = p.day - (p.weekday - 1);
    return { from: zonedTimeToUtc(day(p.year, p.month, first), '00:00', tz), to: zonedTimeToUtc(day(p.year, p.month, first + 7), '00:00', tz), bucket: 'day' };
  }
  return { from: zonedTimeToUtc(day(p.year, p.month, 1), '00:00', tz), to: zonedTimeToUtc(day(p.year, p.month + 1, 1), '00:00', tz), bucket: 'day' };
}

interface UserRow {
  userId: string;
  dials: bigint;
  connected: bigint;
  talk: bigint;
  interested: bigint;
  billedMinutes: bigint;
}

/**
 * Dashboard numbers. SDRs see their own, managers their teams', admins the
 * whole company (plus phone costs).
 */
@Injectable()
export class ReportsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly leads: LeadsService,
    private readonly provider: TelephonyProvider,
  ) {}

  async overview(range: Range, tz: string) {
    const actor = this.access.actor();
    const { from, to, bucket } = rangeBounds(range, tz);
    const visible = await this.access.visibleUserIds(actor);
    const userFilter = visible ? Prisma.sql`AND "userId" IN (${Prisma.join(visible)})` : Prisma.empty;
    const company = actor.companyId;

    const [users, perUser, series, outcomes, appointments, tasksDone, followUps, pipeline, companyRow] = await Promise.all([
      this.prisma.user.findMany({
        where: { companyId: company, isActive: true, ...(visible ? { id: { in: visible } } : { role: { in: ['AGENT', 'MANAGER'] } }) },
        select: { id: true, firstName: true, lastName: true, role: true, team: { select: { name: true } }, agentProfile: { select: { dailyCallTarget: true } } },
        orderBy: [{ firstName: 'asc' }],
      }),
      this.prisma.$queryRaw<UserRow[]>`
        SELECT "userId",
               count(*) AS dials,
               count(*) FILTER (WHERE "durationSec" > 0) AS connected,
               coalesce(sum("durationSec"), 0) AS talk,
               count(*) FILTER (WHERE outcome IN ('INTERESTED', 'APPOINTMENT_BOOKED')) AS interested,
               coalesce(sum(ceil("durationSec" / 60.0)), 0)::bigint AS "billedMinutes"
        FROM calls
        WHERE "companyId" = ${company}::uuid AND "startedAt" >= ${from} AND "startedAt" < ${to} ${userFilter}
        GROUP BY "userId"`,
      this.prisma.$queryRaw<{ bucket: Date; dials: bigint; connected: bigint }[]>`
        SELECT date_trunc(${bucket}, "startedAt" AT TIME ZONE ${tz}) AS bucket,
               count(*) AS dials,
               count(*) FILTER (WHERE "durationSec" > 0) AS connected
        FROM calls
        WHERE "companyId" = ${company}::uuid AND "startedAt" >= ${from} AND "startedAt" < ${to} ${userFilter}
        GROUP BY 1 ORDER BY 1`,
      this.prisma.call.groupBy({
        by: ['outcome'],
        where: { companyId: company, startedAt: { gte: from, lt: to }, outcome: { not: null }, ...(visible && { userId: { in: visible } }) },
        _count: { _all: true },
      }),
      this.prisma.appointment.groupBy({
        by: ['bookedById'],
        where: { companyId: company, createdAt: { gte: from, lt: to }, status: { not: 'CANCELLED' }, ...(visible && { bookedById: { in: visible } }) },
        _count: { _all: true },
      }),
      this.prisma.task.count({ where: { companyId: company, status: 'DONE', completedAt: { gte: from, lt: to }, ...(visible && { assigneeId: { in: visible } }) } }),
      this.followUpCounts(company, visible),
      this.pipeline(actor),
      this.prisma.company.findUniqueOrThrow({ where: { id: company }, select: { callRatePerMinute: true } }),
    ]);

    const apptBy = new Map(appointments.map((a) => [a.bookedById, a._count._all]));
    const days = Math.max(1, Math.round((to.getTime() - from.getTime()) / 86_400_000));
    const workdays = range === 'today' ? 1 : range === 'week' ? 5 : Math.round((days * 5) / 7);
    const byUser = users.map((u) => {
      const r = perUser.find((x) => x.userId === u.id);
      const dailyTarget = u.agentProfile?.dailyCallTarget ?? null;
      return {
        user: { id: u.id, firstName: u.firstName, lastName: u.lastName, role: u.role, team: u.team?.name ?? null },
        dials: Number(r?.dials ?? 0),
        connected: Number(r?.connected ?? 0),
        talkSeconds: Number(r?.talk ?? 0),
        interested: Number(r?.interested ?? 0),
        appointments: apptBy.get(u.id) ?? 0,
        target: dailyTarget ? dailyTarget * workdays : null,
      };
    });
    const sum = (k: 'dials' | 'connected' | 'talkSeconds' | 'interested' | 'appointments') => byUser.reduce((s, u) => s + u[k], 0);
    const totals = {
      dials: sum('dials'),
      connected: sum('connected'),
      talkSeconds: sum('talkSeconds'),
      interested: sum('interested'),
      appointments: sum('appointments'),
      tasksDone,
      connectRate: sum('dials') ? Math.round((sum('connected') / sum('dials')) * 1000) / 10 : 0,
    };

    let phone: { callCost: number; billedMinutes: number; monthlyRental: number; activeNumbers: number; ratePerMinute: number } | null = null;
    if (actor.role === 'ADMIN') {
      const numbers = await this.prisma.phoneNumber.aggregate({ where: { companyId: company, status: 'ACTIVE' }, _sum: { monthlyCost: true }, _count: { _all: true } });
      const minutes = perUser.reduce((s, r) => s + Number(r.billedMinutes), 0);
      const rate = Number(companyRow.callRatePerMinute);
      phone = {
        billedMinutes: minutes,
        callCost: Math.round(minutes * rate * 100) / 100,
        ratePerMinute: rate,
        monthlyRental: Number(numbers._sum.monthlyCost ?? 0),
        activeNumbers: numbers._count._all + (this.provider.callerId() && numbers._count._all === 0 ? 1 : 0),
      };
    }

    return {
      range: { name: range, from, to, timezone: tz, bucket },
      totals,
      byUser: actor.role === 'AGENT' ? byUser.filter((u) => u.user.id === actor.id) : byUser,
      outcomes: Object.fromEntries(outcomes.map((o) => [o.outcome, o._count._all])),
      series: series.map((s) => ({ bucket: s.bucket, dials: Number(s.dials), connected: Number(s.connected) })),
      followUps,
      pipeline,
      phone,
    };
  }

  private async followUpCounts(companyId: string, visible: string[] | null) {
    const now = new Date();
    const base = { companyId, type: 'FOLLOW_UP' as const, status: { in: ['OPEN' as const, 'IN_PROGRESS' as const] }, ...(visible && { assigneeId: { in: visible } }) };
    const [overdue, next24h] = await Promise.all([
      this.prisma.task.count({ where: { ...base, dueAt: { lt: now } } }),
      this.prisma.task.count({ where: { ...base, dueAt: { gte: now, lt: new Date(now.getTime() + 86_400_000) } } }),
    ]);
    return { overdue, next24h };
  }

  /** Leads by stage meaning (open / booked / won / lost / DNC) that this user can see. */
  private async pipeline(actor: ReturnType<AccessService['actor']>) {
    const scope = await this.leads.scopeWhere(actor);
    const groups = await this.prisma.lead.groupBy({ by: ['stageId'], where: scope, _count: { _all: true } });
    const stages = await this.prisma.pipelineStage.findMany({ where: { id: { in: groups.map((g) => g.stageId) } }, select: { id: true, kind: true } });
    const out: Record<string, number> = { OPEN: 0, BOOKED: 0, WON: 0, LOST: 0, DNC: 0 };
    for (const g of groups) {
      const kind = stages.find((s) => s.id === g.stageId)?.kind ?? 'OPEN';
      out[kind] += g._count._all;
    }
    return out;
  }
}
