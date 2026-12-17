import { Module } from '@nestjs/common';
import { AiUsageController } from './ai-usage.controller';
import { AiUsageService } from './ai-usage.service';
import { AiService } from './ai.service';
import { BriefSummaryController } from './brief-summary.controller';
import { ClaudeClient } from './claude.client';
import { LocalAiController } from './local-ai.controller';
import { LocalAiService } from './local-ai.service';
import { SttController } from './stt.controller';
import { SttService } from './stt.service';
import { TtsController } from './tts.controller';
import { TtsService } from './tts.service';

@Module({
  controllers: [
    TtsController,
    SttController,
    LocalAiController,
    BriefSummaryController,
    AiUsageController,
  ],
  providers: [
    AiService,
    ClaudeClient,
    TtsService,
    SttService,
    LocalAiService,
    AiUsageService,
  ],
  exports: [AiService, ClaudeClient, LocalAiService],
})
export class AiModule {}
