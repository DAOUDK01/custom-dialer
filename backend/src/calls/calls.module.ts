import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module.js';
import { PhoneNumbersModule } from '../phone-numbers/phone-numbers.module.js';
import { TasksModule } from '../tasks/tasks.module.js';
import { CallsController, DialerController } from './calls.controller.js';
import { CallsService } from './calls.service.js';

@Module({
  imports: [LeadsModule, TasksModule, PhoneNumbersModule],
  controllers: [CallsController, DialerController],
  providers: [CallsService],
  exports: [CallsService],
})
export class CallsModule {}
