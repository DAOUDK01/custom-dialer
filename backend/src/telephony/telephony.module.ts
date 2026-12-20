import { Module } from '@nestjs/common';
import { SignalWireProvider } from './signalwire.provider.js';
import { TelephonyController } from './telephony.controller.js';
import { TelephonyProvider } from './telephony.provider.js';

@Module({
  controllers: [TelephonyController],
  providers: [{ provide: TelephonyProvider, useClass: SignalWireProvider }],
  exports: [TelephonyProvider],
})
export class TelephonyModule {}
