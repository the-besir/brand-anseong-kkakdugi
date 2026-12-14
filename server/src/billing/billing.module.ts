import { Module } from '@nestjs/common';
import { BillingController, OwnerSettleController } from './billing.controller';
import { BillingService } from './billing.service';

@Module({
  controllers: [BillingController, OwnerSettleController],
  providers: [BillingService],
})
export class BillingModule {}
