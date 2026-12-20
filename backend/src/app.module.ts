import { Module } from '@nestjs/common';
import { ConfigModule, ConfigService } from '@nestjs/config';
import { APP_FILTER, APP_GUARD } from '@nestjs/core';
import { AuthenticationModule } from '@nestjs/authentication';
import { AuthorizationModule } from '@nestjs/authorization';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { AccessModule } from './access/access.module.js';
import { AuditModule } from './audit/audit.module.js';
import { AuthModule } from './auth/auth.module.js';
import { AllExceptionsFilter } from './common/filters/all-exceptions.filter.js';
import { envSchema, type Env } from './config/env.schema.js';
import { DatabaseModule } from './database/database.module.js';
import { HealthModule } from './health/health.module.js';
import { TeamsModule } from './teams/teams.module.js';
import { CampaignsModule } from './campaigns/campaigns.module.js';
import { LeadsModule } from './leads/leads.module.js';
import { CallsModule } from './calls/calls.module.js';
import { ScriptsModule } from './scripts/scripts.module.js';
import { PhoneNumbersModule } from './phone-numbers/phone-numbers.module.js';
import { CalendarModule } from './calendar/calendar.module.js';
import { ReportsModule } from './reports/reports.module.js';
import { TasksModule } from './tasks/tasks.module.js';
import { TelephonyModule } from './telephony/telephony.module.js';
import { UsersModule } from './users/users.module.js';

/**
 * Root module of the modular monolith. Each business area (auth, users,
 * contacts, leads, calls, telephony, ...) is its own Nest module, added phase
 * by phase, so any of them can later be split into a separate service.
 *
 * Guard order matters: AuthenticationModule (who is calling) must be imported
 * before AuthorizationModule (may they do this). Every route is closed by
 * default: it needs @Public(), @Can.Anyone() or a @Can(Policy, ...) check.
 */
@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      cache: true,
      validationSchema: envSchema,
    }),
    AuthenticationModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        accessToken: { key: config.get('JWT_SECRET', { infer: true }), ttl: '15m' },
        // Idle lifetime of a refresh token, and the hard cap of a sign-in
        // (must match REFRESH_COOKIE_MAX_AGE_MS).
        refreshToken: { ttl: '3d', absoluteTtl: '14d' },
      }),
    }),
    AuthorizationModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService<Env, true>) => ({
        throttlers: [{ ttl: 60_000, limit: config.get('THROTTLE_LIMIT', { infer: true }) }],
      }),
    }),
    DatabaseModule,
    AuditModule,
    AccessModule,
    HealthModule,
    AuthModule,
    UsersModule,
    TelephonyModule,
    TeamsModule,
    CampaignsModule,
    LeadsModule,
    TasksModule,
    CallsModule,
    ScriptsModule,
    PhoneNumbersModule,
    CalendarModule,
    ReportsModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_FILTER, useClass: AllExceptionsFilter },
  ],
})
export class AppModule {}
