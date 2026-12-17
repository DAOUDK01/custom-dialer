import 'dotenv/config';
import { execSync } from 'node:child_process';

/**
 * E2E tests run against a dedicated database (never the dev one):
 * TEST_DATABASE_URL, or DATABASE_URL with "_test" appended to the db name.
 * Migrations are applied before the suites run.
 */
export default function setup(): void {
  const url = process.env.TEST_DATABASE_URL ?? deriveTestUrl(process.env.DATABASE_URL);
  const dbName = new URL(url).pathname.slice(1);
  if (!dbName.endsWith('_test')) {
    throw new Error(`Refusing to run e2e tests against "${dbName}": the database name must end in _test.`);
  }

  process.env.DATABASE_URL = url; // inherited by the test workers
  process.env.TEST_DATABASE_URL = url;
  execSync('npx prisma migrate deploy', {
    env: { ...process.env, DATABASE_URL: url },
    stdio: 'pipe',
  });
}

function deriveTestUrl(devUrl: string | undefined): string {
  if (!devUrl) throw new Error('Set TEST_DATABASE_URL or DATABASE_URL for e2e tests');
  const u = new URL(devUrl);
  u.pathname = `${u.pathname.slice(1)}_test`;
  return u.toString();
}
