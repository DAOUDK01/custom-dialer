import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { createTestApp, FakeTelephonyProvider, http, login, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

describe('Phone numbers (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let fake: FakeTelephonyProvider;
  let acme: Awaited<ReturnType<typeof seedCompany>>;
  let tokens: Record<string, string>;
  const as = (email: string) => ({ Authorization: `Bearer ${tokens[email]}` });
  const id = (email: string) => acme.users.find((u) => u.email === email)!.id;

  beforeAll(async () => {
    fake = new FakeTelephonyProvider();
    app = await createTestApp(fake);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    resetThrottling(app);
    await resetDatabase(prisma);
    fake.purchased.length = 0;
    fake.released.length = 0;
    acme = await seedCompany(prisma, 'acme', [
      { email: 'admin@acme.test', role: 'ADMIN' },
      { email: 'manager@acme.test', role: 'MANAGER' },
      { email: 'sdr1@acme.test', role: 'AGENT' },
      { email: 'sdr2@acme.test', role: 'AGENT' },
    ]);
    await prisma.user.update({ where: { id: id('manager@acme.test') }, data: { managerPermissions: ['ASSIGN_NUMBERS'] } });
    const team = await prisma.team.create({ data: { companyId: acme.company.id, name: 'Alpha', managerId: id('manager@acme.test') } });
    await prisma.user.update({ where: { id: id('sdr1@acme.test') }, data: { teamId: team.id } });
    tokens = {};
    for (const email of ['admin@acme.test', 'manager@acme.test', 'sdr1@acme.test', 'sdr2@acme.test']) tokens[email] = (await login(app, email)).token;
  });

  afterAll(async () => {
    await app.close();
  });

  it('admins search and buy; managers need PURCHASE_NUMBERS; SDRs cannot', async () => {
    const found = await http(app).get('/api/phone-numbers/available?areaCode=305').set(as('admin@acme.test')).expect(200);
    expect(found.body[0].number).toBe('+13055550100');
    const bought = await http(app).post('/api/phone-numbers').set(as('admin@acme.test')).send({ number: '+13055550100', label: 'Miami', monthlyCost: 1.5 }).expect(201);
    expect(bought.body).toMatchObject({ number: '+13055550100', label: 'Miami', status: 'ACTIVE', monthlyCost: 1.5 });
    expect(fake.purchased).toEqual(['+13055550100']);
    await http(app).post('/api/phone-numbers').set(as('admin@acme.test')).send({ number: '+13055550100' }).expect(409);

    await http(app).get('/api/phone-numbers/available').set(as('manager@acme.test')).expect(403);
    await http(app).post('/api/phone-numbers').set(as('manager@acme.test')).send({ number: '+13055550101' }).expect(403);
    await prisma.user.update({ where: { id: id('manager@acme.test') }, data: { managerPermissions: ['PURCHASE_NUMBERS'] } });
    await http(app).post('/api/phone-numbers').set(as('manager@acme.test')).send({ number: '+13055550101' }).expect(201);
    await http(app).get('/api/phone-numbers').set(as('sdr1@acme.test')).expect(403);
  });

  it('assignment decides which numbers an SDR may call from; unassigned SDRs keep the company line', async () => {
    const n = (await http(app).post('/api/phone-numbers').set(as('admin@acme.test')).send({ number: '+13055550100' })).body;
    // Manager can assign within the team only.
    await http(app).put(`/api/phone-numbers/${n.id}/assignees`).set(as('manager@acme.test')).send({ userIds: [id('sdr2@acme.test')] }).expect(404);
    const assigned = await http(app).put(`/api/phone-numbers/${n.id}/assignees`).set(as('manager@acme.test')).send({ userIds: [id('sdr1@acme.test')] }).expect(200);
    expect(assigned.body.assignees.map((u: { id: string }) => u.id)).toEqual([id('sdr1@acme.test')]);

    const mine1 = await http(app).get('/api/phone-numbers/mine').set(as('sdr1@acme.test')).expect(200);
    expect(mine1.body.map((x: { number: string }) => x.number)).toEqual(['+13055550100']);
    const mine2 = await http(app).get('/api/phone-numbers/mine').set(as('sdr2@acme.test')).expect(200);
    expect(mine2.body).toEqual([{ number: '+12025550123', label: 'Company line' }]);

    await http(app).post('/api/calls').set(as('sdr1@acme.test')).send({ toNumber: '+12125550100', fromNumber: '+13055550100' }).expect(201);
    await http(app).post('/api/calls').set(as('sdr1@acme.test')).send({ toNumber: '+12125550100', fromNumber: '+12025550123' }).expect(403);
    await http(app).post('/api/calls').set(as('sdr2@acme.test')).send({ toNumber: '+12125550100', fromNumber: '+13055550100' }).expect(403);

    // The admin's full list keeps people outside the manager's team untouched.
    await http(app).put(`/api/phone-numbers/${n.id}/assignees`).set(as('admin@acme.test')).send({ userIds: [id('sdr1@acme.test'), id('sdr2@acme.test')] }).expect(200);
    const managerView = await http(app).put(`/api/phone-numbers/${n.id}/assignees`).set(as('manager@acme.test')).send({ userIds: [id('sdr2@acme.test')] }).expect(200);
    expect(managerView.body.assignees.map((u: { id: string }) => u.id)).toEqual([id('sdr2@acme.test')]);
  });

  it('reports usage, estimated cost and live use per number; releasing keeps history', async () => {
    const n = (await http(app).post('/api/phone-numbers').set(as('admin@acme.test')).send({ number: '+13055550100' })).body;
    await http(app).put(`/api/phone-numbers/${n.id}/assignees`).set(as('admin@acme.test')).send({ userIds: [id('sdr1@acme.test')] });
    await http(app).put('/api/phone-numbers/call-rate').set(as('admin@acme.test')).send({ callRatePerMinute: 0.02 }).expect(200);
    const base = { companyId: acme.company.id, userId: id('sdr1@acme.test'), fromNumber: '+13055550100', toNumber: '+12125550100' };
    await prisma.call.createMany({
      data: [
        { ...base, status: 'COMPLETED', durationSec: 61, endedAt: new Date() },
        { ...base, status: 'COMPLETED', durationSec: 0, endedAt: new Date() },
        { ...base, status: 'ANSWERED' },
      ],
    });
    const list = await http(app).get('/api/phone-numbers').set(as('manager@acme.test')).expect(200);
    const item = list.body.items[0];
    expect(item.usage).toMatchObject({ calls: 3, connected: 1, talkSeconds: 61, billedMinutes: 2, callCost: 0.04 });
    expect(item.inUseBy.map((u: { id: string }) => u.id)).toEqual([id('sdr1@acme.test')]);
    expect(list.body.companyLine.number).toBe('+12025550123');

    await http(app).delete(`/api/phone-numbers/${n.id}`).set(as('manager@acme.test')).expect(403);
    await http(app).delete(`/api/phone-numbers/${n.id}`).set(as('admin@acme.test')).expect(204);
    expect(fake.released).toEqual(['PN-+13055550100']);
    expect((await http(app).get('/api/phone-numbers').set(as('admin@acme.test'))).body.items).toHaveLength(0);
    const all = await http(app).get('/api/phone-numbers?includeReleased=true').set(as('admin@acme.test')).expect(200);
    expect(all.body.items[0]).toMatchObject({ status: 'RELEASED', assignees: [] });
    expect(await prisma.call.count({ where: { fromNumber: '+13055550100' } })).toBe(3);
  });

  it('admins import numbers the provider account already owns', async () => {
    fake.owned = [
      { providerId: 'a', number: '+12025550123', name: 'Main' },
      { providerId: 'b', number: '+14155550100', name: null },
    ];
    const res = await http(app).post('/api/phone-numbers/import').set(as('admin@acme.test')).expect(200);
    expect(res.body).toEqual({ imported: 2, total: 2 });
    expect((await http(app).post('/api/phone-numbers/import').set(as('admin@acme.test'))).body.imported).toBe(0);
    await http(app).post('/api/phone-numbers/import').set(as('manager@acme.test')).expect(403);
  });
});
