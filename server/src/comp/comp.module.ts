import { Module } from '@nestjs/common';
import { CollectorModule } from '../collector/collector.module';
import { GeoModule } from '../geo/geo.module';
import { CompController } from './comp.controller';
import { CompService } from './comp.service';

@Module({
  imports: [GeoModule, CollectorModule],
  controllers: [CompController],
  providers: [CompService],
})
export class CompModule {}
