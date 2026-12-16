import { Module } from '@nestjs/common';
import { AiService } from './ai.service';
import { ClaudeClient } from './claude.client';
import { TtsController } from './tts.controller';
import { TtsService } from './tts.service';

@Module({
  controllers: [TtsController],
  providers: [AiService, ClaudeClient, TtsService],
  exports: [AiService, ClaudeClient],
})
export class AiModule {}
