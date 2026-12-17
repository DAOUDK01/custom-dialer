// Prisma CLI configuration (Prisma ORM 7). Used by `prisma generate`,
// `prisma migrate *` and `prisma studio` only; the running app gets its
// connection from ConfigService (see src/database/prisma.service.ts).
// Prisma 7 does not load .env on its own, hence the dotenv import.
import 'dotenv/config';
import { defineConfig } from 'prisma/config';

export default defineConfig({
  schema: 'prisma/schema.prisma',
  migrations: {
    path: 'prisma/migrations',
  },
  datasource: {
    // Not env(): that throws when DATABASE_URL is unset, which would also
    // break `prisma generate` in CI where no database exists.
    url: process.env['DATABASE_URL'] ?? '',
  },
});
