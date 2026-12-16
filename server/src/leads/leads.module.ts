import { Module } from '@nestjs/common';
import { InquiryController } from './inquiry.controller';
import { LeadsController } from './leads.controller';
import { LeadsService } from './leads.service';

@Module({
  controllers: [LeadsController, InquiryController],
  providers: [LeadsService],
})
export class LeadsModule {}
