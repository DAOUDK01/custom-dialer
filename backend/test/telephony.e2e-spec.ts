import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { TelephonyUnavailableError } from '../src/telephony/telephony.provider.js';
import { FakeTelephonyProvider, createTestApp, http, login, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

describe('Browser calling (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;
  let fake: FakeTelephonyProvider;
  let acme: Awaited<ReturnType<typeof seedCompany>>;

  beforeAll(async () => {
    fake = new FakeTelephonyProvider();
    app = await createTestApp(fake);
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    resetThrottling(app);
    fake.configured = true;
    fake.caller = '+12025550123';
    fake.failWith = null;
    fake.issuedFor.length = 0;
    await resetDatabase(prisma);
    acme = await seedCompany(prisma, 'acme', [
      { email: 'admin@acme.test', role: 'ADMIN' },
      { email: 'agent@acme.test', role: 'AGENT' },
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  const bearer = async (email: string) => ({ Authorization: `Bearer ${(await login(app, email)).token}` });

  it('requires sign-in', async () => {
    await http(app).get('/api/telephony/status').expect(401);
    await http(app).post('/api/telephony/token').expect(401);
  });

  it('reports whether calling is set up and the caller ID', async () => {
    const res = await http(app).get('/api/telephony/status').set(await bearer('agent@acme.test')).expect(200);
    expect(res.body).toEqual({ configured: true, callerId: '+12025550123' });
  });

  it('issues agents and admins a credential for themselves', async () => {
    for (const email of ['agent@acme.test', 'admin@acme.test']) {
      const res = await http(app).post('/api/telephony/token').set(await bearer(email)).expect(200);
      expect(res.body).toMatchObject({ token: expect.stringMatching(/^fake-sat-/), callerId: '+12025550123' });
      expect(res.body.expiresAt).toBeGreaterThan(Date.now());
    }
    expect(fake.issuedFor).toEqual([acme.users[1].id, acme.users[0].id]);
  });

  it('returns 503 with a clear message when SignalWire is not configured', async () => {
    fake.configured = false;
    const res = await http(app).post('/api/telephony/token').set(await bearer('agent@acme.test')).expect(503);
    expect(res.body.message).toMatch(/not set up/);
    expect(fake.issuedFor).toHaveLength(0);
  });

  it('returns 503 when SignalWire rejects the request', async () => {
    fake.failWith = new TelephonyUnavailableError('SignalWire rejected the project credentials');
    const res = await http(app).post('/api/telephony/token').set(await bearer('agent@acme.test')).expect(503);
    expect(res.body.message).toBe('Calling is unavailable: SignalWire rejected the project credentials');
  });

  it('a deactivated user gets no credential', async () => {
    const auth = await bearer('agent@acme.test');
    await prisma.user.update({ where: { email: 'agent@acme.test' }, data: { isActive: false } });
    await http(app).post('/api/telephony/token').set(auth).expect(401);
    expect(fake.issuedFor).toHaveLength(0);
  });
});
