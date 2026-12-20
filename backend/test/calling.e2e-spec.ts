import type { NestExpressApplication } from '@nestjs/platform-express';
import { zonedTimeToUtc } from '../src/common/timezones.js';
import { PrismaService } from '../src/database/prisma.service.js';
import { NotificationsService } from '../src/tasks/notifications.service.js';
import { createTestApp, http, login, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

/** Tomorrow's date (YYYY-MM-DD) in New York. */
function tomorrowNy(): string {
  const d = new Date(Date.now() + 24 * 3_600_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'America/New_York' }).format(d);
}

describe('Calling workflow, tasks & reminders (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let acme: Awaited<ReturnType<typeof seedCompany>>;
  let tokens: Record<string, string>;
  let campaign: { id: string; stages: { id: string; name: string; kind: string }[] };

  const as = (email: string) => ({ Authorization: `Bearer ${tokens[email]}` });
  const id = (email: string) => acme.users.find((u) => u.email === email)!.id;

  async function lead(phone: string, extra: Record<string, unknown> = {}) {
    return prisma.lead.create({
      data: {
        companyId: acme.company.id,
        campaignId: campaign.id,
        stageId: campaign.stages[0].id,
        assignedToId: id('sdr1@acme.test'),
        listDate: new Date('2026-01-05'),
        phone,
        timezone: 'America/New_York',
        ...extra,
      },
    });
  }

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
    await prisma.user.update({ where: { id: id('manager@acme.test') }, data: { managerPermissions: ['MANAGE_TASKS', 'MANAGE_SCRIPTS', 'MANAGE_CAMPAIGNS'] } });
    const team = await prisma.team.create({ data: { companyId: acme.company.id, name: 'Alpha', managerId: id('manager@acme.test') } });
    await prisma.user.update({ where: { id: id('sdr1@acme.test') }, data: { teamId: team.id } });
    tokens = {};
    for (const email of ['admin@acme.test', 'manager@acme.test', 'sdr1@acme.test', 'sdr2@acme.test']) tokens[email] = (await login(app, email)).token;
    campaign = (
      await http(app)
        .post('/api/campaigns')
        .set(as('admin@acme.test'))
        // Always calling time, so the queue test does not depend on the clock.
        .send({ name: 'C1', callingHoursStart: '00:00', callingHoursEnd: '23:59', callingDays: [1, 2, 3, 4, 5, 6, 7] })
        .expect(201)
    ).body;
  });

  afterAll(async () => {
    await app.close();
  });

  it('logs a call, then the disposition updates the lead, stage history, notes and schedules a callback in the prospect\'s zone', async () => {
    const l = await lead('+12125550101');
    const call = (await http(app).post('/api/calls').set(as('sdr1@acme.test')).send({ leadId: l.id, toNumber: '212-555-0101' }).expect(201)).body;
    expect(call.status).toBe('INITIATED');
    await http(app).patch(`/api/calls/${call.id}`).set(as('sdr1@acme.test')).send({ event: 'answered' }).expect(200);
    const ended = await http(app).patch(`/api/calls/${call.id}`).set(as('sdr1@acme.test')).send({ event: 'ended' }).expect(200);
    expect(ended.body.status).toBe('COMPLETED');

    // Another SDR cannot touch this call.
    await http(app).patch(`/api/calls/${call.id}`).set(as('sdr2@acme.test')).send({ event: 'ended' }).expect(404);

    const interested = campaign.stages.find((s) => s.name === 'Interested')!;
    const date = tomorrowNy();
    const res = await http(app)
      .post(`/api/calls/${call.id}/disposition`)
      .set(as('sdr1@acme.test'))
      .send({ outcome: 'CALLBACK_REQUESTED', stageId: interested.id, notes: 'Call after lunch', followUp: { type: 'callback', date, time: '14:00' } })
      .expect(200);
    expect(res.body.call.outcome).toBe('CALLBACK_REQUESTED');

    const after = await prisma.lead.findUniqueOrThrow({ where: { id: l.id } });
    const expected = zonedTimeToUtc(date, '14:00', 'America/New_York');
    expect(after).toMatchObject({ stageId: interested.id, callAttempts: 1, lastOutcome: 'CALLBACK_REQUESTED' });
    expect(after.nextFollowUpAt?.toISOString()).toBe(expected.toISOString());
    const task = await prisma.task.findUniqueOrThrow({ where: { id: res.body.followUpId } });
    expect(task).toMatchObject({ type: 'FOLLOW_UP', assigneeId: id('sdr1@acme.test'), prospectTimezone: 'America/New_York' });
    expect(await prisma.leadNote.count({ where: { leadId: l.id } })).toBe(1);

    // Saving twice is refused.
    await http(app).post(`/api/calls/${call.id}/disposition`).set(as('sdr1@acme.test')).send({ outcome: 'BUSY' }).expect(409);
  });

  it('“do not contact” flags the lead, moves it to the DNC stage, cancels callbacks and blocks new calls', async () => {
    const l = await lead('+12125550102');
    await prisma.task.create({
      data: { companyId: acme.company.id, type: 'FOLLOW_UP', title: 'cb', assigneeId: id('sdr1@acme.test'), leadId: l.id, dueAt: new Date(Date.now() + 86_400_000) },
    });
    const call = (await http(app).post('/api/calls').set(as('sdr1@acme.test')).send({ leadId: l.id, toNumber: '+12125550102' })).body;
    await http(app).post(`/api/calls/${call.id}/disposition`).set(as('sdr1@acme.test')).send({ outcome: 'DO_NOT_CONTACT' }).expect(200);
    const after = await prisma.lead.findUniqueOrThrow({ where: { id: l.id }, include: { stage: true } });
    expect(after.doNotContact).toBe(true);
    expect(after.stage.kind).toBe('DNC');
    expect(after.nextFollowUpAt).toBeNull();
    expect(await prisma.task.count({ where: { leadId: l.id, status: 'OPEN' } })).toBe(0);
    await http(app).post('/api/calls').set(as('sdr1@acme.test')).send({ leadId: l.id, toNumber: '+12125550102' }).expect(409);
  });

  it('the queue puts due callbacks before cold leads, skips DNC, future callbacks and leads outside calling hours', async () => {
    const cold = await lead('+12125550110');
    const coldCalled = await lead('+12125550111', { callAttempts: 2, lastCalledAt: new Date(Date.now() - 3 * 3_600_000) });
    const overdue = await lead('+12125550112', { nextFollowUpAt: new Date(Date.now() - 3_600_000) });
    await lead('+12125550113', { nextFollowUpAt: new Date(Date.now() + 3_600_000) });
    await lead('+12125550114', { doNotContact: true });
    await lead('+12125550115', { assignedToId: id('sdr2@acme.test') });

    const q = await http(app).get(`/api/dialer/queue?campaignId=${campaign.id}`).set(as('sdr1@acme.test')).expect(200);
    expect(q.body.items.map((i: { id: string; reason: string }) => [i.id, i.reason])).toEqual([
      [overdue.id, 'overdue'],
      [cold.id, 'new'],
      [coldCalled.id, 'retry'],
    ]);
    expect(q.body.scheduledLater).toBe(1);

    // Outside the calling window (an empty window): only the callback remains.
    await prisma.campaign.update({ where: { id: campaign.id }, data: { callingHoursStart: '09:00', callingHoursEnd: '09:00' } });
    const closed = await http(app).get(`/api/dialer/queue?campaignId=${campaign.id}`).set(as('sdr1@acme.test')).expect(200);
    expect(closed.body.items.map((i: { id: string }) => i.id)).toEqual([overdue.id]);
    expect(closed.body.outsideHours).toBe(2);
  });

  it('call history: SDRs see their own calls, managers their team\'s, everyone who sees a lead sees its calls', async () => {
    const l = await lead('+12125550120');
    await http(app).post('/api/calls').set(as('sdr1@acme.test')).send({ leadId: l.id, toNumber: '+12125550120' }).expect(201);
    await http(app).post('/api/calls').set(as('sdr2@acme.test')).send({ toNumber: '+12125550199' }).expect(201);
    expect((await http(app).get('/api/calls').set(as('sdr1@acme.test'))).body.total).toBe(1);
    expect((await http(app).get('/api/calls').set(as('manager@acme.test'))).body.total).toBe(1);
    expect((await http(app).get('/api/calls').set(as('admin@acme.test'))).body.total).toBe(2);
    expect((await http(app).get(`/api/calls?leadId=${l.id}`).set(as('manager@acme.test'))).body.total).toBe(1);
  });

  describe('tasks', () => {
    it('SDRs create personal tasks only; managers assign to their team; admins to anyone', async () => {
      const due = new Date(Date.now() + 3_600_000).toISOString();
      await http(app).post('/api/tasks').set(as('sdr1@acme.test')).send({ title: 'Mine', dueAt: due }).expect(201);
      await http(app).post('/api/tasks').set(as('sdr1@acme.test')).send({ title: 'x', assigneeId: id('sdr2@acme.test') }).expect(403);
      await http(app).post('/api/tasks').set(as('manager@acme.test')).send({ title: 'Team', assigneeId: id('sdr1@acme.test'), dueAt: due }).expect(201);
      await http(app).post('/api/tasks').set(as('manager@acme.test')).send({ title: 'x', assigneeId: id('sdr2@acme.test') }).expect(404);
      await http(app).post('/api/tasks').set(as('admin@acme.test')).send({ title: 'Any', assigneeId: id('sdr2@acme.test') }).expect(201);

      const mine = await http(app).get('/api/tasks?scope=mine').set(as('sdr1@acme.test')).expect(200);
      expect(mine.body.map((t: { title: string }) => t.title).sort()).toEqual(['Mine', 'Team']);
      const team = await http(app).get('/api/tasks?scope=team').set(as('manager@acme.test')).expect(200);
      expect(team.body.map((t: { title: string }) => t.title).sort()).toEqual(['Mine', 'Team']);
      // Assignment notifies the assignee.
      expect(await prisma.notification.count({ where: { userId: id('sdr1@acme.test'), type: 'task.assigned' } })).toBe(1);
    });

    it('the assignee may tick the checklist and complete, but not edit a manager\'s task', async () => {
      const t = (
        await http(app)
          .post('/api/tasks')
          .set(as('manager@acme.test'))
          .send({ title: 'Call list', assigneeId: id('sdr1@acme.test'), checklist: [{ text: 'a' }, { text: 'b' }] })
      ).body;
      await http(app).patch(`/api/tasks/${t.id}`).set(as('sdr1@acme.test')).send({ checklist: [{ text: 'a', done: true }, { text: 'b', done: false }] }).expect(200);
      await http(app).patch(`/api/tasks/${t.id}`).set(as('sdr1@acme.test')).send({ title: 'renamed' }).expect(403);
      const done = await http(app).patch(`/api/tasks/${t.id}`).set(as('sdr1@acme.test')).send({ status: 'DONE' }).expect(200);
      expect(done.body.completedAt).not.toBeNull();
      await http(app).get(`/api/tasks/${t.id}`).set(as('sdr2@acme.test')).expect(404);
    });

    it('completing a recurring task schedules the next one; views split overdue, today and completed', async () => {
      const yesterday = new Date(Date.now() - 86_400_000).toISOString();
      const t = (await http(app).post('/api/tasks').set(as('sdr1@acme.test')).send({ title: 'Daily report', dueAt: yesterday, recurrence: 'DAILY' }).expect(201)).body;
      const overdue = await http(app).get('/api/tasks?view=overdue&tz=UTC').set(as('sdr1@acme.test')).expect(200);
      expect(overdue.body.map((x: { id: string }) => x.id)).toEqual([t.id]);

      await http(app).patch(`/api/tasks/${t.id}`).set(as('sdr1@acme.test')).send({ status: 'DONE' }).expect(200);
      const series = await prisma.task.findMany({ where: { seriesId: t.id }, orderBy: { dueAt: 'asc' } });
      expect(series).toHaveLength(2);
      expect(series[1].dueAt!.getTime() - series[0].dueAt!.getTime()).toBe(86_400_000);
      expect(series[1].status).toBe('OPEN');
      const completed = await http(app).get('/api/tasks?view=completed').set(as('sdr1@acme.test')).expect(200);
      expect(completed.body).toHaveLength(1);
    });

    it('the reminder sweep notifies once, with the prospect time and Pakistan time for callbacks', async () => {
      const l = await lead('+12125550130', { businessName: 'Acme Roofing' });
      await prisma.task.create({
        data: {
          companyId: acme.company.id,
          type: 'FOLLOW_UP',
          title: 'Call back Acme Roofing',
          assigneeId: id('sdr1@acme.test'),
          leadId: l.id,
          dueAt: new Date('2026-01-15T15:00:00Z'),
          prospectTimezone: 'America/New_York',
          reminderAt: new Date(Date.now() - 1000),
        },
      });
      const notifications = app.get(NotificationsService);
      expect(await notifications.sweepReminders()).toBe(1);
      expect(await notifications.sweepReminders()).toBe(0);
      const list = await http(app).get('/api/notifications').set(as('sdr1@acme.test')).expect(200);
      expect(list.body.unread).toBe(1);
      expect(list.body.items[0]).toMatchObject({ type: 'reminder.callback', title: 'Callback due: Acme Roofing', link: `/leads/${l.id}` });
      expect(list.body.items[0].body).toBe('Thu, Jan 15, 10:00 AM EST (8:00 PM PKT)');
      await http(app).post('/api/notifications/read').set(as('sdr1@acme.test')).send({ ids: 'all' }).expect(200);
      expect((await http(app).get('/api/notifications').set(as('sdr1@acme.test'))).body.unread).toBe(0);
    });

    it('a due reminder also goes out when its assignee checks notifications (no timer needed)', async () => {
      await prisma.task.create({
        data: {
          companyId: acme.company.id,
          type: 'TASK',
          title: 'Send the quote',
          assigneeId: id('sdr1@acme.test'),
          reminderAt: new Date(Date.now() - 1000),
        },
      });
      // Someone else checking does not send it.
      expect((await http(app).get('/api/notifications').set(as('sdr2@acme.test')).expect(200)).body.unread).toBe(0);
      const first = await http(app).get('/api/notifications').set(as('sdr1@acme.test')).expect(200);
      expect(first.body.items[0]).toMatchObject({ type: 'reminder.task', title: 'Reminder: Send the quote' });
      const again = await http(app).get('/api/notifications').set(as('sdr1@acme.test')).expect(200);
      expect(again.body.unread).toBe(1);
    });
  });

  it('scripts: managers with MANAGE_SCRIPTS write them, SDRs read the ones for their campaigns', async () => {
    await http(app)
      .post('/api/scripts')
      .set(as('admin@acme.test'))
      .send({ name: 'Opener', campaignId: campaign.id, body: 'Hi {{contactName}}', objections: [{ objection: 'Too busy', response: 'Two minutes?' }] })
      .expect(201);
    await http(app).post('/api/scripts').set(as('sdr1@acme.test')).send({ name: 'x', body: 'x' }).expect(403);
    await lead('+12125550140');
    const list = await http(app).get(`/api/scripts?campaignId=${campaign.id}`).set(as('sdr1@acme.test')).expect(200);
    expect(list.body.map((s: { name: string }) => s.name)).toEqual(['Opener']);
  });
});
