import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import {
  labelInput,
  labelInstructions,
  parseLabels,
  parseSummary,
  statsOf,
  summaryInstructions,
  type Stats,
  type Summary,
} from './review-analysis';

/** 분석 기간 (일) */
const DAYS = 30;
/** AI 한 번에 분류하는 리뷰 수 */
const BATCH = 30;
/** 한 번 돌 때 분류하는 최대 리뷰 수 */
const LABEL_MAX = 150;
/** 요약을 다시 만드는 주기 */
const STALE_MS = 7 * 86400_000;

export interface ReviewAnalysis extends Summary {
  at: string;
  days: number;
  stats: Stats;
  /** 그 기간 리뷰 수 (분류 안 된 것 포함) */
  total: number;
}

const keyOf = (storeId: string | null) =>
  `mkt.reviewAnalysis:${storeId ?? 'all'}`;

/** 네이버 리뷰 AI 분류 · 매장별 요약 */
@Injectable()
export class ReviewAnalysisService {
  private readonly logger = new Logger(ReviewAnalysisService.name);
  /** 지금 요약을 만드는 중인 매장 (all 포함) */
  private readonly running = new Set<string>();

  constructor(
    private readonly prisma: PrismaService,
    private readonly ai: AiService,
    routines: RoutinesService,
  ) {
    routines.define({
      key: 'mkt.review-analysis',
      label: 'AI 리뷰 분석',
      desc: '새 네이버 리뷰를 AI 로 긍정 · 부정 · 아쉬움으로 나누고(하루 150건까지), 일주일 지난 매장 요약(칭찬 · 불만 · 할 일)을 다시 만든다',
      schedule: '30 6 * * *',
      run: () => this.daily(),
    });
  }

  private since() {
    return new Date(Date.now() - DAYS * 86400_000);
  }

  /** 분류 안 된 리뷰를 최근 것부터 분류 */
  async label(storeId: string | null, max = LABEL_MAX, userId?: string) {
    const rows = await this.prisma.review.findMany({
      where: {
        aiSent: null,
        ...(storeId ? { storeId } : {}),
        OR: [
          { writtenAt: { gte: this.since() } },
          { writtenAt: null, firstSeenAt: { gte: this.since() } },
        ],
      },
      orderBy: { firstSeenAt: 'desc' },
      take: max,
      select: { id: true, rating: true, body: true },
    });
    let done = 0;
    for (let k = 0; k < rows.length; k += BATCH) {
      const part = rows.slice(k, k + BATCH);
      const r = await this.ai.run({
        task: 'review.analysis',
        userId,
        instructions: labelInstructions(),
        input: labelInput(
          part.map((x, i) => ({ i, rating: x.rating, body: x.body })),
        ),
        maxOutputTokens: 4000,
        refType: 'Review',
      });
      for (const l of parseLabels(r.text, part.length)) {
        await this.prisma.review.update({
          where: { id: part[l.i].id },
          data: { aiSent: l.s, aiTopics: l.t, aiNote: l.n },
        });
        done++;
      }
    }
    return done;
  }

  /** 매장(없으면 전체) 요약을 새로 만든다 */
  async analyze(
    storeId: string | null,
    userId?: string,
  ): Promise<ReviewAnalysis> {
    const key = storeId ?? 'all';
    if (this.running.has(key))
      throw new BadRequestException('지금 분석하는 중이에요.');
    this.running.add(key);
    try {
      await this.label(storeId, LABEL_MAX, userId);
      const rows = await this.prisma.review.findMany({
        where: {
          ...(storeId ? { storeId } : {}),
          OR: [
            { writtenAt: { gte: this.since() } },
            { writtenAt: null, firstSeenAt: { gte: this.since() } },
          ],
        },
        orderBy: { firstSeenAt: 'desc' },
        take: 600,
        select: {
          body: true,
          rating: true,
          aiSent: true,
          aiTopics: true,
          aiNote: true,
          storeId: true,
        },
      });
      if (!rows.length)
        throw new BadRequestException(`최근 ${DAYS}일 리뷰가 없어요.`);
      const stats = statsOf(rows);
      const names = storeId
        ? null
        : new Map(
            (
              await this.prisma.store.findMany({
                select: { id: true, name: true },
              })
            ).map((s) => [s.id, s.name]),
          );
      const tag = (sid: string) => (names ? `[${names.get(sid) ?? ''}] ` : '');
      const notes = rows
        .filter((r) => r.aiNote)
        .slice(0, 80)
        .map((r) => `${tag(r.storeId)}${r.aiNote}`);
      const sample = rows
        .filter((r) => r.aiSent === 'pos')
        .slice(0, 25)
        .map((r) => `${tag(r.storeId)}${r.body.slice(0, 150)}`);
      const bad = rows
        .filter((r) => r.aiSent === 'neg' || r.aiSent === 'mix')
        .slice(0, 25)
        .map((r) => `${tag(r.storeId)}${r.body.slice(0, 200)}`);
      const store = storeId
        ? await this.prisma.store.findUnique({
            where: { id: storeId },
            select: { name: true },
          })
        : null;
      const r = await this.ai.run({
        task: 'review.analysis',
        userId,
        instructions: summaryInstructions(),
        input: JSON.stringify({
          대상: store ? `안성깍두기 ${store.name}` : '안성깍두기 전체 매장',
          기간: `최근 ${DAYS}일`,
          통계: stats,
          불만요지: notes,
          불만리뷰: bad,
          칭찬리뷰: sample,
        }),
        maxOutputTokens: 2000,
        refType: 'Store',
        refId: storeId ?? undefined,
      });
      const sum = parseSummary(r.text);
      if (!sum)
        throw new BadRequestException(
          'AI 요약을 읽지 못했어요. 다시 눌러 주세요.',
        );
      const out: ReviewAnalysis = {
        ...sum,
        at: new Date().toISOString(),
        days: DAYS,
        stats,
        total: rows.length,
      };
      const value = out as unknown as Prisma.InputJsonValue;
      await this.prisma.setting.upsert({
        where: { key: keyOf(storeId) },
        create: { key: keyOf(storeId), value, updatedBy: 'ai' },
        update: { value, updatedBy: 'ai' },
      });
      return out;
    } finally {
      this.running.delete(key);
    }
  }

  async get(storeId: string | null) {
    const s = await this.prisma.setting.findUnique({
      where: { key: keyOf(storeId) },
    });
    return {
      data: (s?.value as ReviewAnalysis | undefined) ?? null,
      running: this.running.has(storeId ?? 'all'),
    };
  }

  /** 화면의 '다시 분석': 뒤에서 돌리고 바로 돌려준다 (AI 가 몇십 초 걸려 화면 요청이 끊기지 않게) */
  start(storeId: string | null, userId?: string) {
    if (this.running.has(storeId ?? 'all'))
      return { started: false, running: true };
    void this.analyze(storeId, userId).catch((e: Error) =>
      this.logger.warn(`리뷰 분석 실패(${storeId ?? 'all'}): ${e.message}`),
    );
    return { started: true, running: true };
  }

  private async daily() {
    const labeled = await this.label(null);
    const since = this.since();
    const stores = await this.prisma.review.groupBy({
      by: ['storeId'],
      where: { firstSeenAt: { gte: since } },
      _count: { _all: true },
    });
    const targets: (string | null)[] = [
      null,
      ...stores.filter((s) => s._count._all >= 3).map((s) => s.storeId),
    ];
    const done: string[] = [];
    const failed: string[] = [];
    for (const sid of targets) {
      const cur = await this.prisma.setting.findUnique({
        where: { key: keyOf(sid) },
        select: { updatedAt: true },
      });
      if (cur && Date.now() - cur.updatedAt.getTime() < STALE_MS) continue;
      try {
        await this.analyze(sid);
        done.push(sid ?? 'all');
      } catch (e) {
        failed.push(`${sid ?? 'all'}: ${(e as Error).message}`);
      }
    }
    return { labeled, analyzed: done.length, failed };
  }
}
