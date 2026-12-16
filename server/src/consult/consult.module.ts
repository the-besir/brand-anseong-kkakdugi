import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { ConsultController } from './consult.controller';
import { ConsultService } from './consult.service';

/** 깍두기 상담 (기존 본사앱 kkConsult): 서버가 Claude 를 부르고 첨부는 비공개 저장소에서 읽는다 */
@Module({
  imports: [AiModule],
  controllers: [ConsultController],
  providers: [ConsultService],
})
export class ConsultModule {}
