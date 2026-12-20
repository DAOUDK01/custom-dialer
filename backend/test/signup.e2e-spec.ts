import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { FRONTEND, PASSWORD, createTestApp, http, resetDatabase, resetThrottling, seedCompany } from './helpers.js';

describe('Sign-up (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  const body = {
    companyName: 'Acme Roofing',
    firstName: 'Ada',
    lastName: 'Owner',
    email: 'Ada@Acme-Roofing.test',
    password: PASSWORD,
  };

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    resetThrottling(app);
    await resetDatabase(prisma);
  });

  afterAll(async () => {
    await app.close();
  });

  it('reports that sign-up is open', async () => {
    const res = await http(app).get('/api/auth/signup').expect(200);
    expect(res.body).toEqual({ enabled: true });
  });

  it('creates a company with the caller as admin and signs them in', async () => {
    const res = await http(app).post('/api/auth/signup').set('Origin', FRONTEND).send(body).expect(201);

    expect(res.body.accessToken).toEqual(expect.any(String));
    expect(res.body.refreshToken).toBeUndefined();
    expect(res.body.user).toMatchObject({
      email: 'ada@acme-roofing.test',
      role: 'ADMIN',
      company: { name: 'Acme Roofing', slug: 'acme-roofing' },
    });
    expect([res.headers['set-cookie']].flat().some((c) => c?.startsWith('bd_refresh='))).toBe(true);

    // The new admin can use the app straight away.
    await http(app).get('/api/auth/me').set('Authorization', `Bearer ${res.body.accessToken}`).expect(200);
    // And sign in later with the same password.
    await http(app)
      .post('/api/auth/login')
      .set('Origin', FRONTEND)
      .send({ email: body.email, password: PASSWORD })
      .expect(200);
  });

  it('gives a second company with the same name its own handle', async () => {
    await seedCompany(prisma, 'acme-roofing', [{ email: 'someone@other.test', role: 'ADMIN' }]);
    const res = await http(app).post('/api/auth/signup').set('Origin', FRONTEND).send(body).expect(201);
    expect(res.body.user.company.slug).toBe('acme-roofing-2');
  });

  it('refuses an email that already has an account, and creates no company', async () => {
    await seedCompany(prisma, 'existing', [{ email: 'ada@acme-roofing.test', role: 'AGENT' }]);
    const res = await http(app).post('/api/auth/signup').set('Origin', FRONTEND).send(body).expect(409);
    expect(res.body.message).toBe('An account with this email already exists');
    expect(await prisma.company.count({ where: { name: 'Acme Roofing' } })).toBe(0);
  });

  it('validates the input', async () => {
    await http(app)
      .post('/api/auth/signup')
      .set('Origin', FRONTEND)
      .send({ ...body, password: 'short' })
      .expect(400);
    await http(app)
      .post('/api/auth/signup')
      .set('Origin', FRONTEND)
      .send({ ...body, email: 'not-an-email' })
      .expect(400);
  });

  it('refuses sign-up from another website', async () => {
    await http(app).post('/api/auth/signup').set('Origin', 'https://evil.example').send(body).expect(403);
  });
});
