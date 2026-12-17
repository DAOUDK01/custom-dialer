import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../generated/prisma/client.js';
import type { Env } from '../config/env.schema.js';

/**
 * The single Prisma client of the application. Each PrismaClient owns its
 * own pg connection pool, so this is the only place one is created; every
 * module injects this service instead of instantiating its own client.
 */
@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor(config: ConfigService<Env, true>) {
    const adapter = new PrismaPg({
      connectionString: config.get('DATABASE_URL', { infer: true }),
      // Pool sizing: 4 agents + admin + webhooks fit comfortably in 10.
      max: config.get('DATABASE_POOL_MAX', { infer: true }),
      // Fail fast instead of hanging forever when the DB is unreachable.
      connectionTimeoutMillis: 5_000,
      idleTimeoutMillis: 30_000,
    });
    super({ adapter });
  }

  async onModuleInit(): Promise<void> {
    // Probe once at startup so a bad DATABASE_URL shows up in the logs right
    // away. The app still boots: /api/health/ready reports the database as
    // down until it becomes reachable (the pool connects lazily).
    try {
      await this.$queryRawUnsafe('SELECT 1');
      this.logger.log('Database connection established');
    } catch (error) {
      // Prisma's message is mostly whitespace for driver errors; the pg code
      // (ECONNREFUSED, 28P01 bad password, 3D000 unknown database) says why.
      const e = error as { code?: string; cause?: { code?: string } };
      const code = e.code ?? e.cause?.code ?? 'unknown';
      this.logger.error(
        `Database is not reachable at startup (code: ${code}). ` +
          'Check DATABASE_URL and that PostgreSQL is running; /api/health/ready reports status.',
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    // Also disposes the adapter, which ends the pg pool.
    await this.$disconnect();
  }
}
