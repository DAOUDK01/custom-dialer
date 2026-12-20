import { ConflictException, ForbiddenException, Injectable, NotFoundException, ServiceUnavailableException } from '@nestjs/common';
import { Prisma } from '../generated/prisma/client.js';
import { AccessService } from '../access/access.service.js';
import type { AuthUser as Actor } from '../auth/auth.types.js';
import { AuditService } from '../audit/audit.service.js';
import type { RequestMeta } from '../common/request-meta.js';
import { PrismaService } from '../database/prisma.service.js';
import { TelephonyProvider, TelephonyUnavailableError } from '../telephony/telephony.provider.js';
import type { ListQuery, PurchaseInput, SearchQuery, UpdateInput } from './phone-numbers.schemas.js';

/** A call older than this with no end is treated as abandoned, not "in use". */
const LIVE_CALL_WINDOW_MS = 3 * 3_600_000;

const numberSelect = {
  id: true,
  number: true,
  label: true,
  locality: true,
  region: true,
  status: true,
  monthlyCost: true,
  createdAt: true,
  releasedAt: true,
  assignments: { select: { user: { select: { id: true, firstName: true, lastName: true, role: true, teamId: true } } }, orderBy: { createdAt: 'asc' } },
} satisfies Prisma.PhoneNumberSelect;

export interface OutboundNumber {
  number: string;
  label: string;
}

/**
 * Caller-ID numbers: bought from the provider (admins, or managers with
 * PURCHASE_NUMBERS), assigned to users (ASSIGN_NUMBERS; managers only to
 * their own team), chosen by SDRs before they call.
 */
@Injectable()
export class PhoneNumbersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly access: AccessService,
    private readonly provider: TelephonyProvider,
    private readonly audit: AuditService,
  ) {}

  /**
   * Numbers this user may call from. Users with no assigned number keep using
   * the company line configured on the server.
   */
  async allowedFor(actor: Actor): Promise<OutboundNumber[]> {
    const assigned = await this.prisma.phoneNumber.findMany({
      where: { companyId: actor.companyId, status: 'ACTIVE', assignments: { some: { userId: actor.id } } },
      select: { number: true, label: true, locality: true, region: true },
      orderBy: { createdAt: 'asc' },
    });
    if (assigned.length > 0) {
      return assigned.map((n) => ({ number: n.number, label: n.label ?? ([n.locality, n.region].filter(Boolean).join(', ') || 'Assigned') }));
    }
    const line = this.provider.callerId();
    return line ? [{ number: line, label: 'Company line' }] : [];
  }

  async assertCanCallFrom(actor: Actor, number: string): Promise<void> {
    const allowed = await this.allowedFor(actor);
    if (!allowed.some((n) => n.number === number)) throw new ForbiddenException('You cannot call from that number');
  }

  /** All numbers with assignees, usage in the period and whether one is on a call right now. */
  async list(q: ListQuery) {
    const actor = this.access.actor();
    const to = q.to ? new Date(q.to) : new Date();
    const from = q.from ? new Date(q.from) : new Date(to.getTime() - 30 * 86_400_000);
    const [numbers, company] = await Promise.all([
      this.prisma.phoneNumber.findMany({
        where: { companyId: actor.companyId, ...(q.includeReleased === 'false' && { status: 'ACTIVE' }) },
        select: numberSelect,
        orderBy: [{ status: 'asc' }, { createdAt: 'asc' }],
      }),
      this.prisma.company.findUniqueOrThrow({ where: { id: actor.companyId }, select: { callRatePerMinute: true } }),
    ]);
    const rate = Number(company.callRatePerMinute);
    const list = numbers.map((n) => n.number);
    const line = this.provider.callerId();
    if (line && !list.includes(line)) list.push(line);

    const usage = list.length
      ? await this.prisma.$queryRaw<{ fromNumber: string; calls: bigint; connected: bigint; seconds: bigint; billedMinutes: bigint; lastUsedAt: Date | null }[]>`
          SELECT "fromNumber",
                 count(*) AS calls,
                 count(*) FILTER (WHERE "durationSec" > 0) AS connected,
                 coalesce(sum("durationSec"), 0) AS seconds,
                 coalesce(sum(ceil("durationSec" / 60.0)), 0)::bigint AS "billedMinutes",
                 max("startedAt") AS "lastUsedAt"
          FROM calls
          WHERE "companyId" = ${actor.companyId}::uuid
            AND "fromNumber" IN (${Prisma.join(list)})
            AND "startedAt" >= ${from} AND "startedAt" < ${to}
          GROUP BY "fromNumber"`
      : [];
    const live = await this.prisma.call.findMany({
      where: { companyId: actor.companyId, fromNumber: { in: list }, endedAt: null, startedAt: { gte: new Date(Date.now() - LIVE_CALL_WINDOW_MS) } },
      select: { fromNumber: true, userId: true },
    });
    const liveUsers = await this.prisma.user.findMany({
      where: { id: { in: [...new Set(live.map((c) => c.userId))] } },
      select: { id: true, firstName: true, lastName: true },
    });

    const stats = (number: string) => {
      const u = usage.find((x) => x.fromNumber === number);
      const minutes = Number(u?.billedMinutes ?? 0);
      return {
        calls: Number(u?.calls ?? 0),
        connected: Number(u?.connected ?? 0),
        talkSeconds: Number(u?.seconds ?? 0),
        billedMinutes: minutes,
        callCost: Math.round(minutes * rate * 100) / 100,
        lastUsedAt: u?.lastUsedAt ?? null,
      };
    };
    const inUseBy = (number: string) =>
      liveUsers.filter((u) => live.some((c) => c.fromNumber === number && c.userId === u.id));

    return {
      period: { from, to },
      callRatePerMinute: rate,
      companyLine: line && !numbers.some((n) => n.number === line) ? { number: line, usage: stats(line), inUseBy: inUseBy(line) } : null,
      items: numbers.map((n) => ({
        ...n,
        monthlyCost: Number(n.monthlyCost),
        assignees: n.assignments.map((a) => a.user),
        assignments: undefined,
        usage: stats(n.number),
        inUseBy: inUseBy(n.number),
      })),
    };
  }

  async search(q: SearchQuery) {
    await this.access.assertPermission('PURCHASE_NUMBERS');
    return this.callProvider(() => this.provider.searchNumbers(q));
  }

  async purchase(input: PurchaseInput, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('PURCHASE_NUMBERS', actor);
    const existing = await this.prisma.phoneNumber.findUnique({ where: { companyId_number: { companyId: actor.companyId, number: input.number } } });
    if (existing?.status === 'ACTIVE') throw new ConflictException('You already own this number');
    const owned = await this.callProvider(() => this.provider.purchaseNumber(input.number));
    const data = {
      providerId: owned.providerId,
      label: input.label ?? null,
      locality: input.locality ?? null,
      region: input.region ?? null,
      monthlyCost: input.monthlyCost,
      status: 'ACTIVE' as const,
      purchasedById: actor.id,
      releasedAt: null,
    };
    const number = existing
      ? await this.prisma.phoneNumber.update({ where: { id: existing.id }, data, select: { id: true } })
      : await this.prisma.phoneNumber.create({ data: { ...data, companyId: actor.companyId, number: owned.number }, select: { id: true } });
    await this.audit.record({
      companyId: actor.companyId,
      actorUserId: actor.id,
      action: 'phone_number.purchase',
      entityType: 'phone_number',
      entityId: number.id,
      metadata: { number: owned.number },
      meta,
    });
    return this.get(number.id);
  }

  /** Brings numbers the provider account already owns into the app (admins). */
  async importOwned(meta: RequestMeta) {
    const actor = this.access.actor();
    const owned = await this.callProvider(() => this.provider.listOwnedNumbers());
    const known = new Set(
      (await this.prisma.phoneNumber.findMany({ where: { companyId: actor.companyId, status: 'ACTIVE' }, select: { number: true } })).map((n) => n.number),
    );
    const fresh = owned.filter((n) => !known.has(n.number));
    for (const n of fresh) {
      await this.prisma.phoneNumber.upsert({
        where: { companyId_number: { companyId: actor.companyId, number: n.number } },
        create: { companyId: actor.companyId, number: n.number, providerId: n.providerId, label: n.name },
        update: { status: 'ACTIVE', releasedAt: null, providerId: n.providerId },
      });
    }
    await this.audit.record({
      companyId: actor.companyId,
      actorUserId: actor.id,
      action: 'phone_number.import',
      entityType: 'phone_number',
      metadata: { imported: fresh.length },
      meta,
    });
    return { imported: fresh.length, total: owned.length };
  }

  async update(id: string, input: UpdateInput, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('ASSIGN_NUMBERS', actor);
    await this.findActive(id, actor);
    await this.prisma.phoneNumber.update({ where: { id }, data: input });
    await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'phone_number.update', entityType: 'phone_number', entityId: id, meta });
    return this.get(id);
  }

  /**
   * Sets who may call from a number. Managers change only users they manage;
   * other people's assignments stay as they are.
   */
  async setAssignees(id: string, userIds: string[], meta: RequestMeta) {
    const actor = this.access.actor();
    await this.access.assertPermission('ASSIGN_NUMBERS', actor);
    await this.findActive(id, actor);
    const visible = await this.access.visibleUserIds(actor);
    const requested = [...new Set(userIds)];
    // A manager's list may include people outside their team who already have
    // the number: those are left alone, but nobody new outside the team is added.
    const current = (await this.prisma.phoneNumberAssignment.findMany({ where: { phoneNumberId: id }, select: { userId: true } })).map((a) => a.userId);
    const wanted = visible ? requested.filter((u) => visible.includes(u)) : requested;
    const outside = visible ? requested.filter((u) => !visible.includes(u) && !current.includes(u)) : [];
    const users = await this.prisma.user.findMany({ where: { id: { in: wanted }, companyId: actor.companyId, isActive: true }, select: { id: true } });
    if (outside.length > 0 || users.length !== wanted.length) throw new NotFoundException('One or more users were not found');

    await this.prisma.$transaction(async (tx) => {
      await tx.phoneNumberAssignment.deleteMany({
        where: { phoneNumberId: id, userId: { notIn: wanted }, ...(visible && { userId: { in: visible.filter((u) => !wanted.includes(u)) } }) },
      });
      await tx.phoneNumberAssignment.createMany({
        data: wanted.filter((u) => !current.includes(u)).map((userId) => ({ companyId: actor.companyId, phoneNumberId: id, userId, assignedById: actor.id })),
        skipDuplicates: true,
      });
    });
    await this.audit.record({
      companyId: actor.companyId,
      actorUserId: actor.id,
      action: 'phone_number.assign',
      entityType: 'phone_number',
      entityId: id,
      metadata: { userIds: wanted },
      meta,
    });
    return this.get(id);
  }

  /** Gives the number back to the provider; history stays (admins). */
  async release(id: string, meta: RequestMeta) {
    const actor = this.access.actor();
    const n = await this.findActive(id, actor);
    if (n.providerId) await this.callProvider(() => this.provider.releaseNumber(n.providerId!));
    await this.prisma.$transaction([
      this.prisma.phoneNumberAssignment.deleteMany({ where: { phoneNumberId: id } }),
      this.prisma.phoneNumber.update({ where: { id }, data: { status: 'RELEASED', releasedAt: new Date() } }),
    ]);
    await this.audit.record({
      companyId: actor.companyId,
      actorUserId: actor.id,
      action: 'phone_number.release',
      entityType: 'phone_number',
      entityId: id,
      metadata: { number: n.number },
      meta,
    });
  }

  async setCallRate(callRatePerMinute: number, meta: RequestMeta) {
    const actor = this.access.actor();
    await this.prisma.company.update({ where: { id: actor.companyId }, data: { callRatePerMinute } });
    await this.audit.record({ companyId: actor.companyId, actorUserId: actor.id, action: 'company.call_rate', entityType: 'company', entityId: actor.companyId, metadata: { callRatePerMinute }, meta });
    return { callRatePerMinute };
  }

  private async get(id: string) {
    const n = await this.prisma.phoneNumber.findUniqueOrThrow({ where: { id }, select: numberSelect });
    return { ...n, monthlyCost: Number(n.monthlyCost), assignees: n.assignments.map((a) => a.user), assignments: undefined };
  }

  private async findActive(id: string, actor: Actor) {
    const n = await this.prisma.phoneNumber.findFirst({ where: { id, companyId: actor.companyId, status: 'ACTIVE' } });
    if (!n) throw new NotFoundException('Phone number not found');
    return n;
  }

  private async callProvider<T>(fn: () => Promise<T>): Promise<T> {
    if (!this.provider.isConfigured()) throw new ServiceUnavailableException('Calling is not set up: SignalWire credentials are missing on the server');
    try {
      return await fn();
    } catch (e) {
      if (e instanceof TelephonyUnavailableError) throw new ServiceUnavailableException(e.message);
      throw e;
    }
  }
}
