import { Module } from '@nestjs/common';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';

/** POS 매출 수집. 기본은 맥미니 수집기가 pos.daily · pos.live · pos.receipts 를 맡고, POS_VIA=server 면 서버 작업 처리기가 */
@Module({
  controllers: [PosController],
  providers: [PosService],
  exports: [PosService],
})
export class PosModule {}
