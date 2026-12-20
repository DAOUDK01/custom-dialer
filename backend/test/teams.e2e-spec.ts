import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { createTestApp, http, login, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

describe('Teams & managers (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let acme: Awaited<ReturnType<typeof seedCompany>>;
  let globex: Awaited<ReturnType<typeof seedCompany>>;
  let tokens: Record<string, string>;

  const as = (email: string) => ({ Authorization: `Bearer ${tokens[email]}` });
  const id = (email: string) => [...acme.users, ...globex.users].find((u) => u.email === email)!.id;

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
      { email: 'manager2@acme.test', role: 'MANAGER' },
      { email: 'sdr1@acme.test', role: 'AGENT' },
      { email: 'sdr2@acme.test', role: 'AGENT' },
    ]);
    globex = await seedCompany(prisma, 'globex', [
      { email: 'admin@globex.test', role: 'ADMIN' },
      { email: 'sdr@globex.test', role: 'AGENT' },
    ]);
    tokens = {};
    for (const email of ['admin@acme.test', 'manager@acme.test', 'manager2@acme.test', 'sdr1@acme.test']) {
      tokens[email] = (await login(app, email)).token;
    }
  });

  afterAll(async () => {
    await app.close();
  });

  function createTeam(body: Record<string, unknown>) {
    return http(app).post('/api/teams').set(as('admin@acme.test')).send(body);
  }

  it('admin creates a team with a manager and members', async () => {
    const res = await createTeam({
      name: 'Alpha',
      managerId: id('manager@acme.test'),
      memberIds: [id('sdr1@acme.test'), id('sdr2@acme.test')],
    }).expect(201);
    expect(res.body.manager.email).toBe('manager@acme.test');
    expect(res.body.members.map((m: { email: string }) => m.email).sort()).toEqual(['sdr1@acme.test', 'sdr2@acme.test']);
  });

  it('rejects a non-manager team lead, a manager as member, a duplicate name and foreign users', async () => {
    await createTeam({ name: 'A', managerId: id('sdr1@acme.test') }).expect(400);
    await createTeam({ name: 'B', memberIds: [id('manager@acme.test')] }).expect(400);
    await createTeam({ name: 'C', memberIds: [id('sdr@globex.test')] }).expect(404);
    await createTeam({ name: 'D' }).expect(201);
    await createTeam({ name: 'D' }).expect(409);
  });

  it('managers see only the teams they lead; agents get 403', async () => {
    const alpha = (await createTeam({ name: 'Alpha', managerId: id('manager@acme.test'), memberIds: [id('sdr1@acme.test')] })).body;
    const beta = (await createTeam({ name: 'Beta', managerId: id('manager2@acme.test'), memberIds: [id('sdr2@acme.test')] })).body;

    const mine = await http(app).get('/api/teams').set(as('manager@acme.test')).expect(200);
    expect(mine.body.map((t: { name: string }) => t.name)).toEqual(['Alpha']);
    await http(app).get(`/api/teams/${beta.id}`).set(as('manager@acme.test')).expect(404);
    await http(app).get(`/api/teams/${alpha.id}`).set(as('manager@acme.test')).expect(200);

    await http(app).get('/api/teams').set(as('sdr1@acme.test')).expect(403);
    // Managers cannot change teams.
    await http(app).patch(`/api/teams/${alpha.id}`).set(as('manager@acme.test')).send({ name: 'X' }).expect(403);
    await http(app).post('/api/teams').set(as('manager@acme.test')).send({ name: 'X' }).expect(403);
  });

  it('another company cannot see or change the team', async () => {
    const alpha = (await createTeam({ name: 'Alpha' })).body;
    const globexAdmin = (await login(app, 'admin@globex.test')).token;
    await http(app).get(`/api/teams/${alpha.id}`).set({ Authorization: `Bearer ${globexAdmin}` }).expect(404);
    await http(app).delete(`/api/teams/${alpha.id}`).set({ Authorization: `Bearer ${globexAdmin}` }).expect(404);
  });

  it('moving a member and deleting a team keep the user accounts', async () => {
    const alpha = (await createTeam({ name: 'Alpha', memberIds: [id('sdr1@acme.test')] })).body;
    const beta = (await createTeam({ name: 'Beta' })).body;
    await http(app).post(`/api/teams/${beta.id}/members`).set(as('admin@acme.test')).send({ userIds: [id('sdr1@acme.test')] }).expect(200);
    expect((await prisma.user.findUniqueOrThrow({ where: { id: id('sdr1@acme.test') } })).teamId).toBe(beta.id);

    await http(app).delete(`/api/teams/${alpha.id}/members/${id('sdr1@acme.test')}`).set(as('admin@acme.test')).expect(404);
    await http(app).delete(`/api/teams/${beta.id}`).set(as('admin@acme.test')).expect(204);
    const sdr = await prisma.user.findUniqueOrThrow({ where: { id: id('sdr1@acme.test') } });
    expect(sdr.teamId).toBeNull();
    expect(sdr.isActive).toBe(true);
  });

  describe('managers in user management', () => {
    it('creating a manager grants the default permissions (not buying numbers)', async () => {
      const res = await http(app)
        .post('/api/users')
        .set(as('admin@acme.test'))
        .send({ email: 'm3@acme.test', firstName: 'M', lastName: 'Three', role: 'MANAGER', password: 'x'.repeat(12) })
        .expect(201);
      expect(res.body.role).toBe('MANAGER');
      expect(res.body.managerPermissions).toContain('IMPORT_LEADS');
      expect(res.body.managerPermissions).not.toContain('PURCHASE_NUMBERS');
      expect(res.body.agentProfile).toBeNull();
    });

    it('a manager who becomes an agent stops leading teams and loses permissions', async () => {
      const alpha = (await createTeam({ name: 'Alpha', managerId: id('manager@acme.test') })).body;
      const res = await http(app)
        .patch(`/api/users/${id('manager@acme.test')}`)
        .set(as('admin@acme.test'))
        .send({ role: 'AGENT', teamId: alpha.id })
        .expect(200);
      expect(res.body.managerPermissions).toEqual([]);
      expect(res.body.team.name).toBe('Alpha');
      expect((await prisma.team.findUniqueOrThrow({ where: { id: alpha.id } })).managerId).toBeNull();
    });

    it('an admin can demote another admin to manager, but not change their own role', async () => {
      await prisma.user.update({ where: { id: id('manager2@acme.test') }, data: { role: 'ADMIN' } });
      const res = await http(app)
        .patch(`/api/users/${id('manager2@acme.test')}`)
        .set(as('admin@acme.test'))
        .send({ role: 'MANAGER' })
        .expect(200);
      expect(res.body.managerPermissions).toContain('ASSIGN_LEADS');
      await http(app).patch(`/api/users/${id('admin@acme.test')}`).set(as('admin@acme.test')).send({ role: 'MANAGER' }).expect(400);
    });

    it('managers still cannot use admin user management', async () => {
      await http(app).get('/api/users').set(as('manager@acme.test')).expect(403);
    });
  });
});
