import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import type { AiRequest, AiResult } from '@the-besir/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AgentAiExecutor } from './agent-ai.executor';
import type { AiExecutor } from './ai-executor';
import { ServerAiExecutor } from './server-ai.executor';

/**
 * AI 호출 창구. 부르는 쪽은 실행 위치를 모른다.
 * 기본은 이 서버가 Claude API 를 직접 부른다(server). AI_EXECUTOR=agent 면 맥미니가 예비로 처리한다.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
    private readonly agent: AgentAiExecutor,
    private readonly server: ServerAiExecutor,
  ) {}

  private executor(): AiExecutor {
    return this.config.get('AI_EXECUTOR') === 'agent'
      ? this.agent
      : this.server;
  }

  async run(req: AiRequest): Promise<AiResult> {
    const result = await this.executor().run(req);
    await this.prisma.aiUsage
      .create({
        data: {
          task: req.task,
          executor: result.executor,
          model: result.model,
          inputTokens: result.usage?.inputTokens ?? 0,
          outputTokens: result.usage?.outputTokens ?? 0,
          cacheTokens: result.usage?.cacheReadTokens ?? 0,
          refType: req.refType,
          refId: req.refId,
        },
      })
      .catch((e: Error) =>
        this.logger.warn(`AI 사용량 기록 실패: ${e.message}`),
      );
    return result;
  }
}
