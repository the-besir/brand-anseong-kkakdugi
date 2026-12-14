import { Module } from '@nestjs/common';
import { JetteController } from './jette.controller';
import { JetteService } from './jette.service';

/** 제때 발주 수집. 작업 처리기(JobWorker)에 jette.orders 를 붙인다 */
@Module({
  controllers: [JetteController],
  providers: [JetteService],
  exports: [JetteService],
})
export class JetteModule {}
