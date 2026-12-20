import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { createTestApp, http, login, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

describe('Reports (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let acme: Awaited<ReturnType<typeof seedCompany>>;
  let tokens: Record<string, string>;
  const as = (email: string) => ({ Authorization: `Bearer ${tokens[email]}` });
  const id = (email: string) => acme.users.find((u) => u.email === email)!.id;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    resetThrottling(app);
    await resetDatabase(prisma);
    acme = await seedCompany(prisma, 'acme', [
      { email: 'admin@acme.test', role: 'ADMIN' },
      { email: 'manager@acme.test', role: 'MANAGER' },
      { email: 'sdr1@acme.test', role: 'AGENT' },
      { email: 'sdr2@acme.test', role: 'AGENT' },
    ]);
    const team = await prisma.team.create({ data: { companyId: acme.company.id, name: 'Alpha', managerId: id('manager@acme.test') } });
    await prisma.user.update({ where: { id: id('sdr1@acme.test') }, data: { teamId: team.id } });
    await prisma.company.update({ where: { id: acme.company.id }, data: { callRatePerMinute: 0.01 } });
    tokens = {};
    for (const email of ['admin@acme.test', 'manager@acme.test', 'sdr1@acme.test', 'sdr2@acme.test']) tokens[email] = (await login(app, email)).token;
    const now = new Date();
    const call = (userId: string, durationSec: number, outcome: 'INTERESTED' | 'NO_ANSWER' | null) => ({
      companyId: acme.company.id,
      userId,
      toNumber: '+12125550100',
      startedAt: now,
      durationSec,
      outcome,
      status: 'COMPLETED' as const,
    });
    await prisma.call.createMany({
      data: [call(id('sdr1@acme.test'), 125, 'INTERESTED'), call(id('sdr1@acme.test'), 0, 'NO_ANSWER'), call(id('sdr2@acme.test'), 30, null)],
    });
  });

  afterAll(async () => {
    await app.close();
  });

  it('scopes numbers by role and adds phone costs for admins', async () => {
    const sdr = await http(app).get('/api/reports/overview?range=today&tz=UTC').set(as('sdr1@acme.test')).expect(200);
    expect(sdr.body.totals).toMatchObject({ dials: 2, connected: 1, talkSeconds: 125, interested: 1, connectRate: 50 });
    expect(sdr.body.byUser).toHaveLength(1);
    expect(sdr.body.outcomes).toEqual({ INTERESTED: 1, NO_ANSWER: 1 });
    expect(sdr.body.phone).toBeNull();

    const mgr = await http(app).get('/api/reports/overview?range=week&tz=UTC').set(as('manager@acme.test')).expect(200);
    expect(mgr.body.totals.dials).toBe(2);
    expect(mgr.body.byUser.map((u: { user: { id: string } }) => u.user.id).sort()).toEqual([id('manager@acme.test'), id('sdr1@acme.test')].sort());

    const admin = await http(app).get('/api/reports/overview?range=month&tz=Asia/Karachi').set(as('admin@acme.test')).expect(200);
    expect(admin.body.totals.dials).toBe(3);
    // 125 s → 3 billed minutes, 30 s → 1: 4 × $0.01
    expect(admin.body.phone).toMatchObject({ billedMinutes: 4, callCost: 0.04 });
    expect(admin.body.series.reduce((s: number, b: { dials: number }) => s + b.dials, 0)).toBe(3);
  });
});
