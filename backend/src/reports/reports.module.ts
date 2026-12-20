import { Controller, Get, Module, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { isValidTimezone, PAKISTAN_TZ } from '../common/timezones.js';
import { LeadsModule } from '../leads/leads.module.js';
import { TelephonyModule } from '../telephony/telephony.module.js';
import { ReportsService } from './reports.service.js';

const overviewQuery = z.object({
  range: z.enum(['today', 'week', 'month']).default('today'),
  tz: z.string().refine(isValidTimezone, 'Unknown time zone').default(PAKISTAN_TZ),
});

@Controller('reports')
export class ReportsController {
  constructor(private readonly reports: ReportsService) {}

  /** Everyone gets a dashboard; what it covers depends on the role. */
  @Get('overview')
  @Can.Anyone()
  overview(@Query({ schema: overviewQuery }) q: z.infer<typeof overviewQuery>) {
    return this.reports.overview(q.range, q.tz);
  }
}

@Module({
  imports: [LeadsModule, TelephonyModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
