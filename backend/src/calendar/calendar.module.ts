import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { AppointmentsController, ClosersController } from './calendar.controller.js';
import { CalendarService } from './calendar.service.js';

@Module({
  imports: [LeadsModule, TasksModule],
  controllers: [ClosersController, AppointmentsController],
  providers: [CalendarService],
})
export class CalendarModule {}
