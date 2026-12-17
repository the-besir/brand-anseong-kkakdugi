import {
  Injectable,
  Logger,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { AiRequest, AiResult } from '@the-besir/shared';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { ClaudeClient } from './claude.client';
import { aiViaLocal, LocalAiService, LOCAL_NOTE } from './local-ai.service';

/** 맥미니 AI 가 답을 보낼 때까지 기다리는 시간. 콘솔 /api 중계가 60초에 끊으므로 그보다 짧게 */
const WAIT_MS = 55_000;

/**
 * 한 번 묻고 답을 받는 AI 호출 창구.
 * AI_VIA=local 이면 맥미니 구독 AI(ai.text 작업)에 맡기고 답을 기다린다. 아니면 Claude API 를 직접 부른다.
 */
@Injectable()
export class AiService {
  private readonly logger = new Logger(AiService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly claude: ClaudeClient,
    private readonly local: LocalAiService,
    private readonly jobs: JobsService,
  ) {
    const str = (v: unknown, d = '') => (typeof v === 'string' ? v : d);
    local.register('ai.text', {
      build: (p) =>
        Promise.resolve({
          system: str(p.instructions) + LOCAL_NOTE,
          prompt: str(p.input),
          effort: 'medium' as const,
        }),
      finish: () => Promise.resolve(),
      usage: (p) => ({
        task: str(p.task, 'text'),
        refType: str(p.refType) || undefined,
        refId: str(p.refId) || undefined,
        userId: str(p.userId) || undefined,
      }),
    });
  }

  async run(req: AiRequest): Promise<AiResult> {
    if (aiViaLocal()) return this.runLocal(req);
    const result = await this.claude.run(req);
    await this.prisma.aiUsage
      .create({
        data: {
          task: req.task,
          model: result.model,
          inputTokens: result.usage?.inputTokens ?? 0,
          outputTokens: result.usage?.outputTokens ?? 0,
          cacheTokens: result.usage?.cacheReadTokens ?? 0,
          refType: req.refType,
          refId: req.refId,
          userId: req.userId,
        },
      })
      .catch((e: Error) =>
        this.logger.warn(`AI 사용량 기록 실패: ${e.message}`),
      );
    return result;
  }

  private async runLocal(req: AiRequest): Promise<AiResult> {
    const job = await this.local.enqueue('ai.text', {
      task: req.task,
      instructions: req.instructions ?? '',
      input: req.input,
      refType: req.refType ?? null,
      refId: req.refId ?? null,
      userId: req.userId ?? null,
    });
    const j = await this.jobs.waitFor(job.id, WAIT_MS);
    const r = (j.result ?? {}) as { text?: string; model?: string };
    if (j.status === 'DONE' && typeof r.text === 'string')
      return { text: r.text, model: r.model };
    if (
      j.status === 'QUEUED' ||
      j.status === 'LEASED' ||
      j.status === 'RUNNING'
    ) {
      // 늦게라도 끝나면 버려지는 일: 대기열에서 뺀다
      await this.prisma.job.updateMany({
        where: { id: job.id, status: 'QUEUED' },
        data: { status: 'CANCELED', finishedAt: new Date() },
      });
      throw new ServiceUnavailableException(
        '맥미니 AI 가 답하지 않았어요. 맥미니가 켜져 있는지 확인하고 다시 눌러 주세요.',
      );
    }
    throw new ServiceUnavailableException(
      `맥미니 AI 실패: ${j.error ?? '알 수 없는 오류'}`,
    );
  }
}
