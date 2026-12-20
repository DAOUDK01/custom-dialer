import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { createTestApp, http, login, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

/** Next Monday (YYYY-MM-DD) at least 2 days from now. */
function nextMonday(): string {
  const d = new Date(Date.now() + 2 * 86_400_000);
  while (d.getUTCDay() !== 1) d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}

describe('Calendar (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let acme: Awaited<ReturnType<typeof seedCompany>>;
  let tokens: Record<string, string>;
  let campaign: { id: string; stages: { id: string; name: string; kind: string }[] };
  let closer: { id: string };
  let leadId: string;
  const as = (email: string) => ({ Authorization: `Bearer ${tokens[email]}` });
  const id = (email: string) => acme.users.find((u) => u.email === email)!.id;
  const monday = nextMonday();
  // 10:00 in New York on that Monday (EST or EDT handled by the server; use the slot list for exact instants).

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    resetThrottling(app);
    await resetDatabase(prisma);
    acme = await seedCompany(prisma, 'acme', [
      { email: 'admin@acme.test', role: 'ADMIN' },
      { email: 'closer@acme.test', role: 'MANAGER' },
      { email: 'sdr1@acme.test', role: 'AGENT' },
      { email: 'sdr2@acme.test', role: 'AGENT' },
    ]);
    tokens = {};
    for (const email of ['admin@acme.test', 'closer@acme.test', 'sdr1@acme.test', 'sdr2@acme.test']) tokens[email] = (await login(app, email)).token;
    campaign = (await http(app).post('/api/campaigns').set(as('admin@acme.test')).send({ name: 'C1' }).expect(201)).body;
    closer = (
      await http(app)
        .post('/api/closers')
        .set(as('admin@acme.test'))
        .send({ name: 'Cara Closer', userId: id('closer@acme.test'), timezone: 'America/New_York', weeklyHours: [{ day: 1, start: '09:00', end: '12:00' }], meetingMinutes: 30 })
        .expect(201)
    ).body;
    const lead = await prisma.lead.create({
      data: {
        companyId: acme.company.id,
        campaignId: campaign.id,
        stageId: campaign.stages[0].id,
        assignedToId: id('sdr1@acme.test'),
        listDate: new Date('2026-01-05'),
        phone: '+13125550100',
        businessName: 'Windy Roofing',
        timezone: 'America/Chicago',
      },
    });
    leadId = lead.id;
  });

  afterAll(async () => {
    await app.close();
  });

  it('lists slots in the closer’s hours, books one, blocks double booking and moves the lead to Booked', async () => {
    const s = await http(app).get(`/api/calendar/slots?closerId=${closer.id}&from=${monday}&days=1`).set(as('sdr1@acme.test')).expect(200);
    expect(s.body.slots).toHaveLength(6);
    const slot = s.body.slots[1];

    const booked = await http(app).post('/api/appointments').set(as('sdr1@acme.test')).send({ leadId, closerId: closer.id, startsAt: slot.startsAt }).expect(201);
    expect(booked.body).toMatchObject({ status: 'SCHEDULED', prospectTimezone: 'America/Chicago', endsAt: slot.endsAt });
    const lead = await prisma.lead.findUniqueOrThrow({ where: { id: leadId }, include: { stage: true } });
    expect(lead.stage.kind).toBe('BOOKED');
    expect(await prisma.notification.count({ where: { userId: id('closer@acme.test'), type: 'appointment.booked' } })).toBe(1);

    // Same slot again, and an overlapping one: refused.
    await http(app).post('/api/appointments').set(as('sdr1@acme.test')).send({ leadId, closerId: closer.id, startsAt: slot.startsAt }).expect(409);
    const overlap = new Date(new Date(slot.startsAt).getTime() + 15 * 60_000).toISOString();
    await http(app).post('/api/appointments').set(as('admin@acme.test')).send({ leadId, closerId: closer.id, startsAt: overlap }).expect(409);
    const after = await http(app).get(`/api/calendar/slots?closerId=${closer.id}&from=${monday}&days=1`).set(as('sdr1@acme.test')).expect(200);
    expect(after.body.slots).toHaveLength(5);

    // The database constraint also refuses an overlap written directly.
    await expect(
      prisma.appointment.create({
        data: { companyId: acme.company.id, leadId, closerId: closer.id, startsAt: new Date(overlap), endsAt: new Date(new Date(overlap).getTime() + 1_800_000), prospectTimezone: 'UTC' },
      }),
    ).rejects.toThrow();
  });

  it('refuses times outside the closer’s hours unless a manager overrides; SDRs cannot see other SDRs’ leads', async () => {
    const s = await http(app).get(`/api/calendar/slots?closerId=${closer.id}&from=${monday}&days=1`).set(as('sdr1@acme.test'));
    const evening = new Date(new Date(s.body.slots[0].startsAt).getTime() + 9 * 3_600_000).toISOString();
    await http(app).post('/api/appointments').set(as('sdr1@acme.test')).send({ leadId, closerId: closer.id, startsAt: evening }).expect(400);
    await http(app).post('/api/appointments').set(as('sdr1@acme.test')).send({ leadId, closerId: closer.id, startsAt: evening, allowOutsideHours: true }).expect(403);
    await http(app).post('/api/appointments').set(as('admin@acme.test')).send({ leadId, closerId: closer.id, startsAt: evening, allowOutsideHours: true }).expect(201);
    await http(app).post('/api/appointments').set(as('sdr2@acme.test')).send({ leadId, closerId: closer.id, startsAt: s.body.slots[0].startsAt }).expect(404);
    expect((await http(app).get('/api/appointments').set(as('sdr2@acme.test'))).body).toHaveLength(0);
    expect((await http(app).get('/api/appointments').set(as('closer@acme.test'))).body).toHaveLength(1);
  });

  it('reschedules and cancels, freeing the slot and keeping a note trail', async () => {
    const s = (await http(app).get(`/api/calendar/slots?closerId=${closer.id}&from=${monday}&days=1`).set(as('sdr1@acme.test'))).body.slots;
    const a = (await http(app).post('/api/appointments').set(as('sdr1@acme.test')).send({ leadId, closerId: closer.id, startsAt: s[0].startsAt }).expect(201)).body;
    const b = (await http(app).post('/api/appointments').set(as('admin@acme.test')).send({ leadId, closerId: closer.id, startsAt: s[2].startsAt }).expect(201)).body;
    await http(app).patch(`/api/appointments/${a.id}`).set(as('sdr1@acme.test')).send({ startsAt: s[2].startsAt }).expect(409);
    const moved = await http(app).patch(`/api/appointments/${a.id}`).set(as('sdr1@acme.test')).send({ startsAt: s[4].startsAt }).expect(200);
    expect(moved.body.rescheduledCount).toBe(1);
    await http(app).post(`/api/appointments/${b.id}/cancel`).set(as('sdr1@acme.test')).send({ reason: 'Prospect busy' }).expect(200);
    await http(app).patch(`/api/appointments/${a.id}`).set(as('sdr1@acme.test')).send({ startsAt: s[2].startsAt }).expect(200);
    const notes = await prisma.leadNote.findMany({ where: { leadId }, orderBy: { createdAt: 'asc' } });
    expect(notes.map((n) => n.body.split(' ')[1])).toEqual(['booked', 'booked', 'rescheduled', 'on', 'rescheduled']);
    expect((await http(app).get(`/api/appointments?leadId=${leadId}&includeCancelled=true`).set(as('sdr1@acme.test'))).body).toHaveLength(2);
  });

  it('only staff with MANAGE_CAMPAIGNS manage closers', async () => {
    await http(app).post('/api/closers').set(as('sdr1@acme.test')).send({ name: 'x' }).expect(403);
    await http(app).post('/api/closers').set(as('closer@acme.test')).send({ name: 'x' }).expect(403);
    await prisma.user.update({ where: { id: id('closer@acme.test') }, data: { managerPermissions: ['MANAGE_CAMPAIGNS'] } });
    await http(app).post('/api/closers').set(as('closer@acme.test')).send({ name: 'x' }).expect(201);
    await http(app).patch(`/api/closers/${closer.id}`).set(as('admin@acme.test')).send({ isActive: false }).expect(200);
    expect((await http(app).get('/api/closers').set(as('sdr1@acme.test'))).body.map((c: { name: string }) => c.name)).toEqual(['x']);
  });
});
