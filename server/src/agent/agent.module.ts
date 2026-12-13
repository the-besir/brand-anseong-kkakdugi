import { Module } from '@nestjs/common';
import { AgentController } from './agent.controller';
import { AgentJobsService } from './agent-jobs.service';
import { AgentAuthGuard } from './agent-auth.guard';

@Module({
  controllers: [AgentController],
  providers: [AgentJobsService, AgentAuthGuard],
  exports: [AgentJobsService],
})
export class AgentModule {}
