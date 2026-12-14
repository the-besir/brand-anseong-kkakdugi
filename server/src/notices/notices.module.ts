import { Module } from '@nestjs/common';
import {
  NoticesController,
  OwnerNoticesController,
} from './notices.controller';
import { NoticesService } from './notices.service';

@Module({
  controllers: [NoticesController, OwnerNoticesController],
  providers: [NoticesService],
})
export class NoticesModule {}
