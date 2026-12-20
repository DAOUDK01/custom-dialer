import { Body, Controller, Get, HttpCode, NotFoundException, Post, Req, Res, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { CurrentUser, Public } from '@nestjs/authentication';
import { Can } from '@nestjs/authorization';
import { Throttle } from '../common/rate-limit.js';
import type { Request, Response } from 'express';
import { ReqMeta, type RequestMeta } from '../common/request-meta.js';
import type { Env } from '../config/env.schema.js';
import type { AuthUser } from './auth.types.js';
import {
  changePasswordSchema,
  loginSchema,
  signupSchema,
  type ChangePasswordInput,
  type LoginInput,
  type SignupInput,
} from './auth.schemas.js';
import { AuthService, type SignedIn } from './auth.service.js';
import { assertTrustedOrigin, clearRefreshCookie, readRefreshCookie, setRefreshCookie } from './refresh-cookie.js';

/**
 * Token flow
 * - access token: short-lived JWT, returned in the body, kept in memory by the web app
 * - refresh token: rotating, httpOnly cookie scoped to /api/auth, never visible to JS
 */
@Controller('auth')
export class AuthController {
  private readonly secureCookie: boolean;
  private readonly frontendUrl: string;
  private readonly signupEnabled: boolean;

  constructor(
    private readonly auth: AuthService,
    config: ConfigService<Env, true>,
  ) {
    this.secureCookie = config.get('NODE_ENV', { infer: true }) === 'production';
    this.frontendUrl = config.get('FRONTEND_URL', { infer: true });
    this.signupEnabled = config.get('SIGNUP_ENABLED', { infer: true }) === 'true';
  }

  /** Tells the web app whether to offer the sign-up page. */
  @Public()
  @Get('signup')
  signupStatus() {
    return { enabled: this.signupEnabled };
  }

  @Public()
  @Post('signup')
  @HttpCode(201)
  // Abuse protection: 5 sign-ups per hour per client IP.
  @Throttle({ default: { limit: 5, ttl: 3_600_000 } })
  async signup(
    @Body({ schema: signupSchema }) body: SignupInput,
    @ReqMeta() meta: RequestMeta,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    if (!this.signupEnabled) throw new NotFoundException();
    assertTrustedOrigin(req, this.frontendUrl);
    return this.respond(res, await this.auth.signup(body, meta));
  }

  @Public()
  @Post('login')
  @HttpCode(200)
  // Brute-force protection: 10 attempts per minute per client IP.
  @Throttle({ default: { limit: 10, ttl: 60_000 } })
  async login(
    @Body({ schema: loginSchema }) body: LoginInput,
    @ReqMeta() meta: RequestMeta,
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
  ) {
    assertTrustedOrigin(req, this.frontendUrl);
    const signedIn = await this.auth.login(body.email, body.password, meta);
    return this.respond(res, signedIn);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  @Throttle({ default: { limit: 30, ttl: 60_000 } })
  async refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    assertTrustedOrigin(req, this.frontendUrl);
    const token = readRefreshCookie(req);
    if (!token) throw new UnauthorizedException('Not signed in');
    try {
      return this.respond(res, await this.auth.refresh(token));
    } catch (error) {
      clearRefreshCookie(res, this.secureCookie);
      throw error;
    }
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  async logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<void> {
    assertTrustedOrigin(req, this.frontendUrl);
    await this.auth.logout(readRefreshCookie(req));
    clearRefreshCookie(res, this.secureCookie);
  }

  @Get('me')
  @Can.Anyone()
  me(@CurrentUser() user: AuthUser) {
    return this.auth.me(user.id);
  }

  @Post('change-password')
  @HttpCode(200)
  @Can.Anyone()
  @Throttle({ default: { limit: 5, ttl: 60_000 } })
  async changePassword(
    @CurrentUser() user: AuthUser,
    @Body({ schema: changePasswordSchema }) body: ChangePasswordInput,
    @ReqMeta() meta: RequestMeta,
    @Res({ passthrough: true }) res: Response,
  ) {
    const signedIn = await this.auth.changePassword(
      user.id,
      user.companyId,
      body.currentPassword,
      body.newPassword,
      meta,
    );
    return this.respond(res, signedIn);
  }

  /** Puts the refresh token in the cookie and keeps it out of the body. */
  private respond(res: Response, { refreshToken, ...body }: SignedIn) {
    setRefreshCookie(res, refreshToken, this.secureCookie);
    return body;
  }
}
