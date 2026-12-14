import { Module } from '@nestjs/common';
import { PosController } from './pos.controller';
import { PosService } from './pos.service';

/** POS 매출 수집. 작업 처리기(JobWorker)에 pos.daily · pos.live 를 붙인다 */
@Module({ controllers: [PosController], providers: [PosService] })
export class PosModule {}
