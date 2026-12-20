import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckService,
  PrismaHealthIndicator,
} from '@nestjs/terminus';
import { Public } from '@nestjs/authentication';
import { SkipThrottle } from '../common/rate-limit.js';
import { PrismaService } from '../database/prisma.service.js';

/**
 * GET /api/health        liveness: the process is up (no dependencies checked)
 * GET /api/health/ready  readiness: the dependencies the CRM needs are reachable
 *
 * Telephony is intentionally NOT part of readiness: a SignalWire outage must
 * not take CRM contacts, leads and call history offline.
 */
@Public()
@SkipThrottle()
@Controller('health')
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly prismaIndicator: PrismaHealthIndicator,
    private readonly prisma: PrismaService,
  ) {}

  @Get()
  live() {
    return {
      status: 'ok',
      service: 'business-dialer-api',
      uptimeSeconds: Math.round(process.uptime()),
      timestamp: new Date().toISOString(),
    };
  }

  @Get('ready')
  @HealthCheck()
  ready() {
    return this.health.check([
      () =>
        this.prismaIndicator
          .pingCheck('database', this.prisma)
          .withTimeout(1_500),
    ]);
  }
}
