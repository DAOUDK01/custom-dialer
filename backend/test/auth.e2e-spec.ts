import type { NestExpressApplication } from '@nestjs/platform-express';
import { PrismaService } from '../src/database/prisma.service.js';
import { FRONTEND, PASSWORD, createTestApp, http, login, resetThrottling, refreshCookieFrom, resetDatabase, seedCompany } from './helpers.js';

describe('Authentication (e2e)', () => {
  let app: NestExpressApplication;
  let prisma: PrismaService;

  beforeAll(async () => {
    app = await createTestApp();
    prisma = app.get(PrismaService);
  });

  beforeEach(async () => {
    resetThrottling(app);
    await resetDatabase(prisma);
    await seedCompany(prisma, 'acme', [
      { email: 'admin@acme.test', role: 'ADMIN' },
      { email: 'agent@acme.test', role: 'AGENT' },
      { email: 'gone@acme.test', role: 'AGENT', isActive: false },
    ]);
  });

  afterAll(async () => {
    await app.close();
  });

  describe('POST /api/auth/login', () => {
    it('signs in, returns an access token + user, and sets an httpOnly refresh cookie', async () => {
      const res = await http(app)
        .post('/api/auth/login')
        .set('Origin', FRONTEND)
        .send({ email: 'Admin@Acme.test ', password: PASSWORD })
        .expect(200);

      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.refreshToken).toBeUndefined(); // only in the cookie
      expect(res.body.user).toMatchObject({ email: 'admin@acme.test', role: 'ADMIN', company: { slug: 'acme' } });
      expect(JSON.stringify(res.body)).not.toContain('passwordHash');

      const cookie = [res.headers['set-cookie']].flat().find((c) => c?.startsWith('bd_refresh='))!;
      expect(cookie).toMatch(/HttpOnly/i);
      expect(cookie).toMatch(/SameSite=Lax/i);
      expect(cookie).toMatch(/Path=\/api\/auth/);
    });

    it.each([
      ['wrong password', 'admin@acme.test', 'wrong-password-123'],
      ['unknown email', 'nobody@acme.test', PASSWORD],
      ['deactivated user', 'gone@acme.test', PASSWORD],
    ])('answers 401 with the same message for a %s', async (_case, email, password) => {
      const res = await http(app).post('/api/auth/login').set('Origin', FRONTEND).send({ email, password }).expect(401);
      expect(res.body.message).toBe('Invalid email or password');
    });

    it('refuses sign-in for a suspended company', async () => {
      await prisma.company.update({ where: { slug: 'acme' }, data: { status: 'SUSPENDED' } });
      await http(app).post('/api/auth/login').set('Origin', FRONTEND).send({ email: 'admin@acme.test', password: PASSWORD }).expect(401);
    });

    it('rejects a request from an untrusted origin', async () => {
      await http(app)
        .post('/api/auth/login')
        .set('Origin', 'https://evil.example')
        .send({ email: 'admin@acme.test', password: PASSWORD })
        .expect(403);
    });

    it('validates the body', async () => {
      const res = await http(app).post('/api/auth/login').set('Origin', FRONTEND).send({ email: '' }).expect(400);
      expect(res.body.message).toEqual(expect.arrayContaining([expect.stringContaining('email')]));
    });

    it('rate-limits sign-in attempts (brute-force protection)', async () => {
      const attempt = () =>
        http(app).post('/api/auth/login').set('Origin', FRONTEND).send({ email: 'admin@acme.test', password: 'guess-1234567' });
      for (let i = 0; i < 10; i++) await attempt().expect(401);
      await attempt().expect(429);
    });

    it('records the sign-in in the audit log', async () => {
      await login(app, 'admin@acme.test');
      const entries = await prisma.auditLog.findMany({ where: { action: 'auth.login' } });
      expect(entries).toHaveLength(1);
    });
  });

  describe('protected routes', () => {
    it('401 without a token, 200 with one', async () => {
      await http(app).get('/api/auth/me').expect(401);
      const { token } = await login(app, 'agent@acme.test');
      const me = await http(app).get('/api/auth/me').auth(token, { type: 'bearer' }).expect(200);
      expect(me.body).toMatchObject({ email: 'agent@acme.test', role: 'AGENT', agentProfile: { status: 'OFFLINE' } });
    });

    it('401 for a forged token', async () => {
      await http(app).get('/api/auth/me').auth('eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiJ4In0.bad', { type: 'bearer' }).expect(401);
    });

    it('a deactivated user loses access immediately, even with a valid token', async () => {
      const { token } = await login(app, 'agent@acme.test');
      await prisma.user.update({ where: { email: 'agent@acme.test' }, data: { isActive: false } });
      await http(app).get('/api/auth/me').auth(token, { type: 'bearer' }).expect(401);
    });
  });

  describe('refresh token rotation', () => {
    it('issues a new access token and rotates the cookie', async () => {
      const { cookie } = await login(app, 'agent@acme.test');
      const res = await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', cookie).expect(200);
      expect(res.body.accessToken).toEqual(expect.any(String));
      expect(res.body.user.email).toBe('agent@acme.test');
      expect(refreshCookieFrom(res.headers['set-cookie'])).not.toBe(cookie);
    });

    it('detects reuse of a spent refresh token and revokes the whole session', async () => {
      const { cookie: first } = await login(app, 'agent@acme.test');
      const rotated = await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', first).expect(200);
      const second = refreshCookieFrom(rotated.headers['set-cookie']);

      // An attacker replays the old token: refused, and the family is revoked...
      await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', first).expect(401);
      // ...so the legitimate newer token stops working too.
      await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', second).expect(401);
    });

    it('stores only a hash of the refresh token', async () => {
      const { cookie } = await login(app, 'agent@acme.test');
      const raw = decodeURIComponent(cookie.split('=')[1]);
      const rows = await prisma.refreshToken.findMany();
      expect(rows).toHaveLength(1);
      expect(rows[0].id).not.toBe(raw);
    });

    it('401 without a cookie', async () => {
      await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).expect(401);
    });

    it('refuses refresh once the user is deactivated', async () => {
      const { cookie } = await login(app, 'agent@acme.test');
      await prisma.user.update({ where: { email: 'agent@acme.test' }, data: { isActive: false } });
      await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', cookie).expect(401);
    });

    it('logout revokes the refresh token', async () => {
      const { cookie } = await login(app, 'agent@acme.test');
      await http(app).post('/api/auth/logout').set('Origin', FRONTEND).set('Cookie', cookie).expect(204);
      await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', cookie).expect(401);
    });
  });

  describe('POST /api/auth/change-password', () => {
    it('changes the password, ends other sessions, keeps the current one working', async () => {
      const other = await login(app, 'agent@acme.test'); // e.g. another browser
      const current = await login(app, 'agent@acme.test');

      // Make sure the old tokens were issued in an earlier second than the change.
      await new Promise((r) => setTimeout(r, 1_100));
      const res = await http(app)
        .post('/api/auth/change-password')
        .auth(current.token, { type: 'bearer' })
        .send({ currentPassword: PASSWORD, newPassword: 'a-brand-new-password-42' })
        .expect(200);

      await http(app).get('/api/auth/me').auth(res.body.accessToken, { type: 'bearer' }).expect(200);
      await http(app).get('/api/auth/me').auth(other.token, { type: 'bearer' }).expect(401);
      await http(app).post('/api/auth/refresh').set('Origin', FRONTEND).set('Cookie', other.cookie).expect(401);

      await login(app, 'agent@acme.test', 'a-brand-new-password-42');
    });

    it('requires the correct current password', async () => {
      const { token } = await login(app, 'agent@acme.test');
      await http(app)
        .post('/api/auth/change-password')
        .auth(token, { type: 'bearer' })
        .send({ currentPassword: 'not-my-password', newPassword: 'a-brand-new-password-42' })
        .expect(401);
    });

    it('enforces the password policy', async () => {
      const { token } = await login(app, 'agent@acme.test');
      await http(app)
        .post('/api/auth/change-password')
        .auth(token, { type: 'bearer' })
        .send({ currentPassword: PASSWORD, newPassword: 'short' })
        .expect(400);
    });
  });
});
