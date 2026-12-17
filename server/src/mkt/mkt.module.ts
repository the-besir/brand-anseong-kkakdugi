import { Module } from '@nestjs/common';
import { AiModule } from '../ai/ai.module';
import { MetaClient } from './meta.client';
import { MktController } from './mkt.controller';
import { MktService } from './mkt.service';
import { PostsController } from './posts.controller';
import { PostsService } from './posts.service';
import { ReviewAnalysisService } from './review-analysis.service';
import { SnsService } from './sns.service';

@Module({
  imports: [AiModule],
  controllers: [MktController, PostsController],
  providers: [
    MktService,
    MetaClient,
    PostsService,
    SnsService,
    ReviewAnalysisService,
  ],
  exports: [MktService],
})
export class MktModule {}
