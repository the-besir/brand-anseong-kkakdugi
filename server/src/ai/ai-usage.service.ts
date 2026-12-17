import { Injectable } from '@nestjs/common';
import { kstDate } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';
import { costOf, monthProjection } from './ai-usage';
import { TtsService } from './tts.service';

/** 구독 한도에 걸린 기록은 AiUsage 에 task='limit' 로 남긴다 (local-ai.service fail) */
export const LIMIT_TASK = 'limit';
/** 맥미니 작업자가 한도에 걸리면 쉬는 시간 (the-besir-collector src/ai/worker.ts LIMIT_PAUSE_MS) */
const LIMIT_PAUSE_MS = 10 * 60_000;
const DAY = 86_400_000;

export interface Sum {
  n: number;
  input: number;
  output: number;
  cache: number;
  cacheWrite: number;
  usd: number;
  /** 단가로 추정한 건수 (맥미니가 요금을 알려 주지 않은 예전 기록 등) */
  estimated: number;
}
const zero = (): Sum => ({
  n: 0,
  input: 0,
  output: 0,
  cache: 0,
  cacheWrite: 0,
  usd: 0,
  estimated: 0,
});

/** AI 비서 > 사용량: 맥미니 구독 AI 를 얼마나 쓰는지, API 로 바꾸면 얼마인지 */
@Injectable()
export class AiUsageService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly tts: TtsService,
  ) {}

  async report(days: number) {
    const now = new Date();
    const today = kstDate(now);
    const monthStart = new Date(`${today.slice(0, 7)}-01T00:00:00+09:00`);
    const rangeStart = new Date(
      new Date(`${today}T00:00:00+09:00`).getTime() - (days - 1) * DAY,
    );
    const from = rangeStart < monthStart ? rangeStart : monthStart;
    const [rows, jobs, queued] = await Promise.all([
      this.prisma.aiUsage.findMany({
        where: { createdAt: { gte: from } },
        orderBy: { createdAt: 'asc' },
        select: {
          task: true,
          executor: true,
          model: true,
          inputTokens: true,
          outputTokens: true,
          cacheTokens: true,
          cacheWriteTokens: true,
          costUsd: true,
          ms: true,
          userId: true,
          createdAt: true,
        },
      }),
      this.prisma.job.findMany({
        where: { kind: { startsWith: 'ai.' }, createdAt: { gte: rangeStart } },
        select: { status: true, startedAt: true, finishedAt: true },
      }),
      this.prisma.job.count({
        where: {
          kind: { startsWith: 'ai.' },
          status: { in: ['QUEUED', 'LEASED', 'RUNNING'] },
        },
      }),
    ]);

    const add = (s: Sum, r: (typeof rows)[number]) => {
      const c = costOf(r);
      s.n++;
      s.input += r.inputTokens;
      s.output += r.outputTokens;
      s.cache += r.cacheTokens;
      s.cacheWrite += r.cacheWriteTokens;
      s.usd += c.usd;
      if (c.estimated) s.estimated++;
    };

    const total = zero();
    const month = zero();
    const todaySum = zero();
    const byTask = new Map<string, Sum>();
    const byModel = new Map<string, Sum>();
    const byDay = new Map<string, Sum>();
    const byUser = new Map<string, Sum>();
    const limits: Date[] = [];
    let msSum = 0;
    let msN = 0;
    let lastLocal: Date | null = null;

    for (const r of rows) {
      if (r.task === LIMIT_TASK) {
        if (r.createdAt >= rangeStart) limits.push(r.createdAt);
        continue;
      }
      const d = kstDate(r.createdAt);
      if (r.createdAt >= monthStart) add(month, r);
      if (d === today) add(todaySum, r);
      if (r.executor === 'local') lastLocal = r.createdAt;
      if (r.createdAt < rangeStart) continue;
      add(total, r);
      add(byTask.get(r.task) ?? byTask.set(r.task, zero()).get(r.task)!, r);
      const m = r.model ?? '(모름)';
      add(byModel.get(m) ?? byModel.set(m, zero()).get(m)!, r);
      add(byDay.get(d) ?? byDay.set(d, zero()).get(d)!, r);
      const u = r.userId ?? '';
      add(byUser.get(u) ?? byUser.set(u, zero()).get(u)!, r);
      if (r.ms) {
        msSum += r.ms;
        msN++;
      }
    }

    const days_: { date: string; n: number; usd: number }[] = [];
    for (let i = days - 1; i >= 0; i--) {
      const d = kstDate(new Date(now.getTime() - i * DAY));
      const s = byDay.get(d);
      days_.push({ date: d, n: s?.n ?? 0, usd: s?.usd ?? 0 });
    }
    const list = (m: Map<string, Sum>) =>
      [...m.entries()]
        .map(([key, s]) => ({ key, ...s }))
        .sort((a, b) => b.usd - a.usd);

    // 사람 이름 (비운 것은 자동 · 루틴)
    const ids = [...byUser.keys()].filter(Boolean);
    const names = new Map(
      (ids.length
        ? await this.prisma.user.findMany({
            where: { id: { in: ids } },
            select: { id: true, name: true },
          })
        : []
      ).map((u) => [u.id, u.name]),
    );
    const users = list(byUser).map((x) => ({
      ...x,
      name: x.key ? (names.get(x.key) ?? '(지운 계정)') : '자동 · 루틴',
    }));

    const lastLimit = limits.at(-1) ?? null;
    const until = lastLimit
      ? new Date(lastLimit.getTime() + LIMIT_PAUSE_MS)
      : null;
    const done = jobs.filter((j) => j.status === 'DONE').length;
    const failed = jobs.filter((j) => j.status === 'FAILED').length;

    return {
      days,
      today,
      krw: Number(process.env.AI_USD_KRW) || 1450,
      total,
      today_: todaySum,
      month: {
        ...month,
        projectedUsd: monthProjection(month.usd, today),
      },
      byTask: list(byTask),
      byModel: list(byModel),
      byUser: users,
      byDay: days_,
      avgSec: msN ? Math.round(msSum / msN / 100) / 10 : null,
      jobs: { done, failed, queued },
      limit: {
        n: limits.length,
        last: lastLimit?.toISOString() ?? null,
        pausedNow: !!until && until > now,
        until: until?.toISOString() ?? null,
      },
      lastLocal: lastLocal?.toISOString() ?? null,
      // 읽어주기 Google 목소리: 이번 달 종류별 글자 · 무료 범위
      tts: await this.tts.googleUsage(),
    };
  }
}
