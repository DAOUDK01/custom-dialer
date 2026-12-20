import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { Throttle } from '../common/rate-limit.js';
import { AccessService } from '../access/access.service.js';
import { StaffPolicy } from '../access/staff.policy.js';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import {
  assigneesSchema,
  idParam,
  listSchema,
  purchaseSchema,
  rateSchema,
  searchSchema,
  updateSchema,
  type ListQuery,
  type PurchaseInput,
  type SearchQuery,
  type UpdateInput,
} from './phone-numbers.schemas.js';
import { PhoneNumbersService } from './phone-numbers.service.js';

@Controller('phone-numbers')
export class PhoneNumbersController {
  constructor(
    private readonly numbers: PhoneNumbersService,
    private readonly access: AccessService,
  ) {}

  /** Numbers the signed-in user may call from. */
  @Get('mine')
  @Can.Anyone()
  mine() {
    return this.numbers.allowedFor(this.access.actor());
  }

  @Get()
  @Can(StaffPolicy, 'staff')
  list(@Query({ schema: listSchema }) q: ListQuery) {
    return this.numbers.list(q);
  }

  @Get('available')
  @Can(StaffPolicy, 'staff')
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  search(@Query({ schema: searchSchema }) q: SearchQuery) {
    return this.numbers.search(q);
  }

  /** Buys a number at the provider (charges the account). */
  @Post()
  @Can(StaffPolicy, 'staff')
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  purchase(@Body({ schema: purchaseSchema }) body: PurchaseInput, @ReqMeta() meta: RequestMeta) {
    return this.numbers.purchase(body, meta);
  }

  @Post('import')
  @HttpCode(200)
  @Can(StaffPolicy, 'admin')
  importOwned(@ReqMeta() meta: RequestMeta) {
    return this.numbers.importOwned(meta);
  }

  @Put('call-rate')
  @Can(StaffPolicy, 'admin')
  setRate(@Body({ schema: rateSchema }) body: { callRatePerMinute: number }, @ReqMeta() meta: RequestMeta) {
    return this.numbers.setCallRate(body.callRatePerMinute, meta);
  }

  @Patch(':id')
  @Can(StaffPolicy, 'staff')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateSchema }) body: UpdateInput, @ReqMeta() meta: RequestMeta) {
    return this.numbers.update(id, body, meta);
  }

  @Put(':id/assignees')
  @Can(StaffPolicy, 'staff')
  assign(@Param('id', { schema: idParam }) id: string, @Body({ schema: assigneesSchema }) body: { userIds: string[] }, @ReqMeta() meta: RequestMeta) {
    return this.numbers.setAssignees(id, body.userIds, meta);
  }

  /** Releases the number at the provider; its call history is kept. */
  @Delete(':id')
  @HttpCode(204)
  @Can(StaffPolicy, 'admin')
  async release(@Param('id', { schema: idParam }) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    await this.numbers.release(id, meta);
  }
}
