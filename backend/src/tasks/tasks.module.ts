import { Module } from '@nestjs/common';
import { LeadsModule } from '../leads/leads.module.js';
import { FollowUpsService } from './follow-ups.service.js';
import { NotificationsService } from './notifications.service.js';
import { NotificationsController, TasksController } from './tasks.controller.js';
import { TasksService } from './tasks.service.js';

@Module({
  imports: [LeadsModule],
  controllers: [TasksController, NotificationsController],
  providers: [TasksService, FollowUpsService, NotificationsService],
  exports: [FollowUpsService, NotificationsService],
})
export class TasksModule {}
