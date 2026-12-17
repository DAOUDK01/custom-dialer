import { Body, Controller, Get, HttpCode, Param, Patch, Post, Query } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import { UserPolicy } from './user.policy.js';
import {
  createUserSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateUserSchema,
  userIdParam,
  type CreateUserInput,
  type ListUsersQuery,
  type UpdateUserInput,
} from './users.schemas.js';
import { UsersService } from './users.service.js';

/** Team management: admins only (agents get 403). */
@Controller('users')
@Can(UserPolicy, 'manage')
export class UsersController {
  constructor(private readonly users: UsersService) {}

  @Get()
  list(@Query({ schema: listUsersQuerySchema }) query: ListUsersQuery) {
    return this.users.list(query);
  }

  @Post()
  create(@Body({ schema: createUserSchema }) body: CreateUserInput, @ReqMeta() meta: RequestMeta) {
    return this.users.create(body, meta);
  }

  @Get(':id')
  get(@Param('id', { schema: userIdParam }) id: string) {
    return this.users.get(id);
  }

  @Patch(':id')
  update(
    @Param('id', { schema: userIdParam }) id: string,
    @Body({ schema: updateUserSchema }) body: UpdateUserInput,
    @ReqMeta() meta: RequestMeta,
  ) {
    return this.users.update(id, body, meta);
  }

  @Post(':id/deactivate')
  @HttpCode(200)
  deactivate(@Param('id', { schema: userIdParam }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.users.setActive(id, false, meta);
  }

  @Post(':id/activate')
  @HttpCode(200)
  activate(@Param('id', { schema: userIdParam }) id: string, @ReqMeta() meta: RequestMeta) {
    return this.users.setActive(id, true, meta);
  }

  @Post(':id/reset-password')
  @HttpCode(204)
  async resetPassword(
    @Param('id', { schema: userIdParam }) id: string,
    @Body({ schema: resetPasswordSchema }) body: { password: string },
    @ReqMeta() meta: RequestMeta,
  ): Promise<void> {
    await this.users.resetPassword(id, body.password, meta);
  }
}
