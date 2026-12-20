import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import {
  callEventSchema,
  dispositionSchema,
  idParam,
  listCallsQuerySchema,
  queueQuerySchema,
  startCallSchema,
  type CallEventInput,
  type DispositionInput,
  type ListCallsQuery,
  type QueueQuery,
  type StartCallInput,
} from './calls.schemas.js';
import { CallsService } from './calls.service.js';

/** Any signed-in user calls; each call belongs to the user who placed it. */
@Controller('calls')
@Can.Anyone()
export class CallsController {
  constructor(private readonly calls: CallsService) {}

  @Get()
  list(@Query({ schema: listCallsQuerySchema }) query: ListCallsQuery) {
    return this.calls.list(query);
  }

  @Post()
  start(@Body({ schema: startCallSchema }) body: StartCallInput) {
    return this.calls.start(body);
  }

  @Patch(':id')
  event(@Param('id', { schema: idParam }) id: string, @Body({ schema: callEventSchema }) body: CallEventInput) {
    return this.calls.event(id, body);
  }

  @Post(':id/disposition')
  @HttpCode(200)
  disposition(@Param('id', { schema: idParam }) id: string, @Body({ schema: dispositionSchema }) body: DispositionInput, @ReqMeta() meta: RequestMeta) {
    return this.calls.disposition(id, body, meta);
  }
}

@Controller('dialer')
@Can.Anyone()
export class DialerController {
  constructor(private readonly calls: CallsService) {}

  /** The caller's next leads to call (callbacks first, then cold leads in calling hours). */
  @Get('queue')
  queue(@Query({ schema: queueQuerySchema }) query: QueueQuery) {
    return this.calls.queue(query);
  }
}
