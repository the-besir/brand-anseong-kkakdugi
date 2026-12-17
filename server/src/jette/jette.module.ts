import { Module } from '@nestjs/common';
import { JetteController } from './jette.controller';
import { JetteService } from './jette.service';

/** 제때 발주 수집. 기본은 맥미니 수집기가 jette.orders 를 받아 가고, JETTE_VIA=server 면 서버 작업 처리기가 맡는다 */
@Module({
  controllers: [JetteController],
  providers: [JetteService],
  exports: [JetteService],
})
export class JetteModule {}
