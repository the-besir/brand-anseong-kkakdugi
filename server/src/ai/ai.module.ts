import { Module } from '@nestjs/common';
import { AgentModule } from '../agent/agent.module';
import { AgentAiExecutor } from './agent-ai.executor';
import { AiService } from './ai.service';
import { ServerAiExecutor } from './server-ai.executor';

@Module({
  imports: [AgentModule],
  providers: [AiService, AgentAiExecutor, ServerAiExecutor],
  exports: [AiService],
})
export class AiModule {}
