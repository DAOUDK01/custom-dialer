import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { FRONTEND, PASSWORD, createTestApp, http, login, resetDatabase, seedCompany } from './helpers.js';

describe('User & agent management (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let acme: Awaited<ReturnType<typeof seedCompany>>;
  let globex: Awaited<ReturnType<typeof seedCompany>>;
  let adminToken: string;
  let agentToken: string;

  const asAdmin = () => ({ Authorization: `Bearer ${adminToken}` });

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    await resetDatabase(prisma);
    acme = await seedCompany(prisma, 'acme', [
      { email: 'admin@acme.test', role: 'ADMIN' },
      { email: 'agent@acme.test', role: 'AGENT' },
    ]);
    globex = await seedCompany(prisma, 'globex', [
      { email: 'admin@globex.test', role: 'ADMIN' },
      { email: 'agent@globex.test', role: 'AGENT' },
    ]);
    adminToken = (await login(app, 'admin@acme.test')).token;
    agentToken = (await login(app, 'agent@acme.test')).token;
  });

  afterAll(async () => {
    await app.close();
  });

  describe('role-based access', () => {
    it('agents get 403 on every user-management route', async () => {
      const auth = { Authorization: `Bearer ${agentToken}` };
      const id = acme.users[0].id;
      await http(app).get('/api/users').set(auth).expect(403);
      await http(app).post('/api/users').set(auth).send({}).expect(403);
      await http(app).get(`/api/users/${id}`).set(auth).expect(403);
      await http(app).patch(`/api/users/${id}`).set(auth).send({ firstName: 'x' }).expect(403);
      await http(app).post(`/api/users/${id}/deactivate`).set(auth).expect(403);
      await http(app).post(`/api/users/${id}/reset-password`).set(auth).send({ password: 'x'.repeat(12) }).expect(403);
    });

    it('a role change takes effect on the next request (not baked into the token)', async () => {
      await prisma.user.update({ where: { email: 'agent@acme.test' }, data: { role: 'ADMIN' } });
      await http(app).get('/api/users').set({ Authorization: `Bearer ${agentToken}` }).expect(200);
    });
  });

  describe('tenant isolation', () => {
    it('lists only users of the admin\'s own company', async () => {
      const res = await http(app).get('/api/users').set(asAdmin()).expect(200);
      expect(res.body.map((u: { email: string }) => u.email).sort()).toEqual(['admin@acme.test', 'agent@acme.test']);
    });

    it('another company\'s user is not found (404) for read and write', async () => {
      const foreign = globex.users[1].id;
      await http(app).get(`/api/users/${foreign}`).set(asAdmin()).expect(404);
      await http(app).patch(`/api/users/${foreign}`).set(asAdmin()).send({ firstName: 'Hacked' }).expect(404);
      await http(app).post(`/api/users/${foreign}/deactivate`).set(asAdmin()).expect(404);
      await http(app).post(`/api/users/${foreign}/reset-password`).set(asAdmin()).send({ password: 'x'.repeat(12) }).expect(404);

      const untouched = await prisma.user.findUniqueOrThrow({ where: { id: foreign } });
      expect(untouched.firstName).not.toBe('Hacked');
      expect(untouched.isActive).toBe(true);
    });

    it('new users always land in the admin\'s company', async () => {
      const res = await http(app)
        .post('/api/users')
        .set(asAdmin())
        .send({ email: 'new@acme.test', firstName: 'New', lastName: 'Agent', password: 'x'.repeat(12), companyId: globex.company.id })
        .expect(201);
      expect(res.body.companyId).toBe(acme.company.id);
    });
  });

  describe('creating agents', () => {
    it('creates an agent with a profile, normalized email and E.164 phone', async () => {
      const res = await http(app)
        .post('/api/users')
        .set(asAdmin())
        .send({
          email: '  Sara@Acme.TEST ',
          firstName: 'Sara',
          lastName: 'Khan',
          phone: '(202) 555-0147',
          password: 'initial-password-1',
          agent: { dailyCallLimit: 140 },
        })
        .expect(201);

      expect(res.body).toMatchObject({
        email: 'sara@acme.test',
        role: 'AGENT',
        phone: '+12025550147',
        isActive: true,
        agentProfile: { status: 'OFFLINE', dailyCallLimit: 140, maxConcurrentCalls: 1, timezone: 'Asia/Karachi' },
      });
      expect(res.body.passwordHash).toBeUndefined();

      // The new agent can sign in with the initial password.
      await login(app, 'sara@acme.test', 'initial-password-1');

      const audit = await prisma.auditLog.findFirst({ where: { action: 'user.create', entityId: res.body.id } });
      expect(audit?.actorUserId).toBe(acme.users[0].id);
      expect(JSON.stringify(audit?.metadata)).not.toContain('initial-password-1');
    });

    it('409 for a duplicate email (case-insensitive)', async () => {
      await http(app)
        .post('/api/users')
        .set(asAdmin())
        .send({ email: 'AGENT@acme.test', firstName: 'A', lastName: 'B', password: 'x'.repeat(12) })
        .expect(409);
    });

    it('400 for a weak password, bad email or invalid phone', async () => {
      const base = { email: 'x@acme.test', firstName: 'A', lastName: 'B', password: 'x'.repeat(12) };
      await http(app).post('/api/users').set(asAdmin()).send({ ...base, password: 'short' }).expect(400);
      await http(app).post('/api/users').set(asAdmin()).send({ ...base, email: 'not-an-email' }).expect(400);
      await http(app).post('/api/users').set(asAdmin()).send({ ...base, phone: '123' }).expect(400);
    });
  });

  describe('deactivation & password reset', () => {
    it('deactivating an agent ends their access and sessions immediately', async () => {
      const agent = acme.users[1];
      const session = await login(app, 'agent@acme.test');

      const res = await http(app).post(`/api/users/${agent.id}/deactivate`).set(asAdmin()).expect(200);
      expect(res.body.isActive).toBe(false);

      await http(app).get('/api/auth/me').auth(session.token, { type: 'bearer' }).expect(401);
      await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', session.cookie).expect(401);
      await http(app).post('/api/auth/login').set('Origin', FRONTEND).send({ email: 'agent@acme.test', password: PASSWORD }).expect(401);

      await http(app).post(`/api/users/${agent.id}/activate`).set(asAdmin()).expect(200);
      await login(app, 'agent@acme.test');
    });

    it('an admin cannot deactivate themselves or change their own role', async () => {
      const self = acme.users[0].id;
      await http(app).post(`/api/users/${self}/deactivate`).set(asAdmin()).expect(400);
      await http(app).patch(`/api/users/${self}`).set(asAdmin()).send({ role: 'AGENT' }).expect(400);
    });

    it('two admins demoting each other at the same moment: exactly one wins', async () => {
      const second = await http(app)
        .post('/api/users')
        .set(asAdmin())
        .send({ email: 'boss2@acme.test', firstName: 'Boss', lastName: 'Two', role: 'ADMIN', password: 'x'.repeat(12) })
        .expect(201);
      const secondToken = (await login(app, 'boss2@acme.test', 'x'.repeat(12))).token;

      const [a, b] = await Promise.all([
        http(app).patch(`/api/users/${second.body.id}`).set(asAdmin()).send({ role: 'AGENT' }),
        http(app)
          .patch(`/api/users/${acme.users[0].id}`)
          .set({ Authorization: `Bearer ${secondToken}` })
          .send({ role: 'AGENT' }),
      ]);

      expect([a.status, b.status].sort()).toEqual([200, 400]);
      const admins = await prisma.user.count({ where: { companyId: acme.company.id, role: 'ADMIN', isActive: true } });
      expect(admins).toBe(1);
    });

    it('a demoted admin becomes an agent with a profile', async () => {
      const second = await http(app)
        .post('/api/users')
        .set(asAdmin())
        .send({ email: 'boss2@acme.test', firstName: 'Boss', lastName: 'Two', role: 'ADMIN', password: 'x'.repeat(12) })
        .expect(201);
      expect(second.body.agentProfile).toBeNull();
      const res = await http(app).patch(`/api/users/${second.body.id}`).set(asAdmin()).send({ role: 'AGENT' }).expect(200);
      expect(res.body.agentProfile).toMatchObject({ status: 'OFFLINE' });
    });

    it('password reset by an admin ends the agent\'s sessions and sets the new password', async () => {
      const agent = acme.users[1];
      const session = await login(app, 'agent@acme.test');
      await new Promise((r) => setTimeout(r, 1_100));

      await http(app).post(`/api/users/${agent.id}/reset-password`).set(asAdmin()).send({ password: 'reset-by-admin-123' }).expect(204);

      await http(app).get('/api/auth/me').auth(session.token, { type: 'bearer' }).expect(401);
      await http(app).post('/api/auth/login').set('Origin', FRONTEND).send({ email: 'agent@acme.test', password: PASSWORD }).expect(401);
      await login(app, 'agent@acme.test', 'reset-by-admin-123');
    });
  });

  describe('listing & filtering', () => {
    it('filters by role, status and search', async () => {
      await prisma.user.update({ where: { email: 'agent@acme.test' }, data: { isActive: false } });
      const agents = await http(app).get('/api/users?role=AGENT').set(asAdmin()).expect(200);
      expect(agents.body).toHaveLength(1);
      const active = await http(app).get('/api/users?status=active').set(asAdmin()).expect(200);
      expect(active.body.map((u: { email: string }) => u.email)).toEqual(['admin@acme.test']);
      const search = await http(app).get('/api/users?search=AGENT@').set(asAdmin()).expect(200);
      expect(search.body).toHaveLength(1);
      await http(app).get('/api/users?status=bogus').set(asAdmin()).expect(400);
      await http(app).get('/api/users/not-a-uuid').set(asAdmin()).expect(400);
    });
  });
});
