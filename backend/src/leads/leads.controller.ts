import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import {
  bulkSchema,
  createLeadSchema,
  idParam,
  importSchema,
  listLeadsQuerySchema,
  noteSchema,
  periodsQuerySchema,
  updateLeadSchema,
  type BulkInput,
  type CreateLeadInput,
  type ImportInput,
  type ListLeadsQuery,
  type UpdateLeadInput,
} from './leads.schemas.js';
import { LeadsService } from './leads.service.js';

/**
 * Every signed-in user reaches these routes; LeadsService limits each one to
 * the leads the caller may see, and checks role and permissions for changes.
 */
@Controller('leads')
@Can.Anyone()
export class LeadsController {
  constructor(private readonly leads: LeadsService) {}

  @Get()
  list(@Query({ schema: listLeadsQuerySchema }) query: ListLeadsQuery) {
    return this.leads.list(query);
  }

  @Get('periods')
  periods(@Query({ schema: periodsQuerySchema }) query: z.infer<typeof periodsQuerySchema>) {
    return this.leads.periods(query.campaignId);
  }

  @Get('batches')
  batches(@Query({ schema: periodsQuerySchema }) query: z.infer<typeof periodsQuerySchema>) {
    return this.leads.batches(query.campaignId);
  }

  @Post('import')
  @HttpCode(200)
  import(@Body({ schema: importSchema }) body: ImportInput, @ReqMeta() meta: RequestMeta) {
    return this.leads.import(body, meta);
  }

  @Post('bulk')
  @HttpCode(200)
  bulk(@Body({ schema: bulkSchema }) body: BulkInput, @ReqMeta() meta: RequestMeta) {
    return this.leads.bulk(body, meta);
  }

  @Post()
  create(@Body({ schema: createLeadSchema }) body: CreateLeadInput, @ReqMeta() meta: RequestMeta) {
    return this.leads.create(body, meta);
  }

  @Get(':id')
  get(@Param('id', { schema: idParam }) id: string) {
    return this.leads.findVisible(id);
  }

  @Patch(':id')
  update(@Param('id', { schema: idParam }) id: string, @Body({ schema: updateLeadSchema }) body: UpdateLeadInput, @ReqMeta() meta: RequestMeta) {
    return this.leads.update(id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  async remove(@Param('id', { schema: idParam }) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    await this.leads.remove(id, meta);
  }

  @Get(':id/stage-history')
  stageHistory(@Param('id', { schema: idParam }) id: string) {
    return this.leads.stageHistory(id);
  }

  @Get(':id/notes')
  notes(@Param('id', { schema: idParam }) id: string) {
    return this.leads.notes(id);
  }

  @Post(':id/notes')
  addNote(@Param('id', { schema: idParam }) id: string, @Body({ schema: noteSchema }) body: z.infer<typeof noteSchema>) {
    return this.leads.addNote(id, body.body);
  }
}
