import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import type { AiRequest, AiResult } from '@the-besir/shared';
import { AgentJobsService } from '../agent/agent-jobs.service';
import type { AiExecutor } from './ai-executor';

/** 맥미니에서 연결한 AI 로 처리한다. 'ai.run' 작업을 만들고 결과를 기다린다. */
@Injectable()
export class AgentAiExecutor implements AiExecutor {
  readonly name = 'agent' as const;

  constructor(private readonly jobs: AgentJobsService) {}

  async run(req: AiRequest): Promise<AiResult> {
    const job = await this.jobs.enqueue(
      'ai.run',
      req as unknown as Prisma.InputJsonValue,
      { priority: 3, maxAttempts: 2 },
    );
    const done = await this.jobs.waitFor(job.id, 120_000);
    if (done.status !== 'DONE' || !done.result) {
      throw new ServiceUnavailableException(
        `맥미니 AI 실행 실패: ${done.error ?? done.status}`,
      );
    }
    const result = done.result as unknown as Omit<AiResult, 'executor'>;
    return { ...result, executor: 'agent' };
  }
}
