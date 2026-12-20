import { Controller, Get, HttpCode, Post, ServiceUnavailableException } from '@nestjs/common';
import { Can } from '@nestjs/authorization';
import { CurrentUser } from '@nestjs/authentication';
import { Throttle } from '@nestjs/throttler';
import type { AuthUser } from '../auth/auth.types.js';
import { TelephonyProvider, TelephonyUnavailableError } from './telephony.provider.js';

/**
 * Browser calling. Any active signed-in user (admin or agent) may call; a
 * deactivated user is already rejected by authentication.
 */
@Controller('telephony')
export class TelephonyController {
  constructor(private readonly provider: TelephonyProvider) {}

  /** Whether calling is set up, so the UI can explain what is missing. */
  @Get('status')
  @Can.Anyone()
  status() {
    return { configured: this.provider.isConfigured(), callerId: this.provider.callerId() };
  }

  /**
   * Short-lived credential for the browser SDK. The web app calls this when
   * the dialer opens and again before the credential expires.
   */
  @Post('token')
  @HttpCode(200)
  @Can.Anyone()
  @Throttle({ default: { limit: 20, ttl: 60_000 } })
  async token(@CurrentUser() user: AuthUser) {
    if (!this.provider.isConfigured()) {
      throw new ServiceUnavailableException('Calling is not set up: SignalWire credentials are missing on the server');
    }
    try {
      const credential = await this.provider.createBrowserCredential(user);
      return { ...credential, callerId: this.provider.callerId() };
    } catch (error) {
      if (error instanceof TelephonyUnavailableError) {
        throw new ServiceUnavailableException(`Calling is unavailable: ${error.message}`);
      }
      throw error;
    }
  }
}

/**
 * Numbers the signed-in user may call from. Until numbers are bought and
 * assigned per user, this is the company line configured on the server.
 */
@Controller('phone-numbers')
export class PhoneNumbersMineController {
  constructor(private readonly provider: TelephonyProvider) {}

  @Get('mine')
  @Can.Anyone()
  mine() {
    const number = this.provider.callerId();
    return number ? [{ number, label: 'Company line' }] : [];
  }
}
