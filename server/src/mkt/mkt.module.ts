import { Module } from '@nestjs/common';
import { MetaClient } from './meta.client';
import { MktController } from './mkt.controller';
import { MktService } from './mkt.service';

@Module({
  controllers: [MktController],
  providers: [MktService, MetaClient],
})
export class MktModule {}
