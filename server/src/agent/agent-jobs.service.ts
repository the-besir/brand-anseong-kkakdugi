import {
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { Prisma, type AgentJob } from '@prisma/client';
import type { AgentJobKind } from '@the-besir/shared';
import { PrismaService } from '../prisma/prisma.service';

const LEASE_SECONDS = 300;

export interface EnqueueOptions {
  scope?: string;
  dedupeKey?: string;
  priority?: number;
  runAfter?: Date;
  maxAttempts?: number;
  routineRunId?: string;
  approvalId?: string;
}

/**
 * 실행기(맥미니 agent) 작업 대기열.
 * 작업은 리스로 빌려 가고, 리스가 끝나도 결과가 없으면 다시 대기열로 돌린다.
 */
@Injectable()
export class AgentJobsService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AgentJobsService.name);
  private sweeper?: NodeJS.Timeout;

  constructor(private readonly prisma: PrismaService) {}

  onModuleInit() {
    this.sweeper = setInterval(() => void this.requeueExpired(), 30_000);
  }

  onModuleDestroy() {
    clearInterval(this.sweeper);
  }

  /** 같은 dedupeKey 작업이 이미 있으면 새로 만들지 않고 그 작업을 돌려준다. */
  async enqueue(
    kind: AgentJobKind,
    params: Prisma.InputJsonValue,
    opts: EnqueueOptions = {},
  ): Promise<AgentJob> {
    const data = {
      kind,
      params,
      scope: opts.scope,
      dedupeKey: opts.dedupeKey,
      priority: opts.priority,
      runAfter: opts.runAfter,
      maxAttempts: opts.maxAttempts,
      routineRunId: opts.routineRunId,
      approvalId: opts.approvalId,
    };
    if (!opts.dedupeKey) return this.prisma.agentJob.create({ data });
    return this.prisma.agentJob.upsert({
      where: { dedupeKey: opts.dedupeKey },
      create: data,
      update: {},
    });
  }

  /** 할 수 있는 종류 중 가장 급한 작업 하나를 빌린다. 여러 실행기가 동시에 불러도 겹치지 않는다. */
  async lease(nodeId: string, kinds: string[]): Promise<AgentJob | null> {
    if (kinds.length === 0) return null;
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`
      UPDATE "AgentJob"
      SET status = 'LEASED',
          "nodeId" = ${nodeId},
          "leaseUntil" = now() + make_interval(secs => ${LEASE_SECONDS}),
          attempts = attempts + 1,
          "startedAt" = COALESCE("startedAt", now())
      WHERE id = (
        SELECT id FROM "AgentJob"
        WHERE status = 'QUEUED' AND "runAfter" <= now() AND kind = ANY(${kinds}::text[])
        ORDER BY priority, "createdAt"
        FOR UPDATE SKIP LOCKED
        LIMIT 1
      )
      RETURNING id`;
    if (rows.length === 0) return null;
    return this.prisma.agentJob.findUnique({ where: { id: rows[0].id } });
  }

  async extend(nodeId: string, jobId: string) {
    await this.prisma.agentJob.updateMany({
      where: { id: jobId, nodeId, status: { in: ['LEASED', 'RUNNING'] } },
      data: {
        status: 'RUNNING',
        leaseUntil: new Date(Date.now() + LEASE_SECONDS * 1000),
      },
    });
  }

  async complete(nodeId: string, jobId: string, result: Prisma.InputJsonValue) {
    await this.prisma.agentJob.updateMany({
      where: { id: jobId, nodeId, status: { in: ['LEASED', 'RUNNING'] } },
      data: { status: 'DONE', result, error: null, finishedAt: new Date() },
    });
  }

  /** 재시도할 수 있으면 1분·4분·9분 뒤로 미뤄 다시 대기열에 넣는다. */
  async fail(
    nodeId: string,
    jobId: string,
    error: string,
    retryable: boolean,
    artifacts: string[] = [],
  ) {
    const job = await this.prisma.agentJob.findFirst({
      where: { id: jobId, nodeId, status: { in: ['LEASED', 'RUNNING'] } },
    });
    if (!job) return;
    const retry = retryable && job.attempts < job.maxAttempts;
    await this.prisma.agentJob.update({
      where: { id: jobId },
      data: retry
        ? {
            status: 'QUEUED',
            error,
            artifacts,
            nodeId: null,
            leaseUntil: null,
            runAfter: new Date(Date.now() + job.attempts ** 2 * 60_000),
          }
        : { status: 'FAILED', error, artifacts, finishedAt: new Date() },
    });
  }

  /** 작업이 끝날 때까지 기다린다. AI 처럼 결과를 바로 써야 하는 호출에 쓴다. */
  async waitFor(jobId: string, timeoutMs: number): Promise<AgentJob> {
    const until = Date.now() + timeoutMs;
    for (;;) {
      const job = await this.prisma.agentJob.findUniqueOrThrow({
        where: { id: jobId },
      });
      if (['DONE', 'FAILED', 'CANCELED'].includes(job.status)) return job;
      if (Date.now() > until) return job;
      await new Promise((r) => setTimeout(r, 1000));
    }
  }

  private async requeueExpired() {
    try {
      const n = await this.prisma.$executeRaw`
        UPDATE "AgentJob"
        SET status = CASE WHEN attempts >= "maxAttempts" THEN 'FAILED'::"AgentJobStatus" ELSE 'QUEUED'::"AgentJobStatus" END,
            error = COALESCE(error, '리스 만료: 실행기 응답 없음'),
            "nodeId" = CASE WHEN attempts >= "maxAttempts" THEN "nodeId" ELSE NULL END,
            "leaseUntil" = NULL,
            "finishedAt" = CASE WHEN attempts >= "maxAttempts" THEN now() ELSE NULL END
        WHERE status IN ('LEASED', 'RUNNING') AND "leaseUntil" < now()`;
      if (n > 0) this.logger.warn(`리스가 끝난 작업 ${n}건을 정리했다.`);
    } catch (e) {
      this.logger.error('리스 정리 실패', e as Error);
    }
  }
}
