import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { StaffPolicy } from '../access/staff.policy.js';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import {
  bookSchema,
  cancelSchema,
  createCloserSchema,
  idParam,
  listAppointmentsSchema,
  slotsQuerySchema,
  updateAppointmentSchema,
  updateCloserSchema,
  type BookInput,
  type CreateCloserInput,
  type ListAppointmentsQuery,
  type SlotsQuery,
  type UpdateAppointmentInput,
  type UpdateCloserInput,
} from './calendar.schemas.js';
import { CalendarService } from './calendar.service.js';

const closersQuery = z.object({ includeInactive: z.enum(['true', 'false']).default('false') });

@Controller('closers')
export class ClosersController {
  constructor(private readonly calendar: CalendarService) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: closersQuery }) q: z.infer<typeof closersQuery>) {
    return this.calendar.listClosers(q.includeInactive === 'true');
  }

  @Post()
  @Can(StaffPolicy, 'staff')
  create(@Body({ schema: createCloserSchema }) body: CreateCloserInput, @ReqMeta() meta: RequestMeta) {
    return this.calendar.createCloser(body, meta);
  }

  @Patch(':id')
  @Can(StaffPolicy, 'staff')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateCloserSchema }) body: UpdateCloserInput, @ReqMeta() meta: RequestMeta) {
    return this.calendar.updateCloser(id, body, meta);
  }
}

@Controller()
@Can.Anyone()
export class AppointmentsController {
  constructor(private readonly calendar: CalendarService) {}

  @Get('calendar/slots')
  slots(@Query({ schema: slotsQuerySchema }) q: SlotsQuery) {
    return this.calendar.slots(q);
  }

  @Get('appointments')
  list(@Query({ schema: listAppointmentsSchema }) q: ListAppointmentsQuery) {
    return this.calendar.list(q);
  }

  @Post('appointments')
  book(@Body({ schema: bookSchema }) body: BookInput, @ReqMeta() meta: RequestMeta) {
    return this.calendar.book(body, meta);
  }

  @Patch('appointments/:id')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateAppointmentSchema }) body: UpdateAppointmentInput, @ReqMeta() meta: RequestMeta) {
    return this.calendar.update(id, body, meta);
  }

  @Post('appointments/:id/cancel')
  @HttpCode(200)
  cancel(@Param('id', { schema: idParam }) id: string, @Body({ schema: cancelSchema }) body: { reason?: string }, @ReqMeta() meta: RequestMeta) {
    return this.calendar.cancel(id, body.reason, meta);
  }
}
