import { Module } from '@nestjs/common';
import { SignalWireProvider } from './signalwire.provider.js';
import { PhoneNumbersMineController, TelephonyController } from './telephony.controller.js';
import { TelephonyProvider } from './telephony.provider.js';

@Module({
  controllers: [TelephonyController, PhoneNumbersMineController],
  providers: [{ provide: TelephonyProvider, useClass: SignalWireProvider }],
  exports: [TelephonyProvider],
})
export class TelephonyModule {}
