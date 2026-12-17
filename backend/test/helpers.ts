import { PasswordHasher } from '@nestjs/authentication';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test } from '@nestjs/testing';
import request from 'supertest';
import type { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { configureApp } from '../src/bootstrap.js';
import { PrismaService } from '../src/database/prisma.service.js';

export const FRONTEND = 'http://localhost:3000';
/** Test-only password, created fresh in the test database for each run. */
export const PASSWORD = 'correct-horse-battery-1';

/** Cheap hashing in tests: the production cost takes ~0.3 s per hash. */
const fastHasher = new PasswordHasher({ logN: 10 });

export async function createTestApp(): Promise<NestExpressApplication> {
  process.env.FRONTEND_URL = FRONTEND;
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(PasswordHasher)
    .useValue(fastHasher)
    .compile();
  const app = moduleRef.createNestApplication<NestExpressApplication>({ logger: false });
  configureApp(app);
  app.useLogger(false);
  await app.init();
  return app;
}

export function http(app: NestExpressApplication) {
  return request(app.getHttpServer() as App);
}

export async function resetDatabase(prisma: PrismaService): Promise<void> {
  await prisma.$executeRawUnsafe(
    'TRUNCATE TABLE audit_logs, refresh_tokens, agent_profiles, users, companies RESTART IDENTITY CASCADE',
  );
}

export async function seedCompany(
  prisma: PrismaService,
  slug: string,
  users: { email: string; role: 'ADMIN' | 'AGENT'; isActive?: boolean }[],
) {
  const company = await prisma.company.create({ data: { name: slug.toUpperCase(), slug } });
  const passwordHash = await fastHasher.hash(PASSWORD);
  const created = [];
  for (const u of users) {
    created.push(
      await prisma.user.create({
        data: {
          companyId: company.id,
          email: u.email,
          passwordHash,
          role: u.role,
          firstName: u.email.split('@')[0],
          lastName: 'Test',
          isActive: u.isActive ?? true,
          ...(u.role === 'AGENT' && { agentProfile: { create: {} } }),
        },
      }),
    );
  }
  return { company, users: created };
}

/** Signs in through the real route; returns the bearer token and refresh cookie. */
export async function login(app: NestExpressApplication, email: string, password = PASSWORD) {
  const res = await http(app).post('/api/auth/login').set('Origin', FRONTEND).send({ email, password });
  if (res.status !== 200) throw new Error(`login ${email} -> ${res.status} ${JSON.stringify(res.body)}`);
  return {
    token: res.body.accessToken as string,
    cookie: refreshCookieFrom(res.headers['set-cookie']),
    body: res.body,
  };
}

export function refreshCookieFrom(setCookie: string | string[] | undefined): string {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  const found = list.find((c) => c.startsWith('bd_refresh='));
  if (!found) throw new Error('no refresh cookie in response');
  return found.split(';')[0];
}
