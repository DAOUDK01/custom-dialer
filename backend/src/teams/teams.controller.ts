import { Body, Controller, Delete, Get, HttpCode, Param, Patch, Post } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { z } from 'zod';
import { StaffPolicy } from '../access/staff.policy.js';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import {
  createTeamSchema,
  membersSchema,
  teamIdParam,
  updateTeamSchema,
  type CreateTeamInput,
  type UpdateTeamInput,
} from './teams.schemas.js';
import { TeamsService } from './teams.service.js';

/** Admins manage teams; managers read the teams they lead; agents get 403. */
@Controller('teams')
export class TeamsController {
  constructor(private readonly teams: TeamsService) {}

  @Get()
  @Can(StaffPolicy, 'staff')
  list() {
    return this.teams.list();
  }

  @Get(':id')
  @Can(StaffPolicy, 'staff')
  get(@Param('id', { schema: teamIdParam }) id: string) {
    return this.teams.get(id);
  }

  @Post()
  @Can(StaffPolicy, 'admin')
  create(@Body({ schema: createTeamSchema }) body: CreateTeamInput, @ReqMeta() meta: RequestMeta) {
    return this.teams.create(body, meta);
  }

  @Patch(':id')
  @Can(StaffPolicy, 'admin')
  update(
    @Param('id', { schema: teamIdParam }) id: string,
    @Body({ schema: updateTeamSchema }) body: UpdateTeamInput,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.teams.update(id, body, meta);
  }

  @Delete(':id')
  @HttpCode(204)
  @Can(StaffPolicy, 'admin')
  async remove(@Param('id', { schema: teamIdParam }) id: string, @ReqMeta() meta: RequestMeta): Promise<void> {
    await this.teams.remove(id, meta);
  }

  @Post(':id/members')
  @HttpCode(200)
  @Can(StaffPolicy, 'admin')
  addMembers(
    @Param('id', { schema: teamIdParam }) id: string,
    @Body({ schema: membersSchema }) body: z.infer<typeof membersSchema>,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.teams.addMembers(id, body.userIds, meta);
  }

  @Delete(':id/members/:userId')
  @Can(StaffPolicy, 'admin')
  removeMember(
    @Param('id', { schema: teamIdParam }) id: string,
    @Param('userId', { schema: teamIdParam }) userId: string,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.teams.removeMember(id, userId, meta);
  }
}
