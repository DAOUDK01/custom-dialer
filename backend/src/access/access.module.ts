import { Global, Module } from '@nestjs/common';
import { AccessService } from './access.service.js';
import { StaffPolicy } from './staff.policy.js';

@Global()
@Module({
  providers: [AccessService, StaffPolicy],
  exports: [AccessService, StaffPolicy],
})
export class AccessModule {}
