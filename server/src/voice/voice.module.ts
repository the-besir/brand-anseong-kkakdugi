import { Module } from '@nestjs/common';
import { VoiceLogController } from './voice-log.controller';
import { VoiceLogService } from './voice-log.service';

/** 깍두기 호출(음성) 기록 · 인식률 시험 */
@Module({
  controllers: [VoiceLogController],
  providers: [VoiceLogService],
})
export class VoiceModule {}
