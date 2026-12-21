import { Module } from '@nestjs/common';
import { AiUsageController } from './ai-usage.controller';
import { AiUsageService } from './ai-usage.service';
import { AiService } from './ai.service';
import { BriefSummaryController } from './brief-summary.controller';
import { ClaudeClient } from './claude.client';
import { LocalAiController } from './local-ai.controller';
import { LocalAiService } from './local-ai.service';
import { ServerAiRunner } from './server-ai.runner';
import { TtsController } from './tts.controller';
import { TtsService } from './tts.service';

@Module({
  controllers: [
    TtsController,
    LocalAiController,
    BriefSummaryController,
    AiUsageController,
  ],
  providers: [
    AiService,
    ClaudeClient,
    TtsService,
    LocalAiService,
    ServerAiRunner,
    AiUsageService,
  ],
  exports: [AiService, ClaudeClient, LocalAiService],
})
export class AiModule {}
