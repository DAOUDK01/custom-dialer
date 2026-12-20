import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { CurrentUser } from '@nestjs/authentication';
import { z } from 'zod';
import type { AuthUser } from '../auth/auth.types.js';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import { NotificationsService } from './notifications.service.js';
import {
  createTaskSchema,
  idParam,
  listTasksQuerySchema,
  updateTaskSchema,
  type CreateTaskInput,
  type ListTasksQuery,
  type UpdateTaskInput,
} from './tasks.schemas.js';
import { TasksService } from './tasks.service.js';

/** Who may do what is decided per task in TasksService. */
@Controller('tasks')
@Can.Anyone()
export class TasksController {
  constructor(private readonly tasks: TasksService) {}

  @Get()
  list(@Query({ schema: listTasksQuerySchema }) query: ListTasksQuery) {
    return this.tasks.list(query);
  }

  @Get('counts')
  counts(@Query({ schema: z.object({ tz: z.string().max(64).optional() }) }) query: { tz?: string }) {
    return this.tasks.counts(query.tz);
  }

  @Get(':id')
  get(@Param('id', { schema: idParam }) id: string) {
    return this.tasks.get(id);
  }

  @Post()
  create(@Body({ schema: createTaskSchema }) body: CreateTaskInput, @ReqMeta() meta: RequestMeta) {
    return this.tasks.create(body, meta);
  }

  @Patch(':id')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateTaskSchema }) body: UpdateTaskInput, @ReqMeta() meta: RequestMeta) {
    return this.tasks.update(id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', { schema: idParam }) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    await this.tasks.remove(id, meta);
  }
}

const readSchema = z.object({ ids: z.union([z.array(z.uuid()).max(200), z.literal('all')]) });

/** The signed-in user's own notifications. */
@Controller('notifications')
@Can.Anyone()
export class NotificationsController {
  constructor(private readonly notifications: NotificationsService) {}

  @Get()
  list(@CurrentUser() user: AuthUser, @Query({ schema: z.object({ unread: z.enum(['true', 'false']).default('false') }) }) q: { unread: string }) {
    return this.notifications.list(user.id, q.unread === 'true');
  }

  @Post('read')
  @HttpCode(200)
  read(@CurrentUser() user: AuthUser, @Body({ schema: readSchema }) body: z.infer<typeof readSchema>) {
    return this.notifications.markRead(user.id, body.ids);
  }
}
