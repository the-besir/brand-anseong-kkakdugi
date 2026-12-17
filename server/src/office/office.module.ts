import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { OfficeController } from './office.controller';
import { OfficeService } from './office.service';

@Module({
  imports: [AiModule],
  controllers: [OfficeController],
  providers: [OfficeService],
  exports: [OfficeService],
})
export class OfficeModule {}
