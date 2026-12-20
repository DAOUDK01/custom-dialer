import type { NestExpressApplication } from '@nestjs/platform-express';
import { Test, TestingModule } from '@nestjs/testing';
import request from 'supertest';
import { App } from 'supertest/types.js';

/**
 * Boots the real AppModule against a database port nothing listens on, to
 * prove the API stays up (liveness 200, readiness 503) when PostgreSQL is
 * unavailable.
 *
 * The env must be set BEFORE AppModule is imported: ConfigModule reads and
 * validates the environment at import time.
 */
describe('Health (e2e)', () => {
  let app: NestExpressApplication;

  beforeAll(async () => {
    process.env.DATABASE_URL = 'postgresql://nobody:none@127.0.0.1:1/none_test';
    process.env.FRONTEND_URL = 'http://localhost:3000';
    const { AppModule } = await import('../src/app.module.js');
    const { configureApp } = await import('../src/bootstrap.js');

    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleFixture.createNestApplication<NestExpressApplication>({ logger: false });
    configureApp(app);
    app.useLogger(false);
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  const http = () => request(app.getHttpServer() as App);

  it('GET /api/health returns liveness without authentication', async () => {
    const res = await http().get('/api/health').expect(200);
    expect(res.body).toMatchObject({ status: 'ok', service: 'business-dialer-api' });
  });

  it('GET /api/health/ready reports the database as down with 503', async () => {
    const res = await http().get('/api/health/ready').expect(503);
    expect(res.body.statusCode).toBe(503);
    expect(JSON.stringify(res.body)).toContain('database');
  });

  it('unknown routes use the standard error shape', async () => {
    const res = await http().get('/api/does-not-exist').expect(404);
    expect(res.body).toMatchObject({ statusCode: 404, path: '/api/does-not-exist' });
  });

  it('allows CORS only for the configured frontend origin', async () => {
    const ok = await http().get('/api/health').set('Origin', 'http://localhost:3000');
    expect(ok.headers['access-control-allow-origin']).toBe('http://localhost:3000');

    const evil = await http().get('/api/health').set('Origin', 'https://evil.example');
    expect(evil.headers['access-control-allow-origin']).not.toBe('https://evil.example');
  });

  it('sets security headers (helmet)', async () => {
    const res = await http().get('/api/health');
    expect(res.headers['x-content-type-options']).toBe('nosniff');
  });
});
