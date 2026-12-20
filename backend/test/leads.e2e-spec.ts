import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { createTestApp, http, login, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

describe('Campaigns & leads (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let acme: Awaited<ReturnType<typeof seedCompany>>;
  let tokens: Record<string, string>;
  let teamA: string;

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
      { email: 'outsider@acme.test', role: 'AGENT' },
    ]);
    await seedCompany(prisma, 'globex', [{ email: 'admin@globex.test', role: 'ADMIN' }]);
    await prisma.user.update({
      where: { id: id('manager@acme.test') },
      data: { managerPermissions: ['IMPORT_LEADS', 'ASSIGN_LEADS', 'MANAGE_CAMPAIGNS'] },
    });
    const team = await prisma.team.create({
      data: { companyId: acme.company.id, name: 'Alpha', managerId: id('manager@acme.test') },
    });
    teamA = team.id;
    await prisma.user.updateMany({ where: { id: { in: [id('sdr1@acme.test'), id('sdr2@acme.test')] } }, data: { teamId: teamA } });
    tokens = {};
    for (const email of ['admin@acme.test', 'manager@acme.test', 'sdr1@acme.test', 'sdr2@acme.test', 'admin@globex.test']) {
      tokens[email] = (await login(app, email)).token;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  async function campaign(name = 'Roofers TX') {
    const res = await http(app).post('/api/campaigns').set(as('manager@acme.test')).send({ name }).expect(201);
    return res.body as { id: string; teamId: string; stages: { id: string; name: string; kind: string }[] };
  }

  function importRows(campaignId: string, rows: Record<string, unknown>[], extra: Record<string, unknown> = {}) {
    return http(app)
      .post('/api/leads/import')
      .set(as('manager@acme.test'))
      .send({ campaignId, batchName: 'Jan list', listDate: '2026-01-09', rows, ...extra });
  }

  it('a new campaign gets the default pipeline and the manager\'s team', async () => {
    const c = await campaign();
    expect(c.teamId).toBe(teamA);
    expect(c.stages.map((s) => s.name)).toContain('Appointment booked');
    expect(c.stages.find((s) => s.name === 'Do not contact')?.kind).toBe('DNC');
    // SDRs cannot create campaigns; another company cannot see it.
    await http(app).post('/api/campaigns').set(as('sdr1@acme.test')).send({ name: 'x' }).expect(403);
    await http(app).get(`/api/campaigns/${c.id}`).set(as('admin@globex.test')).expect(404);
  });

  it('a manager without MANAGE_CAMPAIGNS cannot create campaigns', async () => {
    await prisma.user.update({ where: { id: id('manager@acme.test') }, data: { managerPermissions: [] } });
    await http(app).post('/api/campaigns').set(as('manager@acme.test')).send({ name: 'x' }).expect(403);
  });

  it('imports a sheet: validates phones, detects duplicates, resolves time zones, assigns round-robin', async () => {
    const c = await campaign();
    await http(app)
      .put(`/api/campaigns/${c.id}/fields`)
      .set(as('manager@acme.test'))
      .send({ fields: [{ label: 'Annual revenue', type: 'NUMBER', showOnCard: true }] })
      .expect(200);

    // An existing lead makes the third row a duplicate.
    await prisma.lead.create({
      data: {
        companyId: acme.company.id,
        campaignId: c.id,
        stageId: c.stages[0].id,
        listDate: new Date('2025-12-01'),
        phone: '+12125550103',
        timezone: 'America/New_York',
      },
    });

    const rows = [
      { businessName: 'A Roofing', phone: '(512) 555-0101', state: 'Texas', customFields: { annual_revenue: '1200000', unknown: 'x' } },
      { businessName: 'B Roofing', phone: '602-555-0102', state: 'AZ' },
      { businessName: 'C Roofing', phone: '212 555 0103' },
      { businessName: 'D Roofing', phone: 'not a phone' },
      { businessName: 'E Roofing', phone: '512-555-0101' },
      { businessName: 'F Roofing', phone: '+1 415 555 0106', timezone: 'Pacific' },
    ];
    const assign = { mode: 'roundRobin', userIds: [id('sdr1@acme.test'), id('sdr2@acme.test')] };

    const dry = await importRows(c.id, rows, { dryRun: true, assign }).expect(200);
    expect(dry.body).toMatchObject({ total: 6, valid: 5, imported: 3, batchId: null });
    expect(await prisma.lead.count()).toBe(1);

    const res = await importRows(c.id, rows, { assign }).expect(200);
    expect(res.body.invalid).toEqual([{ row: 4, reason: 'Invalid phone number "not a phone"' }]);
    expect(res.body.duplicates.map((d: { row: number }) => d.row).sort()).toEqual([3, 5]);
    expect(res.body.imported).toBe(3);

    const leads = await prisma.lead.findMany({ where: { batchId: res.body.batchId }, orderBy: { phone: 'asc' } });
    expect(leads.map((l) => [l.businessName, l.timezone])).toEqual([
      ['F Roofing', 'America/Los_Angeles'],
      ['A Roofing', 'America/Chicago'],
      ['B Roofing', 'America/Phoenix'],
    ]);
    expect(leads.find((l) => l.businessName === 'A Roofing')!.customFields).toEqual({ annual_revenue: '1200000' });
    expect(new Set(leads.map((l) => l.assignedToId))).toEqual(new Set([id('sdr1@acme.test'), id('sdr2@acme.test')]));
  });

  it('cannot assign leads to an SDR outside the manager\'s teams', async () => {
    const c = await campaign();
    await importRows(c.id, [{ phone: '5125550101' }], { assign: { mode: 'single', userIds: [id('outsider@acme.test')] } }).expect(404);
  });

  it('SDRs see only their leads; managers their team\'s and unassigned; periods group by week', async () => {
    const c = await campaign();
    await importRows(c.id, [{ phone: '5125550101' }, { phone: '5125550102' }], {
      assign: { mode: 'single', userIds: [id('sdr1@acme.test')] },
    }).expect(200);
    await importRows(c.id, [{ phone: '5125550103' }], { listDate: '2026-02-16', batchName: 'Feb' }).expect(200);

    const sdr1 = await http(app).get('/api/leads').set(as('sdr1@acme.test')).expect(200);
    expect(sdr1.body.total).toBe(2);
    const sdr2 = await http(app).get('/api/leads').set(as('sdr2@acme.test')).expect(200);
    expect(sdr2.body.total).toBe(0);
    const manager = await http(app).get('/api/leads').set(as('manager@acme.test')).expect(200);
    expect(manager.body.total).toBe(3);
    const unassigned = await http(app).get('/api/leads?assignedTo=unassigned').set(as('manager@acme.test')).expect(200);
    expect(unassigned.body.total).toBe(1);

    const week = await http(app).get('/api/leads?year=2026&month=1&week=2').set(as('manager@acme.test')).expect(200);
    expect(week.body.total).toBe(2);
    const periods = await http(app).get(`/api/leads/periods?campaignId=${c.id}`).set(as('manager@acme.test')).expect(200);
    expect(periods.body).toEqual([
      {
        year: 2026,
        count: 3,
        months: [
          { month: 2, count: 1, weeks: [{ week: 3, count: 1 }] },
          { month: 1, count: 2, weeks: [{ week: 2, count: 2 }] },
        ],
      },
    ]);

    // Another SDR's lead is invisible to sdr2 (404), and SDRs cannot reassign.
    const lead = sdr1.body.items[0];
    await http(app).get(`/api/leads/${lead.id}`).set(as('sdr2@acme.test')).expect(404);
    await http(app).patch(`/api/leads/${lead.id}`).set(as('sdr1@acme.test')).send({ assignedToId: null }).expect(403);
  });

  it('an SDR edits their lead and moves it between stages; history is kept and DNC stages flag the lead', async () => {
    const c = await campaign();
    await importRows(c.id, [{ phone: '5125550101' }], { assign: { mode: 'single', userIds: [id('sdr1@acme.test')] } }).expect(200);
    const lead = (await http(app).get('/api/leads').set(as('sdr1@acme.test'))).body.items[0];
    const interested = c.stages.find((s) => s.name === 'Interested')!;
    const dnc = c.stages.find((s) => s.kind === 'DNC')!;

    const res = await http(app)
      .patch(`/api/leads/${lead.id}`)
      .set(as('sdr1@acme.test'))
      .send({ contactName: 'Jane Roe', email: 'jane@a.test', stageId: interested.id, state: 'CA', customFields: { note: 'x' } })
      .expect(200);
    expect(res.body).toMatchObject({ contactName: 'Jane Roe', state: 'CA', timezone: 'America/Los_Angeles', stage: { name: 'Interested' } });

    await http(app).patch(`/api/leads/${lead.id}`).set(as('sdr1@acme.test')).send({ stageId: dnc.id }).expect(200);
    const after = await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } });
    expect(after.doNotContact).toBe(true);

    const history = await http(app).get(`/api/leads/${lead.id}/stage-history`).set(as('sdr1@acme.test')).expect(200);
    expect(history.body.map((h: { to: { name: string } }) => h.to.name)).toEqual(['Do not contact', 'Interested']);

    // A stage of another campaign is refused.
    const other = await campaign('Other');
    await http(app).patch(`/api/leads/${lead.id}`).set(as('sdr1@acme.test')).send({ stageId: other.stages[0].id }).expect(400);
  });

  it('bulk assigns and moves stages; renaming and removing stages keeps leads', async () => {
    const c = await campaign();
    await importRows(c.id, [{ phone: '5125550101' }, { phone: '5125550102' }]).expect(200);
    const ids = (await http(app).get('/api/leads').set(as('manager@acme.test'))).body.items.map((l: { id: string }) => l.id);

    await http(app).post('/api/leads/bulk').set(as('manager@acme.test')).send({ action: 'assign', ids, assignedToId: id('sdr2@acme.test') }).expect(200);
    expect((await http(app).get('/api/leads').set(as('sdr2@acme.test'))).body.total).toBe(2);

    const qualified = c.stages.find((s) => s.name === 'Qualified')!;
    await http(app).post('/api/leads/bulk').set(as('manager@acme.test')).send({ action: 'stage', ids, stageId: qualified.id }).expect(200);

    // New pipeline without "Qualified": its leads move to the first stage.
    const stages = c.stages.filter((s) => s.id !== qualified.id).map((s) => ({ id: s.id, name: s.name === 'New lead' ? 'Fresh' : s.name }));
    const updated = await http(app).put(`/api/campaigns/${c.id}/stages`).set(as('manager@acme.test')).send({ stages }).expect(200);
    expect(updated.body.stages[0].name).toBe('Fresh');
    const leads = await prisma.lead.findMany({ where: { id: { in: ids } }, include: { stage: true } });
    expect(leads.every((l) => l.stage.name === 'Fresh')).toBe(true);

    // SDRs cannot bulk delete.
    await http(app).post('/api/leads/bulk').set(as('sdr2@acme.test')).send({ action: 'delete', ids }).expect(403);
  });
});
