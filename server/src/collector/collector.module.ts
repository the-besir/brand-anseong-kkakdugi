import { Module } from '@nestjs/common';
import { JetteModule } from '../jette/jette.module';
import { PosModule } from '../pos/pos.module';
import { CollectorController } from './collector.controller';
import { CollectorService } from './collector.service';
import { OpenubDirect } from '../geo/openub-direct';

@Module({
  imports: [PosModule, JetteModule],
  controllers: [CollectorController],
  providers: [CollectorService, OpenubDirect],
  exports: [CollectorService],
})
export class CollectorModule {}
