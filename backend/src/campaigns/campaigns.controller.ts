import { Body, Controller, Get, Param, Patch, Post, Put, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { StaffPolicy } from '../access/staff.policy.js';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import {
  createCampaignSchema,
  fieldsSchema,
  idParam,
  stagesSchema,
  updateCampaignSchema,
  type CreateCampaignInput,
  type FieldsInput,
  type StagesInput,
  type UpdateCampaignInput,
} from './campaigns.schemas.js';
import { CampaignsService } from './campaigns.service.js';

const listQuery = z.object({ includeInactive: z.enum(['true', 'false']).default('false') });

/** Everyone reads the campaigns they can see; changes need MANAGE_CAMPAIGNS (checked in the service). */
@Controller('campaigns')
export class CampaignsController {
  constructor(private readonly campaigns: CampaignsService) {}

  @Get()
  @Can.Anyone()
  list(@Query({ schema: listQuery }) query: z.infer<typeof listQuery>) {
    return this.campaigns.list(query.includeInactive === 'true');
  }

  @Get(':id')
  @Can.Anyone()
  get(@Param('id', { schema: idParam }) id: string) {
    return this.campaigns.get(id);
  }

  @Post()
  @Can(StaffPolicy, 'staff')
  create(@Body({ schema: createCampaignSchema }) body: CreateCampaignInput, @ReqMeta() meta: RequestMeta) {
    return this.campaigns.create(body, meta);
  }

  @Patch(':id')
  @Can(StaffPolicy, 'staff')
  update(
    @Param('id', { schema: idParam }) id: string,
    @Body({ schema: updateCampaignSchema }) body: UpdateCampaignInput,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.campaigns.update(id, body, meta);
  }

  @Put(':id/stages')
  @Can(StaffPolicy, 'staff')
  stages(@Param('id', { schema: idParam }) id: string, @Body({ schema: stagesSchema }) body: StagesInput, @ReqMeta() meta: RequestMeta) {
    return this.campaigns.replaceStages(id, body, meta);
  }

  @Put(':id/fields')
  @Can(StaffPolicy, 'staff')
  fields(@Param('id', { schema: idParam }) id: string, @Body({ schema: fieldsSchema }) body: FieldsInput, @ReqMeta() meta: RequestMeta) {
    return this.campaigns.replaceFields(id, body, meta);
  }
}
