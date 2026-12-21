import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Job, Prisma } from '@prisma/client';
import type { JobKind } from '@the-besir/shared';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { isLimitError } from './ai-usage';
import { LIMIT_TASK } from './ai-usage.service';

/**
 * 맥미니 구독 AI (2026-12-17 결정, DESIGN.md 7.5).
 *
 * AI_VIA=local 이면 서버는 Claude 를 부르지 않는다. 할 일을 작업 대기열(ai.*)에 넣으면
 * 맥미니의 로컬 AI 작업자(the-besir-collector `pnpm ai`)가 가져가,
 * 브랜드 구독으로 로그인한 Claude Code 로 처리하고 답을 돌려준다.
 * 서버 데이터는 작업자가 tool 창구로 묻는다. 이때 권한은 그 일을 시킨 계정의 것이다.
 */
export const aiViaLocal = () =>
  (process.env.AI_VIA ?? '').trim().toLowerCase() === 'local';

export type AiKind = Extract<JobKind, `ai.${string}`>;

/** 작업자가 Claude 에게 넘기는 도구 하나 (Anthropic 도구 정의와 같은 모양) */
export interface LocalToolSpec {
  name: string;
  description?: string;
  input_schema: unknown;
}

/** 첨부 하나. key 는 서버에만 남고 작업자에게는 이름 · 형식만 간다 */
export interface LocalFile {
  name: string;
  mime: string;
  key: string;
}

/** 작업자가 Claude Code 를 한 번 돌리는 데 필요한 것 */
export interface LocalAiTask {
  system: string;
  prompt: string;
  tools?: LocalToolSpec[];
  files?: LocalFile[];
  webSearch?: boolean;
  effort?: 'low' | 'medium' | 'high';
}

export interface LocalAiOut {
  text: string;
  model?: string;
  /** costUsd: 같은 일을 API 로 했다면 낼 요금(Claude Code total_cost_usd), ms: 걸린 시간 */
  usage?: {
    input?: number;
    output?: number;
    cache?: number;
    cacheWrite?: number;
    costUsd?: number;
    ms?: number;
  };
}

type P = Record<string, unknown>;

/** 일 종류마다 하나: 무엇을 묻고, 도구 · 첨부를 어떻게 주고, 답을 어디에 저장할지 */
export interface LocalAiHandler {
  /** 지금 처리할 필요가 없으면 null (이미 끊겼거나 지워짐) */
  build(params: P): Promise<LocalAiTask | null>;
  tool?(
    params: P,
    name: string,
    input: unknown,
  ): Promise<{ text: string; error: boolean }>;
  file?(params: P, f: LocalFile): Promise<Buffer>;
  finish(params: P, out: LocalAiOut): Promise<Record<string, unknown> | void>;
  /** 다시 시도하지 않고 끝났을 때 */
  failed?(params: P, error: string): Promise<void>;
  /** 사용 기록에 남길 이름 · 대상 */
  usage?(params: P): {
    task: string;
    refType?: string;
    refId?: string;
    userId?: string;
  };
}

const PRIORITY: Record<AiKind, number> = {
  'ai.chat': 1,
  'ai.text': 2,
  'ai.consult': 2,
  'ai.office': 4,
};

@Injectable()
export class LocalAiService {
  private readonly logger = new Logger(LocalAiService.name);
  private readonly handlers = new Map<AiKind, LocalAiHandler>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
  ) {}

  register(kind: AiKind, h: LocalAiHandler) {
    this.handlers.set(kind, h);
  }

  /** 대화처럼 사람이 기다리는 일은 다시 시도하지 않는다(한 번 실패하면 바로 알림) */
  enqueue(kind: AiKind, params: P, opts: { maxAttempts?: number } = {}) {
    return this.jobs.enqueue(kind, params as Prisma.InputJsonValue, {
      priority: PRIORITY[kind],
      maxAttempts: opts.maxAttempts ?? 1,
    });
  }

  // ───────── 작업자가 부르는 곳

  async lease(worker: string, max: number) {
    const kinds = [...this.handlers.keys()];
    const out: (Omit<LocalAiTask, 'files'> & {
      id: string;
      kind: string;
      attempts: number;
      files: { name: string; mime: string }[];
    })[] = [];
    for (let i = 0; i < max; i++) {
      const j = await this.jobs.lease(worker, kinds);
      if (!j) break;
      const h = this.handlers.get(j.kind as AiKind)!;
      let t: LocalAiTask | null;
      try {
        t = await h.build(params(j));
      } catch (e) {
        await this.end(worker, j, `준비 실패: ${(e as Error).message}`);
        i--;
        continue;
      }
      if (!t) {
        await this.jobs.complete(worker, j.id, { skipped: true });
        i--;
        continue;
      }
      const files = t.files ?? [];
      if (files.length)
        await this.prisma.job.update({
          where: { id: j.id },
          data: {
            params: {
              ...params(j),
              _files: files,
            } as unknown as Prisma.InputJsonValue,
          },
        });
      out.push({
        id: j.id,
        kind: j.kind,
        attempts: j.attempts,
        system: t.system,
        prompt: t.prompt,
        tools: t.tools ?? [],
        webSearch: !!t.webSearch,
        effort: t.effort,
        files: files.map((f) => ({ name: f.name, mime: f.mime })),
      });
    }
    return out;
  }

  async tool(worker: string, id: string, name: string, input: unknown) {
    const { j, h } = await this.mine(worker, id);
    if (!h.tool) return { text: '이 일에는 도구가 없어요.', error: true };
    // 도구를 부르는 동안은 살아 있는 것: 맡은 시간을 늘린다
    await this.jobs.extend(worker, id);
    return h.tool(params(j), name, input);
  }

  /** 오래 걸리는 일: 맡은 시간을 늘린다 (서버 AI 작업자가 1분마다) */
  async extendLease(worker: string, id: string) {
    await this.jobs.extend(worker, id);
  }

  async file(worker: string, id: string, i: number) {
    const { j, h } = await this.mine(worker, id);
    const f = ((params(j)._files ?? []) as LocalFile[])[i];
    if (!f || !h.file) throw new NotFoundException('첨부가 없어요.');
    const buf = await h.file(params(j), f);
    return { name: f.name, mime: f.mime, data: buf.toString('base64') };
  }

  async done(worker: string, id: string, out: LocalAiOut) {
    const { j, h } = await this.mine(worker, id);
    const saved = (await h.finish(params(j), out)) ?? {};
    await this.jobs.complete(worker, id, {
      ...saved,
      text: out.text,
      model: out.model ?? null,
    });
    const u = h.usage?.(params(j)) ?? { task: j.kind };
    await this.prisma.aiUsage
      .create({
        data: {
          ...u,
          executor: 'local',
          model: out.model,
          inputTokens: out.usage?.input ?? 0,
          outputTokens: out.usage?.output ?? 0,
          cacheTokens: out.usage?.cache ?? 0,
          cacheWriteTokens: int(out.usage?.cacheWrite) ?? 0,
          costUsd: num(out.usage?.costUsd),
          ms: int(out.usage?.ms),
        },
      })
      .catch((e: Error) =>
        this.logger.warn(`AI 사용량 기록 실패: ${e.message}`),
      );
    return { ok: true };
  }

  async fail(worker: string, id: string, error: string, retry: boolean) {
    const { j } = await this.mine(worker, id);
    await this.jobs.fail(worker, id, error.slice(0, 1000), retry);
    // 구독 한도에 걸린 것은 사용량 화면에 보이게 따로 남긴다
    if (isLimitError(error))
      await this.prisma.aiUsage
        .create({
          data: {
            task: LIMIT_TASK,
            executor: 'local',
            refType: j.kind,
            refId: j.id,
          },
        })
        .catch(() => undefined);
    const now = await this.prisma.job.findUnique({ where: { id } });
    if (now?.status === 'FAILED') await this.end(worker, j, error, true);
    return { ok: true };
  }

  /** 다시 시도하지 않고 끝남: 기다리는 화면에 실패를 남긴다 */
  private async end(worker: string, j: Job, error: string, already = false) {
    if (!already)
      await this.jobs.fail(worker, j.id, error.slice(0, 1000), false);
    await this.handlers
      .get(j.kind as AiKind)
      ?.failed?.(params(j), error)
      .catch((e: Error) =>
        this.logger.warn(`AI 실패 기록 실패 ${j.id}: ${e.message}`),
      );
  }

  private async mine(worker: string, id: string) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    if (!j || j.worker !== worker || !['LEASED', 'RUNNING'].includes(j.status))
      throw new NotFoundException('맡은 작업이 아니에요.');
    const h = this.handlers.get(j.kind as AiKind);
    if (!h) throw new BadRequestException(`모르는 AI 작업이에요: ${j.kind}`);
    return { j, h };
  }
}

const params = (j: Job) => (j.params ?? {}) as P;
const num = (v: unknown) =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : undefined;
const int = (v: unknown) => {
  const n = num(v);
  return n == null ? undefined : Math.round(n);
};

/** 맥미니 Claude Code 에서 도구 이름이 달라지는 것을 알려 주는 공통 안내 (지시문 끝에 붙인다) */
export const LOCAL_NOTE = `

실행 환경
- 본사 데이터 도구는 이름 앞에 mcp__kk__ 가 붙어 있다(예: mcp__kk__sales_daily). 지시에 나온 도구 이름은 이것을 가리킨다.
- web_search 는 WebSearch 도구다. 웹 검색으로 찾은 내용을 말할 때는 답 끝에 "출처:" 줄로 주소를 붙인다.
- 파일을 만들거나 고치지 않고, 명령을 실행하지 않는다. 답은 사람에게 보여 줄 본문만 쓴다.`;
