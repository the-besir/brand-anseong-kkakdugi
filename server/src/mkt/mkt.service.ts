import {
  BadRequestException,
  Logger,
  Injectable,
  NotFoundException,
  type OnModuleInit,
} from '@nestjs/common';
import {
  Prisma,
  type Approval,
  type Comment,
  type Review,
} from '@prisma/client';
import { createHash } from 'node:crypto';
import { placeIdOf } from '@the-besir/shared';
import {
  ApprovalsService,
  type ApprovalHandler,
} from '../approvals/approvals.service';
import { AiService } from '../ai/ai.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { kstDate } from '../common/kst';
import { byStoreCode } from '../common/sort';
import { JobsService } from '../jobs/jobs.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import { MetaClient } from './meta.client';
import type { IgLocationSetting } from './meta-rules';
import {
  AUTO_REPLY_DELAY,
  AUTO_REPLY_LATE,
  AUTO_REPLY_TIMING,
  autoReplyAt,
  commentAutoDue,
  commentTargetOf,
  isQuestion,
  reviewAutoAt,
  reviewTargetOf,
  type CommentTarget,
  type ReviewTarget,
} from './sns-rules';
import type {
  ImportReviewsDto,
  InboxQueryDto,
  MetricDto,
  MktSettingsDto,
  SocialAccountDto,
} from './mkt.dto';
import {
  cleanDraft,
  draftInstructions,
  draftPromptInput,
  type DraftChannel,
} from './reply-draft';
import { reviewSentiment, sentiment } from './sentiment';
import { notClosedStoreId } from '../common/closed-stores';

const DAY = 86_400_000;
const TODO = ['none', 'drafting', 'failed'];
const CH_KO: Record<string, string> = {
  nv: '네이버 리뷰',
  ig: '인스타 댓글',
  th: '스레드 댓글',
};
export interface MktSettings {
  tone: string;
  autoPost: boolean;
  /** 인스타 · 스레드 댓글 자동 답글이 하나라도 켜졌는지 (예전 전체 스위치, snsAuto 에서 채운다) */
  autoReply: boolean;
  /** 예전 전체 스위치를 켠 시각 (snsAuto 가 없을 때 옮기는 데만 쓴다) */
  autoReplySince?: string | null;
  /**
   * 인스타 · 스레드 댓글 자동 답글을 켠 채널: 채널 → 켠 시각 (ISO). 없는 채널은 꺼짐 (2026-12-30 채널마다).
   * 켠 뒤에 달린 댓글을 가져오고 10분 뒤 첫 확인(10분마다)에 승인 없이 단다
   */
  snsAuto?: Partial<Record<'ig' | 'th', string>>;
  /**
   * 네이버 리뷰 자동 답글을 켠 매장: 매장 id → 켠 시각 (ISO). 없는 매장은 꺼짐.
   * 켠 뒤에 잡힌 리뷰를 가져오고 10분 뒤 첫 확인(10분마다)에 승인 없이 단다
   */
  nvAuto?: Record<string, string>;
  /** 리뷰 대상: 좋은 리뷰 중 5점만 · 4점 이상(기본) · 별점 상관없이 (1) */
  reviewTarget?: ReviewTarget;
  /** 댓글 대상: 질문 뺀 모든 댓글(기본) · 좋은 댓글만 */
  commentTarget?: CommentTarget;
  /** 전 매장 게시물 해시태그 (# 없이, 5개까지). 작성 화면에서 넣고 빼면 바로 저장되고 새 게시물에 그대로 들어간다. 없으면 화면 기본값 */
  postTags?: string[] | null;
}
const SETTINGS0: MktSettings = {
  tone: '따뜻하고 짧게, 매장 이름을 넣어서',
  autoPost: true,
  // 기본은 꺼짐: 답글 관리 화면에서 켜야 동작한다 (켠 시각부터 달린 댓글만)
  autoReply: false,
};

const addDays = (ymd: string, n: number) =>
  new Date(Date.parse(`${ymd}T00:00:00Z`) + n * DAY).toISOString().slice(0, 10);
const kstYmd = (d: Date | null) => (d ? kstDate(d) : null);
const weekStart = (ymd: string) => {
  const wd = (new Date(`${ymd}T00:00:00Z`).getUTCDay() + 6) % 7;
  return addDays(ymd, -wd);
};

/** 수신함 한 줄: 네이버 리뷰 · 인스타 · 스레드 댓글을 같은 모양으로 */
export interface InboxItem {
  id: string; // r:<id> | c:<id>
  ch: 'nv' | 'ig' | 'th';
  storeId: string | null;
  author: string | null;
  rating: number | null;
  body: string;
  at: string | null;
  url: string | null;
  replyBody: string | null;
  replyStatus: string;
  repliedAt: string | null;
  sent: 'pos' | 'neg' | 'neu';
  pos: string[];
  neg: string[];
  needsHq: boolean;
  note: string | null; // 반려 사유 등
  /** AI 분류: pos · neg · mix(만족 속 아쉬움) · neu, 없으면 null */
  ai: string | null;
  /** AI 가 뽑은 불만 요지 (neg · mix) */
  aiNote: string | null;
  /** 자동 답글이 달릴 예정 시각 (자동 답글 대상일 때만: 인스타 · 스레드는 전체 스위치, 네이버는 켠 매장) */
  autoAt?: string | null;
  /** 사람이 '직접 등록함'으로 게시됨을 만든 것 (되돌릴 수 있다) */
  manual?: boolean;
  /** 네이버 리뷰: 개발사 계정이 이 매장 플레이스를 관리하는지 (연동). false 면 답글을 올릴 수 없다. 확인 전이면 null */
  nvLinked?: boolean | null;
}

const NV_NOT_LINKED =
  '이 매장은 네이버 플레이스가 연동되지 않았어요. 사장님이 스마트플레이스에서 개발사 계정을 초대하고, 계정 연결에서 플레이스 연동 확인을 눌러 주세요.';

/** 마케팅: 리뷰 · 댓글 수신함, 답글 승인, 지표, SNS 계정 (기존 본사앱 viewMkt) */
@Injectable()
export class MktService implements OnModuleInit {
  private readonly logger = new Logger(MktService.name);
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly approvals: ApprovalsService,
    private readonly jobs: JobsService,
    private readonly meta: MetaClient,
    private readonly ai: AiService,
    routines: RoutinesService,
  ) {
    routines.define({
      key: 'mkt.autodraft',
      label: '답글 AI 초안',
      desc: '답글이 필요한 새 리뷰 · 댓글(최근 30일, 새것부터)에 AI 초안을 넣어 둔다. 올리지는 않는다 (1시간마다, 한 번에 15건)',
      schedule: '20 * * * *',
      run: () => this.autoDraft(),
    });
    routines.define({
      key: 'mkt.autoreply',
      label: '자동 답글 (인스타 · 스레드 · 네이버)',
      desc: '가져오고 10분이 지난 새 댓글 · 리뷰에 말투 설정대로 AI 답글을 바로 단다 (리뷰 · 댓글이 쓰이고 대략 1시간 ~ 1시간 20분 뒤). 인스타 · 스레드는 켠 채널, 네이버 리뷰는 켠 매장만, 켠 뒤에 들어온 것만. 대상은 답글 관리 › 자동 답글 설정. 질문과 부정 · 아쉬움 리뷰는 빼고(사람이 직접), 이미 답한 건은 건너뛴다 (10분마다)',
      schedule: '*/10 * * * *',
      run: () => this.autoReply(),
    });
  }

  private autoReplying = false;

  /** 자동 답글: 가져오고 10분이 지난 인스타 · 스레드 댓글(켠 채널) · 네이버 리뷰(켠 매장)에 AI 답글을 바로 단다 */
  async autoReply() {
    const st = await this.settings();
    const snsOn = Object.keys(st.snsAuto ?? {}).length > 0;
    const nvOn = Object.keys(st.nvAuto ?? {}).length > 0;
    if (!snsOn && !nvOn) return { status: 'skipped', reason: '자동 답글 꺼짐' };
    if (this.autoReplying) return { status: 'skipped', reason: '이미 도는 중' };
    this.autoReplying = true;
    try {
      const sns = snsOn
        ? await this.autoReplyComments(st)
        : { due: 0, posted: 0, skipped: 0, failed: 0 };
      const nv = nvOn
        ? await this.autoReplyReviews(st)
        : { due: 0, posted: 0, skipped: 0, failed: 0 };
      const failed = sns.failed + nv.failed;
      const posted = sns.posted + nv.posted;
      return {
        status: failed && !posted ? 'partial' : 'ok',
        due: sns.due + nv.due,
        posted,
        skipped: sns.skipped + nv.skipped,
        failed,
        nv,
      };
    } finally {
      this.autoReplying = false;
    }
  }

  /** 네이버 리뷰 자동 답글: 켠 매장에서 켠 뒤에 잡힌 리뷰 중 가져오고 10분이 지난 것 (한 번에 20건). 질문 · 부정 · 아쉬움은 사람이 직접 */
  private async autoReplyReviews(st: MktSettings) {
    const now = Date.now();
    const on = st.nvAuto ?? {};
    const L = await this.prisma.review.findMany({
      where: {
        // 매장마다 켠 뒤에 잡힌 리뷰만 (켜기 전 리뷰 100건이 앞을 막지 않게 조회에서 거른다)
        OR: Object.entries(on).map(([storeId, since]) => ({
          storeId,
          firstSeenAt: { gte: new Date(since) },
        })),
        replyStatus: { in: ['none', 'drafting'] },
        // 예전에 붙여넣기로 넣은 리뷰(h:)는 수집기가 네이버 id 로 같은 리뷰를 따로 넣어 둬서 자동으로 달지 않는다
        // (2026-12-31: 이 중복 줄에 자동 답글을 걸었다가 '리뷰를 찾지 못했어요'로 실패. 진짜 리뷰는 이미 답글이 있었다)
        NOT: { externalId: { startsWith: 'h:' } },
        firstSeenAt: {
          gte: new Date(now - AUTO_REPLY_TIMING.reviewMaxDays * DAY),
          lte: new Date(now - AUTO_REPLY_DELAY),
        },
      },
      orderBy: { firstSeenAt: 'asc' },
      take: 100,
    });
    const target = reviewTargetOf(st.reviewTarget);
    // 연동 안 된 매장은 건너뛴다 (올려도 '관리자로 등록돼 있지 않아요'로 실패한다). 연동되면 그때부터 단다
    const linked = await this.nvLinked();
    const due = L.filter((r) => {
      if (linked && !linked.has(r.storeId)) return false;
      const at = reviewAutoAt(r, now, on[r.storeId]);
      return at != null && at <= now && this.reviewAutoOk(r, target);
    }).slice(0, 20);
    let posted = 0;
    let skipped = 0;
    let failed = 0;
    for (const r of due) {
      try {
        if ((await this.autoReplyReview(r)) === 'posted') posted++;
        else skipped++;
      } catch (e) {
        failed++;
        this.logger.warn(`autoreply r:${r.id}: ${(e as Error).message}`);
        if (failed >= 2 && !posted) break;
      }
    }
    return { due: due.length, posted, skipped, failed };
  }

  /**
   * 자동으로 달아도 되는 리뷰인지 (대상 설정에 따라): 질문 · 부정 · 아쉬움(AI 분류 또는 표현 사전)은 늘 사람이 직접.
   * 별점이 있으면 대상 기준(5점만 · 4점 이상) 이상, '별점 상관없이'라도 3점 이하는 좋은 리뷰로 분류된 것만
   */
  private reviewAutoOk(r: Review, target: ReviewTarget = 4) {
    if (isQuestion(r.body)) return false;
    if (r.aiSent === 'neg' || r.aiSent === 'mix') return false;
    if (sentiment(r.body).s === 'neg') return false;
    if (r.rating == null) return true;
    if (r.rating < target) return false;
    return r.rating >= 4 || r.aiSent === 'pos' || sentiment(r.body).s === 'pos';
  }

  /** 리뷰 하나: 초안(없으면 AI) → 맥미니 수집기가 스마트플레이스에 등록. 그 사이 사람이 손댔으면 건너뛴다 */
  private async autoReplyReview(r: Review): Promise<'posted' | 'skipped'> {
    const body =
      r.replyStatus === 'drafting' && r.replyBody?.trim()
        ? r.replyBody.trim()
        : (await this.draftReply(null, `r:${r.id}`)).body;
    const claim = await this.prisma.review.updateMany({
      where: { id: r.id, replyStatus: { in: ['none', 'drafting'] } },
      data: { replyBody: body, replyStatus: 'approved' },
    });
    if (!claim.count) return 'skipped';
    const j = await this.jobs.enqueue(
      'naver.review-reply',
      {
        reviewId: r.id,
        storeId: r.storeId,
        externalId: r.externalId,
        body,
      },
      { dedupeKey: `naver.review-reply:${r.id}:auto`, maxAttempts: 2 },
    );
    await this.audit.log({
      actor: null,
      action: 'review.reply.auto',
      target: 'review',
      targetId: r.id,
      diff: { body, queued: j.id },
    });
    return 'posted';
  }

  /** 댓글 자동 답글 대상인지: 질문 · 본사 확인이 필요한 댓글은 늘 사람이, '좋은 댓글만'이면 표현 사전으로 좋은 댓글만 */
  private commentAutoOk(c: Comment, target: CommentTarget) {
    if (c.needsHq || isQuestion(c.body)) return false;
    return target === 'all' || sentiment(c.body).s === 'pos';
  }

  /** 인스타 · 스레드 댓글 자동 답글: 켠 채널에서 켠 뒤 달린 댓글 중 가져오고 10분이 지난 것 (한 번에 20건) */
  private async autoReplyComments(st: MktSettings) {
    const now = Date.now();
    const on = st.snsAuto ?? {};
    const target = commentTargetOf(st.commentTarget);
    const L = await this.prisma.comment.findMany({
      where: {
        // 채널마다 켠 뒤에 달린 것만 (30일 창 안의 옛 댓글 100건이 앞을 막지 않게 조회에서 거른다)
        OR: Object.entries(on)
          .filter(([, since]) => !!since)
          .map(([channel, since]) => ({
            channel,
            writtenAt: { gte: new Date(since) },
          })),
        replyStatus: { in: ['none', 'drafting'] },
        needsHq: false,
        firstSeenAt: {
          gte: new Date(now - AUTO_REPLY_DELAY - AUTO_REPLY_LATE),
          lte: new Date(now - AUTO_REPLY_DELAY),
        },
      },
      orderBy: { firstSeenAt: 'asc' },
      take: 100,
    });
    const due = L.filter(
      (c) =>
        this.commentAutoOk(c, target) &&
        commentAutoDue(
          c.firstSeenAt,
          c.writtenAt,
          now,
          on[c.channel as 'ig' | 'th'],
        ),
    ).slice(0, 20);
    let posted = 0;
    let skipped = 0;
    let failed = 0;
    for (const c of due) {
      try {
        const r = await this.autoReplyOne(c);
        if (r === 'posted') posted++;
        else skipped++;
      } catch (e) {
        failed++;
        this.logger.warn(`autoreply ${c.id}: ${(e as Error).message}`);
        // 연달아 2번 실패하면(AI · Meta 장애) 이번 차례는 멈추고 10분 뒤 다시
        if (failed >= 2 && !posted) break;
      }
    }
    return { due: due.length, posted, skipped, failed };
  }

  private async autoReplyOne(c: Comment): Promise<'posted' | 'skipped'> {
    const id = `c:${c.id}`;
    const acc = await this.prisma.socialAccount.findUnique({
      where: { id: c.accountId },
      select: { handle: true },
    });
    if (!acc) return 'skipped';
    const ch = c.channel === 'th' ? 'th' : 'ig';
    // 사람이 앱에서 이미 답했으면 그 답글로 '게시됨' 처리하고 건너뛴다
    const mine = await this.meta.ownReply(ch, acc.handle, c.externalId);
    if (mine != null) {
      await this.prisma.comment.updateMany({
        where: { id: c.id, replyStatus: { in: ['none', 'drafting'] } },
        data: {
          replyStatus: 'posted',
          replyBody: mine || c.replyBody,
          repliedAt: new Date(),
        },
      });
      return 'skipped';
    }
    // 초안이 없으면 AI 가 말투 설정대로 쓴다 (있으면 그 초안 · 사람이 고친 초안을 그대로)
    const body =
      c.replyStatus === 'drafting' && c.replyBody?.trim()
        ? c.replyBody.trim()
        : (await this.draftReply(null, id)).body;
    // 그 사이 사람이 승인 요청 · 등록했으면 건너뛴다
    const claim = await this.prisma.comment.updateMany({
      where: { id: c.id, replyStatus: { in: ['none', 'drafting'] } },
      data: { replyBody: body, replyStatus: 'approved' },
    });
    if (!claim.count) return 'skipped';
    try {
      const r = await this.postCommentReply(c.id, body, `auto:${c.id}`);
      await this.audit.log({
        actor: null,
        action: 'comment.reply.auto',
        target: 'comment',
        targetId: c.id,
        diff: { body, ...r },
      });
      return 'posted';
    } catch (e) {
      await this.setReply('comment', c.id, { replyStatus: 'failed' });
      throw e;
    }
  }

  /** 초안 없는 답글 필요 항목에 AI 초안. 본사 확인이 필요한 댓글은 뺀다. 연달아 2번 실패하면(맥미니 꺼짐 등) 멈춘다 */
  async autoDraft(limit = 15) {
    const since = new Date(Date.now() - 30 * 864e5);
    const [reviews, comments] = await Promise.all([
      this.prisma.review.findMany({
        where: {
          replyStatus: 'none',
          ...(await notClosedStoreId(this.prisma)),
          OR: [
            { writtenAt: { gte: since } },
            { writtenAt: null, firstSeenAt: { gte: since } },
          ],
        },
        select: { id: true, writtenAt: true, firstSeenAt: true },
      }),
      this.prisma.comment.findMany({
        where: {
          replyStatus: 'none',
          needsHq: false,
          writtenAt: { gte: since },
        },
        select: { id: true, writtenAt: true },
      }),
    ]);
    const todo = [
      ...reviews.map((r) => ({
        id: `r:${r.id}`,
        at: (r.writtenAt ?? r.firstSeenAt).getTime(),
      })),
      ...comments.map((c) => ({ id: `c:${c.id}`, at: c.writtenAt.getTime() })),
    ]
      .sort((a, b) => b.at - a.at)
      .slice(0, limit);
    let ok = 0;
    let fail = 0;
    let streak = 0;
    for (const t of todo) {
      try {
        await this.draftReply(null, t.id);
        ok++;
        streak = 0;
      } catch (e) {
        fail++;
        this.logger.warn(`autodraft ${t.id}: ${(e as Error).message}`);
        if (++streak >= 2) break;
      }
    }
    return {
      status: fail && !ok ? 'partial' : 'ok',
      waiting: reviews.length + comments.length,
      drafted: ok,
      failed: fail,
    };
  }

  onModuleInit() {
    // 등록에 실패하면 그 리뷰 · 댓글을 '등록 실패'로 돌려 다시 승인 요청할 수 있게 한다
    const failTo =
      (kind: 'review' | 'comment', run: ApprovalHandler): ApprovalHandler =>
      async (a: Approval) => {
        try {
          return await run(a);
        } catch (e) {
          const id = (a.payload as { id?: string } | null)?.id;
          if (id)
            await this.setReply(kind, id, { replyStatus: 'failed' }).catch(
              () => undefined,
            );
          throw e;
        }
      };
    this.approvals.registerHandler(
      'review.reply',
      failTo('review', (a) => this.execReviewReply(a)),
    );
    this.approvals.registerHandler(
      'comment.reply',
      failTo('comment', (a) => this.execCommentReply(a)),
    );
  }

  // ───────── 설정

  async settings(): Promise<MktSettings> {
    const s = await this.prisma.setting.findUnique({ where: { key: 'mkt' } });
    const v = { ...SETTINGS0, ...((s?.value as Partial<MktSettings>) ?? {}) };
    // 채널마다 켜기 전(예전 전체 스위치): 켜져 있었으면 인스타 · 스레드 둘 다 그 시각부터
    const since = v.autoReplySince ?? new Date(0).toISOString();
    const snsAuto = v.snsAuto ?? (v.autoReply ? { ig: since, th: since } : {});
    return {
      ...v,
      snsAuto,
      autoReply: Object.keys(snsAuto).length > 0,
      reviewTarget: reviewTargetOf(v.reviewTarget),
      commentTarget: commentTargetOf(v.commentTarget),
    };
  }

  async saveSettings(actor: AuthUser, d: MktSettingsDto) {
    const cur = await this.settings();
    const { nvStoreId, nvAuto, snsCh, snsAuto, ...rest } = d;
    // 보낸 항목만 바꾼다: DTO 클래스는 안 보낸 칸도 undefined 로 들고 와서, 그대로 펼치면 다른 스위치가 꺼진다
    const sent = Object.fromEntries(
      Object.entries(rest).filter(([, v]) => v !== undefined),
    ) as Partial<MktSettings>;
    const value: MktSettings = { ...cur, ...sent };
    if (sent.postTags)
      value.postTags = [
        ...new Set(
          sent.postTags
            .map((t) => t.replace(/^#+/, '').replace(/\s+/g, '').trim())
            .filter(Boolean),
        ),
      ].slice(0, 5);
    // 인스타 · 스레드 댓글 자동 답글은 채널마다: 새로 켜면 그 뒤 댓글부터 (밀린 댓글에 한꺼번에 달지 않게).
    // 예전 전체 스위치(autoReply)는 둘 다 켜고 끈다
    {
      const now = new Date().toISOString();
      const m = { ...(cur.snsAuto ?? {}) };
      const set = (ch: 'ig' | 'th', on: boolean) => {
        if (on) m[ch] ??= now;
        else delete m[ch];
      };
      if (d.autoReply != null)
        (['ig', 'th'] as const).forEach((ch) => set(ch, !!d.autoReply));
      if (snsCh && snsAuto != null) set(snsCh, snsAuto);
      value.snsAuto = m;
      value.autoReply = Object.keys(m).length > 0;
    }
    if (sent.reviewTarget != null)
      value.reviewTarget = reviewTargetOf(sent.reviewTarget);
    if (sent.commentTarget != null)
      value.commentTarget = commentTargetOf(sent.commentTarget);
    // 네이버 리뷰 자동 답글은 매장마다: 켠 시각을 남겨 그 뒤에 잡힌 리뷰만
    if (nvStoreId && nvAuto != null) {
      const s = await this.prisma.store.findUnique({
        where: { id: nvStoreId },
        select: { id: true },
      });
      if (!s) throw new NotFoundException('매장을 찾을 수 없어요.');
      const m = { ...(cur.nvAuto ?? {}) };
      if (nvAuto) m[nvStoreId] ??= new Date().toISOString();
      else delete m[nvStoreId];
      value.nvAuto = m;
    }
    const json = value as unknown as Prisma.InputJsonValue;
    await this.prisma.setting.upsert({
      where: { key: 'mkt' },
      create: { key: 'mkt', value: json, updatedBy: actor.id },
      update: { value: json, updatedBy: actor.id },
    });
    await this.audit.log({
      actor,
      action: 'mkt.settings',
      diff: d as Prisma.InputJsonValue,
    });
    return value;
  }

  /**
   * 매장마다 네이버 리뷰 답글을 달 수 있는지. 맥미니 수집기가 스마트플레이스에 다는 데 필요한 두 가지:
   * 매장 정보의 네이버 플레이스 주소(placeIdOf) + 그 매장을 관리하는 스마트플레이스 계정의 맥미니 로그인
   * (매장 계정을 넣어 뒀으면 그 계정, 아니면 본사 계정 하나. collector.smartplaceProfile 과 같은 규칙)
   */
  /**
   * 네이버 플레이스가 연동된 매장 (개발사 계정이 가져올 수 있는 플레이스, 계정 연결 '플레이스 연동 확인' 결과).
   * 한 번도 확인하지 않았으면 null (막지 않는다)
   */
  private async nvLinked(): Promise<Set<string> | null> {
    const [saved, stores] = await Promise.all([
      this.prisma.setting.findUnique({ where: { key: 'naver.bizes' } }),
      this.prisma.store.findMany({
        select: { id: true, name: true, links: true },
      }),
    ]);
    const v = saved?.value as { bizes?: { placeId?: string }[] } | null;
    if (!v?.bizes) return null;
    const ids = new Set(v.bizes.map((b) => b.placeId).filter(Boolean));
    return new Set(
      stores
        .filter((s) => {
          const pid = placeIdOf({
            name: s.name,
            links: s.links as Record<string, string> | null,
          });
          return !!pid && ids.has(pid);
        })
        .map((s) => s.id),
    );
  }

  async nvAutoStores() {
    const [stores, accts, st, linked] = await Promise.all([
      this.prisma.store.findMany({
        where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
        select: { id: true, name: true, links: true },
      }),
      this.prisma.externalAccount.findMany({
        where: { kind: 'naver_place' },
        select: { scope: true, username: true, status: true },
      }),
      this.settings(),
      this.nvLinked(),
    ]);
    const by = new Map(accts.map((a) => [a.scope, a]));
    const hq = by.get('hq');
    return stores.map((s) => {
      const place = !!placeIdOf({
        name: s.name,
        links: s.links as Record<string, string> | null,
      });
      // 늘 개발사 계정 하나 (collector.smartplaceProfile 과 같은 규칙, 2027-01-01)
      const acc = hq?.username ? hq : null;
      const account = hq?.username ? 'hq' : null;
      const login = acc?.status === 'connected';
      const why = !place
        ? '매장 정보에 네이버 플레이스 주소가 없어요'
        : !acc
          ? '네이버 개발사 계정이 없어요 (계정 · 로그인의 본사 네이버)'
          : !login
            ? acc.status === 'login_failed'
              ? '스마트플레이스 로그인에 실패했어요'
              : acc.status === 'expired'
                ? '맥미니 스마트플레이스 로그인이 풀렸어요'
                : '맥미니에 스마트플레이스 로그인이 안 돼 있어요'
            : linked && !linked.has(s.id)
              ? '네이버 플레이스가 연동되지 않았어요 (개발사 계정 초대 필요)'
              : null;
      return {
        storeId: s.id,
        place,
        account,
        login,
        linked: linked ? linked.has(s.id) : null,
        ok: !why,
        why,
        on: !!st.nvAuto?.[s.id],
      };
    });
  }

  // ───────── 요약

  private async storeOfAccount() {
    const accts = await this.prisma.socialAccount.findMany();
    return new Map(accts.map((a) => [a.id, a]));
  }

  private async stores() {
    const L = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      select: { id: true, name: true, code: true },
    });
    return L.sort(byStoreCode);
  }

  /** 네이버 탭 · 답글 탭 첫 화면 숫자 */
  async summary() {
    const today = kstDate();
    const d7 = new Date(Date.now() - 7 * DAY);
    const d30 = new Date(Date.now() - 30 * DAY);
    const [stores, allReviews, comments, metrics, lastJob, settings, accts] =
      await Promise.all([
        this.stores(),
        this.prisma.review.findMany({
          where: { source: 'naver_place' },
          select: {
            id: true,
            storeId: true,
            externalId: true,
            author: true,
            rating: true,
            body: true,
            writtenAt: true,
            firstSeenAt: true,
            replyStatus: true,
            replyBody: true,
            aiSent: true,
          },
        }),
        this.prisma.comment.findMany({
          where: { writtenAt: { gte: d30 } },
          select: {
            accountId: true,
            channel: true,
            writtenAt: true,
            replyStatus: true,
          },
        }),
        this.prisma.socialMetricDaily.findMany({
          where: {
            date: { gte: new Date(`${addDays(today, -400)}T00:00:00Z`) },
          },
          orderBy: { date: 'asc' },
        }),
        this.prisma.job.findFirst({
          where: { kind: 'naver.reviews', status: { in: ['DONE', 'FAILED'] } },
          orderBy: { finishedAt: 'desc' },
        }),
        this.settings(),
        this.storeOfAccount(),
      ]);
    // 붙여넣기로 넣은 옛 줄(h:)이 네이버 번호로 따로 들어와 있으면 세지 않는다 (같은 리뷰 두 번)
    const dup = dupOldIds(allReviews);
    const reviews = allReviews.filter((r) => !dup.has(r.id));
    const at = (r: (typeof reviews)[number]) => r.writtenAt ?? r.firstSeenAt;
    const per = stores.map((s) => {
      const R = reviews.filter((r) => r.storeId === s.id);
      const R30 = R.filter((r) => at(r) >= d30);
      const S = R30.map((r) => reviewSentiment(r).s);
      const M = metrics.filter((m) => m.storeId === s.id);
      const last = M.at(-1);
      const lastM = (last?.metrics ?? {}) as Record<string, number>;
      const ago = (n: number) => {
        const d = addDays(today, -n);
        const m = [...M]
          .reverse()
          .find((x) => x.date.toISOString().slice(0, 10) <= d);
        return (
          (m?.metrics as Record<string, number> | undefined)?.visitorReviews ??
          null
        );
      };
      const posted30 = R30.filter((r) => r.replyStatus === 'posted').length;
      const latest = R.reduce<Date | null>(
        (a, r) => (!a || at(r) > a ? at(r) : a),
        null,
      );
      const igUnanswered = comments.filter(
        (c) =>
          TODO.includes(c.replyStatus) &&
          (accts.get(c.accountId)?.storeIds ?? []).includes(s.id),
      ).length;
      return {
        storeId: s.id,
        name: s.name,
        visitorReviews: lastM.visitorReviews ?? null,
        blogReviews: lastM.blogReviews ?? null,
        rating: lastM.rating ?? null,
        today:
          lastM.visitorReviews != null && ago(1) != null
            ? lastM.visitorReviews - ago(1)!
            : null,
        d7:
          lastM.visitorReviews != null && ago(7) != null
            ? lastM.visitorReviews - ago(7)!
            : null,
        new7: R.filter((r) => at(r) >= d7).length,
        new30: R30.length,
        pos: S.filter((x) => x === 'pos').length,
        neg: S.filter((x) => x === 'neg').length,
        todo: R30.filter((r) => TODO.includes(r.replyStatus)).length,
        drafts: R.filter((r) => r.replyStatus === 'drafting' && r.replyBody)
          .length,
        approved: R.filter(
          (r) => r.replyStatus === 'pending' || r.replyStatus === 'approved',
        ).length,
        posted: R.filter((r) => r.replyStatus === 'posted').length,
        replyRate: R30.length
          ? Math.round((posted30 / R30.length) * 100)
          : null,
        latest: kstYmd(latest),
        total: R.length,
        igUnanswered,
        series: M.slice(-14).map((m) => ({
          date: m.date.toISOString().slice(0, 10),
          visitorReviews:
            (m.metrics as Record<string, number>).visitorReviews ?? null,
          blogReviews:
            (m.metrics as Record<string, number>).blogReviews ?? null,
        })),
      };
    });
    const R7 = reviews.filter((r) => at(r) >= d7);
    const C7 = comments.filter((c) => c.writtenAt >= d7);
    const R30 = reviews.filter((r) => at(r) >= d30);
    const S30 = R30.map((r) => reviewSentiment(r).s);
    const hqAccts = [...accts.values()]
      .filter((a) => !a.storeIds.length)
      .map((a) => a.id);
    return {
      settings,
      lastSync: lastJob
        ? {
            at: lastJob.finishedAt,
            status: lastJob.status,
            error: lastJob.error,
          }
        : null,
      kpi: {
        new7: {
          nv: R7.length,
          ig: C7.filter((c) => c.channel === 'ig').length,
          th: C7.filter((c) => c.channel === 'th').length,
        },
        todo:
          R30.filter((r) => TODO.includes(r.replyStatus)).length +
          comments.filter((c) => TODO.includes(c.replyStatus)).length,
        noDraft: R30.filter((r) => r.replyStatus === 'none').length,
        drafts: reviews.filter(
          (r) => r.replyStatus === 'drafting' && r.replyBody,
        ).length,
        waiting: reviews.filter((r) => r.replyStatus === 'pending').length,
        queued: reviews.filter((r) => r.replyStatus === 'approved').length,
        posted30: R30.filter((r) => r.replyStatus === 'posted').length,
        total30: R30.length,
        pos30: S30.filter((x) => x === 'pos').length,
        neg30: S30.filter((x) => x === 'neg').length,
        hqUnanswered: comments.filter(
          (c) => TODO.includes(c.replyStatus) && hqAccts.includes(c.accountId),
        ).length,
      },
      stores: per,
    };
  }

  /** 새 리뷰 증가 추이: 주(월~일) · 월 · 해 단위 */
  async growth(unit: 'week' | 'month' | 'year', storeId?: string) {
    const rows = await this.prisma.review.findMany({
      where: { source: 'naver_place', ...(storeId ? { storeId } : {}) },
      select: { storeId: true, body: true, writtenAt: true, firstSeenAt: true },
    });
    const key = (ymd: string) =>
      unit === 'week'
        ? weekStart(ymd)
        : unit === 'month'
          ? ymd.slice(0, 7)
          : ymd.slice(0, 4);
    const out: Record<
      string,
      Record<string, { text: number; short: number }>
    > = {};
    for (const r of rows) {
      const k = key(kstDate(r.writtenAt ?? r.firstSeenAt));
      const o = ((out[r.storeId] ??= {})[k] ??= { text: 0, short: 0 });
      // 글이 거의 없는 리뷰는 키워드 · 별점 리뷰로 센다
      if (r.body.replace(/\s/g, '').length >= 10) o.text++;
      else o.short++;
    }
    return { unit, byStore: out };
  }

  // ───────── 수신함

  private async rejected(ids: string[]) {
    if (!ids.length) return new Map<string, Approval>();
    const L = await this.prisma.approval.findMany({
      where: {
        refId: { in: ids },
        kind: { in: ['review.reply', 'comment.reply'] },
      },
      orderBy: { createdAt: 'desc' },
    });
    const m = new Map<string, Approval>();
    for (const a of L) if (a.refId && !m.has(a.refId)) m.set(a.refId, a);
    return m;
  }

  private reviewItem(
    r: Review,
    note: string | null,
    auto?: MktSettings,
  ): InboxItem {
    const s = reviewSentiment(r);
    const at =
      (r.replyStatus === 'none' || r.replyStatus === 'drafting') &&
      this.reviewAutoOk(r, reviewTargetOf(auto?.reviewTarget))
        ? reviewAutoAt(r, Date.now(), auto?.nvAuto?.[r.storeId])
        : null;
    return {
      id: `r:${r.id}`,
      ch: 'nv',
      storeId: r.storeId,
      author: r.author,
      rating: r.rating,
      body: r.body,
      at: (r.writtenAt ?? r.firstSeenAt).toISOString(),
      url: null,
      replyBody: r.replyBody,
      replyStatus: r.replyStatus,
      repliedAt: r.repliedAt?.toISOString() ?? null,
      sent: s.s,
      pos: s.pos,
      neg: s.neg,
      needsHq: false,
      note,
      ai: r.aiSent,
      aiNote: r.aiNote,
      autoAt: at != null ? new Date(at).toISOString() : null,
    };
  }

  private commentItem(
    c: Comment,
    storeId: string | null,
    note: string | null,
    auto?: MktSettings,
  ): InboxItem {
    const s = sentiment(c.body);
    // 자동 답글 예정 시각: 켠 채널 · 켠 뒤 달린 댓글 · 대상에 들고, 가져온 지 30일 안일 때
    const at = autoReplyAt(c.firstSeenAt);
    const since = auto?.snsAuto?.[c.channel === 'th' ? 'th' : 'ig'];
    const autoAt =
      auto &&
      since &&
      c.writtenAt.getTime() >= Date.parse(since) &&
      this.commentAutoOk(c, commentTargetOf(auto.commentTarget)) &&
      (c.replyStatus === 'none' || c.replyStatus === 'drafting') &&
      Date.now() - c.firstSeenAt.getTime() - AUTO_REPLY_DELAY <= AUTO_REPLY_LATE
        ? new Date(at).toISOString()
        : null;
    return {
      id: `c:${c.id}`,
      ch: c.channel === 'th' ? 'th' : 'ig',
      storeId,
      author: c.author,
      rating: null,
      body: c.body,
      at: c.writtenAt.toISOString(),
      url: c.url,
      replyBody: c.replyBody,
      replyStatus: c.replyStatus,
      repliedAt: c.repliedAt?.toISOString() ?? null,
      sent: s.s,
      pos: s.pos,
      neg: s.neg,
      needsHq: c.needsHq,
      note,
      ai: null,
      aiNote: null,
      autoAt,
    };
  }

  async inbox(q: InboxQueryDto) {
    const ch = q.ch ?? 'all';
    const f = q.f ?? 'todo';
    const limit = q.limit ?? 200;
    const statusIn =
      f === 'todo'
        ? TODO
        : f === 'ok'
          ? ['pending', 'approved']
          : f === 'done'
            ? ['posted']
            : undefined;
    const accts = await this.storeOfAccount();
    const auto = await this.settings();
    const [allRev, comments] = await Promise.all([
      ch === 'all' || ch === 'nv'
        ? this.prisma.review.findMany({
            where: {
              ...(q.storeId
                ? { storeId: q.storeId }
                : await notClosedStoreId(this.prisma)),
              ...(statusIn ? { replyStatus: { in: statusIn } } : {}),
            },
            // 게시됨은 답글 단 순서로 (방금 올린 답글이 옛 리뷰 사이에 묻히지 않게)
            orderBy:
              f === 'done'
                ? [
                    { repliedAt: { sort: 'desc', nulls: 'last' } },
                    { writtenAt: 'desc' },
                  ]
                : [{ writtenAt: 'desc' }, { firstSeenAt: 'desc' }],
            take: limit,
          })
        : [],
      ch === 'all' || ch === 'ig' || ch === 'th'
        ? this.prisma.comment.findMany({
            where: {
              ...(ch === 'all' ? {} : { channel: ch }),
              ...(statusIn ? { replyStatus: { in: statusIn } } : {}),
              ...(q.storeId
                ? {
                    accountId: {
                      in: [...accts.values()]
                        .filter((a) => a.storeIds.includes(q.storeId!))
                        .map((a) => a.id),
                    },
                  }
                : {}),
            },
            orderBy:
              f === 'done'
                ? [
                    { repliedAt: { sort: 'desc', nulls: 'last' } },
                    { writtenAt: 'desc' },
                  ]
                : { writtenAt: 'desc' },
            take: limit,
          })
        : [],
    ]);
    // 붙여넣기로 넣은 옛 줄(h:) 중 네이버 번호로 같은 리뷰가 따로 있는 것은 숨긴다 (답글은 진짜 줄에서)
    const twins = await this.twinsOf(allRev);
    const reviews = allRev.filter((r) => !twins.has(r.id));
    const appr = await this.rejected([
      ...reviews.map((r) => r.id),
      ...comments.map((c) => c.id),
    ]);
    const note = (id: string) => {
      const a = appr.get(id);
      return a?.status === 'REJECTED'
        ? `반려: ${a.reason ?? ''}`
        : a?.status === 'FAILED'
          ? `실패: ${a.error ?? ''}`
          : null;
    };
    // 반려 · 실패된 요청인데 아직 '승인 대기'로 남은 것(예전 데이터)은 다시 쓸 수 있게 '등록 실패'로 보여 준다
    const st = <T extends { id: string; replyStatus: string }>(row: T): T => {
      const a = appr.get(row.id);
      return row.replyStatus === 'pending' &&
        (a?.status === 'REJECTED' || a?.status === 'FAILED')
        ? { ...row, replyStatus: 'failed' }
        : row;
    };
    let items = [
      ...reviews.map((r) => this.reviewItem(st(r), note(r.id), auto)),
      ...comments.map((c) =>
        this.commentItem(
          st(c),
          accts.get(c.accountId)?.storeIds[0] ?? null,
          note(c.id),
          auto,
        ),
      ),
    ];
    const manual = await this.manualPosted(
      items.filter((x) => x.replyStatus === 'posted').map((x) => x.id),
    );
    items = items.map((x) => (manual.has(x.id) ? { ...x, manual: true } : x));
    const linked = await this.nvLinked();
    if (linked)
      items = items.map((x) =>
        x.ch === 'nv' && x.storeId
          ? { ...x, nvLinked: linked.has(x.storeId) }
          : x,
      );
    if (q.sent) items = items.filter((x) => x.sent === q.sent);
    const key = (x: InboxItem) =>
      f === 'done' ? (x.repliedAt ?? '') : (x.at ?? '');
    return items.sort((a, b) => key(b).localeCompare(key(a))).slice(0, limit);
  }

  private parseId(id: string) {
    const [k, v] = [id.slice(0, 2), id.slice(2)];
    if ((k !== 'r:' && k !== 'c:') || !v)
      throw new BadRequestException('잘못된 항목이에요.');
    return {
      kind: k === 'r:' ? ('review' as const) : ('comment' as const),
      id: v,
    };
  }

  private async load(id: string) {
    const p = this.parseId(id);
    if (p.kind === 'review') {
      const r = await this.prisma.review.findUnique({ where: { id: p.id } });
      if (!r) throw new NotFoundException('리뷰를 찾을 수 없어요.');
      return { ...p, row: r };
    }
    const c = await this.prisma.comment.findUnique({ where: { id: p.id } });
    if (!c) throw new NotFoundException('댓글을 찾을 수 없어요.');
    return { ...p, row: c };
  }

  private async setReply(
    kind: 'review' | 'comment',
    id: string,
    data: Prisma.ReviewUpdateInput & Prisma.CommentUpdateInput,
  ) {
    return kind === 'review'
      ? this.prisma.review.update({ where: { id }, data })
      : this.prisma.comment.update({ where: { id }, data });
  }

  /** AI 답글 초안: 매장 말투대로 Claude 가 쓰고 초안으로 저장한다 (올리지는 않음, 승인 요청은 사람이) */
  async draftReply(actor: AuthUser | null, id: string) {
    const x = await this.load(id);
    if (x.row.replyStatus === 'posted')
      throw new BadRequestException('이미 게시된 답글이에요.');
    if (x.row.replyStatus === 'pending')
      throw new BadRequestException('승인 대기 중이에요. 승인함에서 고치세요.');
    let ch: DraftChannel = 'nv';
    let storeId: string | null = null;
    if (x.kind === 'review') storeId = (x.row as Review).storeId;
    else {
      const c = x.row as Comment;
      ch = c.channel === 'th' ? 'th' : 'ig';
      const a = await this.prisma.socialAccount.findUnique({
        where: { id: c.accountId },
        select: { storeIds: true },
      });
      storeId = a?.storeIds[0] ?? null;
    }
    const store = storeId
      ? await this.prisma.store.findUnique({
          where: { id: storeId },
          select: { name: true },
        })
      : null;
    // 같은 매장에 최근 단 답글 (표현이 겹치지 않게)
    const recent =
      x.kind === 'review' && storeId
        ? (
            await this.prisma.review.findMany({
              where: { storeId, replyBody: { not: null }, NOT: { id: x.id } },
              orderBy: { firstSeenAt: 'desc' },
              take: 5,
              select: { replyBody: true },
            })
          )
            .map((r) => (r.replyBody ?? '').slice(0, 200))
            .filter(Boolean)
        : [];
    const { tone } = await this.settings();
    const row = x.row as Review & Comment;
    const r = await this.ai.run({
      task: x.kind === 'review' ? 'review.reply-draft' : 'comment.reply-draft',
      instructions: draftInstructions(ch),
      input: draftPromptInput({
        ch,
        storeName: store ? `안성깍두기 ${store.name}` : '안성깍두기',
        tone,
        author: row.author ?? null,
        rating: x.kind === 'review' ? row.rating : null,
        body: row.body,
        visitCount: x.kind === 'review' ? row.visitCount : null,
        visitTags: x.kind === 'review' ? row.visitTags : [],
        recent,
      }),
      maxOutputTokens: 700,
      refType: x.kind === 'review' ? 'Review' : 'Comment',
      refId: x.id,
      userId: actor?.id,
    });
    const body = cleanDraft(r.text, ch);
    if (!body)
      throw new BadRequestException(
        'AI 초안이 너무 짧게 나왔어요. 다시 눌러 주세요.',
      );
    await this.setReply(x.kind, x.id, {
      replyBody: body,
      replyStatus: 'drafting',
    });
    await this.audit.log({
      actor,
      action: `${x.kind}.reply.ai-draft`,
      target: x.kind,
      targetId: x.id,
    });
    return { body };
  }

  /** 답글 초안 저장 */
  async saveReply(actor: AuthUser, id: string, body: string) {
    const x = await this.load(id);
    if (x.row.replyStatus === 'posted')
      throw new BadRequestException('이미 게시된 답글이에요.');
    if (x.row.replyStatus === 'pending')
      throw new BadRequestException('승인 대기 중이에요. 승인함에서 고치세요.');
    await this.setReply(x.kind, x.id, {
      replyBody: body.trim() || null,
      replyStatus: body.trim() ? 'drafting' : 'none',
    });
    await this.audit.log({
      actor,
      action: `${x.kind}.reply.draft`,
      target: x.kind,
      targetId: x.id,
    });
    return { ok: true };
  }

  /** 답글 승인 요청 → 승인함. 승인되면 네이버는 등록 작업, 인스타 · 스레드는 Meta API 로 바로 단다 */
  async requestApproval(actor: AuthUser, id: string, body?: string) {
    const x = await this.load(id);
    const text = (body ?? x.row.replyBody ?? '').trim();
    if (!text) throw new BadRequestException('답글을 먼저 써 주세요.');
    if (x.row.replyStatus === 'posted' || x.row.replyStatus === 'pending') {
      // 승인함에서 반려됐거나 자동 등록에 실패한 요청이면 다시 올릴 수 있다
      // (실패 뒤 '직접 등록함'으로 게시됨이 됐지만 실제로는 안 올라간 경우 포함)
      const last = (await this.rejected([x.id])).get(x.id);
      if (last?.status !== 'REJECTED' && last?.status !== 'FAILED')
        throw new BadRequestException(
          x.row.replyStatus === 'posted'
            ? '이미 게시된 답글이에요.'
            : '이미 승인 대기 중이에요.',
        );
    }
    const isRev = x.kind === 'review';
    const storeId = isRev ? (x.row as Review).storeId : undefined;
    const store = storeId
      ? await this.prisma.store.findUnique({
          where: { id: storeId },
          select: { name: true },
        })
      : null;
    await this.setReply(x.kind, x.id, {
      replyBody: text,
      replyStatus: 'pending',
    });
    const ch = isRev ? 'nv' : (x.row as Comment).channel === 'th' ? 'th' : 'ig';
    const a = await this.approvals.request({
      kind: isRev ? 'review.reply' : 'comment.reply',
      title: `${store?.name ? `${store.name} ` : ''}${CH_KO[ch]} 답글`,
      payload: {
        id: x.id,
        body: text,
        original: x.row.body.slice(0, 500),
        author: x.row.author ?? '',
      },
      refType: isRev ? 'Review' : 'Comment',
      refId: x.id,
      storeId,
      requestedBy: actor.id,
    });
    return { approvalId: a.id };
  }

  /** 본사가 네이버 · 인스타에 직접 붙여넣었을 때 */
  async markPosted(actor: AuthUser, id: string) {
    const x = await this.load(id);
    await this.setReply(x.kind, x.id, {
      replyStatus: 'posted',
      repliedAt: new Date(),
    });
    await this.audit.log({
      actor,
      action: `${x.kind}.reply.posted`,
      target: x.kind,
      targetId: x.id,
    });
    return { ok: true };
  }

  /** 붙여넣기로 넣은 옛 리뷰(h:) → 네이버 번호로 따로 들어온 같은 리뷰 (매장 · 작성자 · 본문 앞부분이 같음) */
  private async twinsOf(L: Review[]) {
    const old = L.filter((r) => r.externalId.startsWith('h:'));
    const out = new Map<string, Review>();
    if (!old.length) return out;
    const cand = await this.prisma.review.findMany({
      where: {
        source: 'naver_place',
        storeId: { in: [...new Set(old.map((r) => r.storeId))] },
        author: { in: [...new Set(old.map((r) => r.author ?? ''))] },
        NOT: { externalId: { startsWith: 'h:' } },
      },
    });
    const key = (r: { storeId: string; author: string | null; body: string }) =>
      `${r.storeId}|${r.author ?? ''}|${bodyKey(r.body)}`;
    const by = new Map(cand.map((r) => [key(r), r]));
    for (const r of old) {
      const t = by.get(key(r));
      if (t) out.set(r.id, t);
    }
    return out;
  }

  /** 올리기 기록: 맥미니 작업 · 바로 올린 기록 (최근 20개) */
  async attempts(id: string) {
    const x = await this.load(id);
    const isRev = x.kind === 'review';
    const jobs = await this.prisma.job.findMany({
      where: isRev
        ? {
            kind: 'naver.review-reply',
            params: { path: ['reviewId'], equals: x.id },
          }
        : {
            kind: 'instagram.comment-reply',
            params: { path: ['commentId'], equals: x.id },
          },
      orderBy: { createdAt: 'desc' },
      take: 20,
    });
    const logs = await this.prisma.auditLog.findMany({
      where: {
        targetId: x.id,
        action: {
          in: [
            `${x.kind}.reply.now`,
            `${x.kind}.reply.auto`,
            `${x.kind}.reply.posted`,
            `${x.kind}.reply.unposted`,
          ],
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 20,
      select: { action: true, createdAt: true, diff: true, userId: true },
    });
    const how: Record<string, string> = {
      now: '바로 올리기',
      auto: '자동 답글',
      posted: '직접 등록함',
      unposted: '직접 등록 취소',
    };
    const L = [
      ...jobs.map((j) => {
        const res = (j.result ?? {}) as { already?: boolean; skipped?: string };
        return {
          at: (j.finishedAt ?? j.startedAt ?? j.createdAt).toISOString(),
          what: '맥미니 등록',
          state:
            j.status === 'DONE'
              ? res.skipped
                ? '건너뜀'
                : res.already
                  ? '이미 답글 있음'
                  : '성공'
              : j.status === 'FAILED'
                ? '실패'
                : '진행 중',
          reason:
            j.status === 'FAILED'
              ? (j.error ?? '')
              : res.skipped
                ? String(res.skipped)
                : null,
        };
      }),
      ...logs.map((a) => ({
        at: a.createdAt.toISOString(),
        what: how[a.action.split('.').pop() ?? ''] ?? a.action,
        state: '요청',
        reason: null as string | null,
      })),
    ];
    return L.sort((a, b) => b.at.localeCompare(a.at)).slice(0, 30);
  }

  /** '직접 등록함'으로 게시됨이 된 것 (화면 id r:… · c:…). 마지막 기록이 직접 등록함인 것만 */
  private async manualPosted(ids: string[]) {
    const raw = ids.map((i) => i.slice(2));
    if (!raw.length) return new Set<string>();
    const L = await this.prisma.auditLog.findMany({
      where: {
        targetId: { in: raw },
        action: {
          in: [
            'review.reply.posted',
            'comment.reply.posted',
            'review.reply.unposted',
            'comment.reply.unposted',
            'review.reply.now',
            'comment.reply.now',
          ],
        },
      },
      orderBy: { createdAt: 'asc' },
      select: { target: true, targetId: true, action: true },
    });
    const last = new Map<string, string>();
    for (const a of L)
      last.set(`${a.target === 'review' ? 'r' : 'c'}:${a.targetId}`, a.action);
    return new Set(
      [...last].filter(([, a]) => a.endsWith('.reply.posted')).map(([k]) => k),
    );
  }

  /** '직접 등록함' 되돌리기: 사람이 게시됨으로 바꾼 것만, 답글이 있으면 초안으로 */
  async unmarkPosted(actor: AuthUser, id: string) {
    const x = await this.load(id);
    if (x.row.replyStatus !== 'posted')
      throw new BadRequestException('게시됨이 아니에요.');
    const key = `${x.kind === 'review' ? 'r' : 'c'}:${x.id}`;
    if (!(await this.manualPosted([key])).has(key))
      throw new BadRequestException(
        '직접 등록함으로 바꾼 것만 되돌릴 수 있어요.',
      );
    await this.setReply(x.kind, x.id, {
      replyStatus: x.row.replyBody?.trim() ? 'drafting' : 'none',
      repliedAt: null,
    });
    await this.audit.log({
      actor,
      action: `${x.kind}.reply.unposted`,
      target: x.kind,
      targetId: x.id,
    });
    return { ok: true };
  }

  /**
   * 즉시 올리기 (승인 없이): 네이버 리뷰는 맥미니 수집기가 스마트플레이스에 등록하고,
   * 인스타 · 스레드 댓글은 공식 토큰으로 바로(없으면 맥미니). 실패하면 '등록 실패'로 남아 다시 누를 수 있다
   */
  async postNow(actor: AuthUser, id: string, body?: string) {
    const x = await this.load(id);
    const text = (body ?? x.row.replyBody ?? '').trim();
    if (!text) throw new BadRequestException('답글을 먼저 써 주세요.');
    if (x.kind === 'review' && text.length < 15)
      throw new BadRequestException('네이버 답글은 15자 이상이어야 해요.');
    const st = x.row.replyStatus;
    if (st === 'posted')
      throw new BadRequestException('이미 게시된 답글이에요.');
    if (st === 'approved')
      throw new BadRequestException(
        '이미 올리는 중이에요. 잠시 뒤 확인해 주세요.',
      );
    const now = Date.now();
    let r: unknown;
    if (x.kind === 'review') {
      const rv = x.row as Review;
      const linked = await this.nvLinked();
      if (linked && !linked.has(rv.storeId))
        throw new BadRequestException(NV_NOT_LINKED);
      const twin = (await this.twinsOf([rv])).get(rv.id);
      if (twin)
        throw new BadRequestException(
          twin.replyStatus === 'posted'
            ? '예전에 붙여넣기로 넣은 중복 리뷰예요. 같은 리뷰에 네이버 답글이 이미 있어요.'
            : '예전에 붙여넣기로 넣은 중복 리뷰예요. 같은 리뷰의 다른 줄에서 올려 주세요.',
        );
      await this.prisma.review.update({
        where: { id: rv.id },
        data: { replyBody: text, replyStatus: 'approved' },
      });
      const j = await this.jobs.enqueue(
        'naver.review-reply',
        {
          reviewId: rv.id,
          storeId: rv.storeId,
          externalId: rv.externalId,
          body: text,
        },
        { dedupeKey: `naver.review-reply:${rv.id}:now:${now}`, maxAttempts: 2 },
      );
      r = { queued: j.id };
    } else {
      try {
        r = await this.postCommentReply(x.id, text, `now:${now}`);
      } catch (e) {
        await this.setReply('comment', x.id, {
          replyBody: text,
          replyStatus: 'failed',
        });
        throw new BadRequestException(
          `올리지 못했어요: ${(e as Error).message}`,
        );
      }
    }
    await this.audit.log({
      actor,
      action: `${x.kind}.reply.now`,
      target: x.kind,
      targetId: x.id,
      diff: { body: text, ...(r as object) },
    });
    return r;
  }

  private async execReviewReply(a: Approval) {
    const p = a.payload as { id: string; body: string };
    const r = await this.prisma.review.findUnique({ where: { id: p.id } });
    if (!r) throw new Error('리뷰가 지워졌어요.');
    const linked = await this.nvLinked();
    if (linked && !linked.has(r.storeId)) throw new Error(NV_NOT_LINKED);
    const { autoPost } = await this.settings();
    await this.prisma.review.update({
      where: { id: r.id },
      data: { replyBody: p.body, replyStatus: 'approved' },
    });
    // 스마트플레이스 등록은 맥미니 수집기가 맡는다. 실패하면 '등록 실패'가 되고 본사가 직접 붙여넣을 수 있다
    if (autoPost) {
      const j = await this.jobs.enqueue(
        'naver.review-reply',
        {
          reviewId: r.id,
          storeId: r.storeId,
          externalId: r.externalId,
          body: p.body,
        },
        {
          dedupeKey: `naver.review-reply:${r.id}:${a.id}`,
          approvalId: a.id,
          maxAttempts: 2,
        },
      );
      return { queued: j.id };
    }
    return { queued: null };
  }

  private async execCommentReply(a: Approval) {
    const p = a.payload as { id: string; body: string };
    return this.postCommentReply(p.id, p.body, a.id, a.id);
  }

  /** 인스타 · 스레드 댓글에 답글 달기 (승인 · 자동 답글 공용). key 는 맥미니 작업 중복 방지용 */
  private async postCommentReply(
    commentId: string,
    body: string,
    key: string,
    approvalId?: string,
  ) {
    const p = { id: commentId, body };
    const c = await this.prisma.comment.findUnique({ where: { id: p.id } });
    if (!c) throw new Error('댓글이 지워졌어요.');
    // 댓글이 달린 계정(아이디)의 토큰으로 단다: 매장마다 토큰이 따로일 수 있다
    const acc = await this.prisma.socialAccount.findUnique({
      where: { id: c.accountId },
      select: { handle: true },
    });
    if (!acc) throw new Error('댓글이 달린 계정 정보가 없어요.');
    const ext =
      c.channel === 'th'
        ? await this.meta.replyThreads(acc.handle, c.externalId, p.body)
        : await this.meta.replyInstagram(acc.handle, c.externalId, p.body);
    // 그 계정의 인스타 공식 토큰이 없으면 맥미니 수집기가 로그인해 둔 계정으로 단다 (2026-12-16 결정)
    if (!ext && c.channel === 'ig') {
      await this.prisma.comment.update({
        where: { id: c.id },
        data: { replyBody: p.body, replyStatus: 'approved' },
      });
      const j = await this.jobs.enqueue(
        'instagram.comment-reply',
        { commentId: c.id, body: p.body },
        {
          dedupeKey: `instagram.comment-reply:${c.id}:${key}`,
          ...(approvalId ? { approvalId } : {}),
          maxAttempts: 2,
        },
      );
      return { posted: false, queued: j.id };
    }
    await this.prisma.comment.update({
      where: { id: c.id },
      data: ext
        ? { replyBody: p.body, replyStatus: 'posted', repliedAt: new Date() }
        : { replyBody: p.body, replyStatus: 'approved' },
    });
    return { posted: !!ext, externalId: ext };
  }

  // ───────── 가져오기 · 지표

  /** 리뷰 붙여넣기 · 기존 시트에서 옮기기. 같은 리뷰(네이버 id, 없으면 작성자 + 날짜 + 본문)는 건너뛴다 */
  async importReviews(actor: AuthUser, d: ImportReviewsDto) {
    const s = await this.prisma.store.findUnique({
      where: { id: d.storeId },
      select: { id: true },
    });
    if (!s) throw new NotFoundException('매장을 찾을 수 없어요.');
    // 수집기가 네이버 ID 로 이미 넣은 리뷰도 작성자 · 본문이 같으면 같은 리뷰로 본다
    const norm = (a: string | null | undefined, b: string) =>
      `${(a ?? '').trim()}|${b.replace(/\s+/g, ' ').trim()}`;
    const seen = new Set(
      (
        await this.prisma.review.findMany({
          where: { storeId: d.storeId, source: 'naver_place' },
          select: { author: true, body: true },
        })
      ).map((x) => norm(x.author, x.body)),
    );
    let added = 0;
    for (const r of d.rows) {
      if (seen.has(norm(r.author, r.body))) continue;
      seen.add(norm(r.author, r.body));
      const externalId =
        r.externalId?.trim() ||
        `h:${createHash('sha256')
          .update(
            `${d.storeId}|${r.author ?? ''}|${(r.writtenAt ?? '').slice(0, 10)}|${r.body.trim()}`,
          )
          .digest('hex')
          .slice(0, 24)}`;
      const exists = await this.prisma.review.findUnique({
        where: { source_externalId: { source: 'naver_place', externalId } },
      });
      if (exists) continue;
      await this.prisma.review.create({
        data: {
          storeId: d.storeId,
          source: 'naver_place',
          externalId,
          author: r.author?.trim() || null,
          rating: r.rating ?? null,
          body: r.body.trim(),
          writtenAt: r.writtenAt ? new Date(r.writtenAt) : null,
          visitedAt: r.visitedAt
            ? new Date(`${r.visitedAt.slice(0, 10)}T00:00:00Z`)
            : null,
          replyBody: r.replyBody?.trim() || null,
          replyStatus: r.replyBody?.trim() ? 'posted' : 'none',
        },
      });
      added++;
    }
    await this.audit.log({
      actor,
      action: 'review.import',
      diff: { storeId: d.storeId, added, total: d.rows.length },
    });
    return { added, skipped: d.rows.length - added };
  }

  async saveMetric(actor: AuthUser, d: MetricDto) {
    if (!d.storeId && !d.accountId)
      throw new BadRequestException('매장이나 계정을 골라 주세요.');
    const nums = Object.fromEntries(
      Object.entries(d.metrics).filter(
        ([, v]) => typeof v === 'number' && Number.isFinite(v),
      ),
    );
    const date = new Date(`${d.date}T00:00:00Z`);
    const where = {
      accountId: d.accountId ?? null,
      storeId: d.storeId ?? null,
      date,
    };
    const cur = await this.prisma.socialMetricDaily.findFirst({ where });
    const metrics = {
      ...((cur?.metrics as Record<string, number>) ?? {}),
      ...nums,
    };
    if (cur)
      await this.prisma.socialMetricDaily.update({
        where: { id: cur.id },
        data: { metrics },
      });
    else
      await this.prisma.socialMetricDaily.create({
        data: { ...where, metrics },
      });
    await this.audit.log({
      actor,
      action: 'metric.save',
      diff: { ...d },
    });
    return { ok: true };
  }

  async metrics(from: string, to: string) {
    const rows = await this.prisma.socialMetricDaily.findMany({
      where: {
        date: {
          gte: new Date(`${from}T00:00:00Z`),
          lte: new Date(`${to}T00:00:00Z`),
        },
      },
      orderBy: { date: 'asc' },
    });
    return rows.map((r) => ({
      date: r.date.toISOString().slice(0, 10),
      storeId: r.storeId,
      accountId: r.accountId,
      metrics: r.metrics,
    }));
  }

  // ───────── SNS 계정

  accounts() {
    return this.prisma.socialAccount.findMany({
      orderBy: [{ platform: 'asc' }, { name: 'asc' }],
    });
  }

  async saveAccount(actor: AuthUser, d: SocialAccountDto, id?: string) {
    const data = {
      platform: d.platform,
      handle: d.handle.trim().replace(/^@/, ''),
      name: d.name.trim(),
      storeIds: d.storeIds ?? [],
      active: d.active ?? true,
    };
    const a = id
      ? await this.prisma.socialAccount.update({ where: { id }, data })
      : await this.prisma.socialAccount.upsert({
          where: {
            platform_handle: { platform: data.platform, handle: data.handle },
          },
          create: data,
          update: data,
        });
    await this.audit.log({
      actor,
      action: 'social.account.save',
      target: 'SocialAccount',
      targetId: a.id,
    });
    return a;
  }

  // ───────── 인스타 위치 태그

  /** 이 인스타 계정의 위치 설정과, 연결된 페이스북 페이지에서 자동으로 쓸 장소 */
  async igLocation(handle: string) {
    const h = handle.trim().replace(/^@/, '').toLowerCase();
    const [acc, conn] = await Promise.all([
      this.prisma.socialAccount.findUnique({
        where: { platform_handle: { platform: 'instagram', handle: h } },
        select: { location: true },
      }),
      this.meta.igFor(h).catch(() => null),
    ]);
    return {
      handle: h,
      setting: (acc?.location as IgLocationSetting | null) ?? null,
      auto: conn?.page ?? null,
      hasToken: !!conn,
    };
  }

  /** 위치 설정 저장: place(페이지 주소 · ID)를 넣으면 그 장소, off 면 안 붙임, 둘 다 없으면 자동 */
  async saveIgLocation(
    actor: AuthUser,
    d: { handle: string; place?: string; off?: boolean; storeId?: string },
  ) {
    const h = d.handle.trim().replace(/^@/, '').toLowerCase();
    if (!h) throw new BadRequestException('인스타 아이디가 없어요');
    let setting: IgLocationSetting | null = null;
    if (d.off) setting = { off: true };
    else if (d.place?.trim()) {
      try {
        setting = { place: await this.meta.findPlace(d.place) };
      } catch (e) {
        throw new BadRequestException((e as Error).message);
      }
    }
    const location = setting
      ? (setting as Prisma.InputJsonValue)
      : Prisma.DbNull;
    const a = await this.prisma.socialAccount.upsert({
      where: { platform_handle: { platform: 'instagram', handle: h } },
      create: {
        platform: 'instagram',
        handle: h,
        name: `@${h}`,
        storeIds: d.storeId && d.storeId !== 'hq' ? [d.storeId] : [],
        location,
      },
      update: { location },
    });
    await this.audit.log({
      actor,
      action: 'social.account.location',
      target: 'SocialAccount',
      targetId: a.id,
      diff: { handle: h, setting } as Prisma.InputJsonValue,
    });
    return this.igLocation(h);
  }

  async removeAccount(actor: AuthUser, id: string) {
    await this.prisma.socialAccount.delete({ where: { id } }).catch(() => {
      throw new NotFoundException('계정을 찾을 수 없어요.');
    });
    await this.audit.log({
      actor,
      action: 'social.account.delete',
      target: 'SocialAccount',
      targetId: id,
    });
  }
}

/** 리뷰 본문 비교용: 공백을 빼고 앞 40자 */
function bodyKey(b: string) {
  return b.replace(/\s+/g, '').slice(0, 40);
}

/** 붙여넣기로 넣은 옛 줄(h:) 중 네이버 번호로 같은 리뷰가 따로 있는 것의 id */
export function dupOldIds(
  L: {
    id: string;
    storeId: string;
    externalId: string;
    author: string | null;
    body: string;
  }[],
) {
  const key = (r: (typeof L)[number]) =>
    `${r.storeId}|${r.author ?? ''}|${bodyKey(r.body)}`;
  const real = new Set(
    L.filter((r) => !r.externalId.startsWith('h:')).map(key),
  );
  return new Set(
    L.filter((r) => r.externalId.startsWith('h:') && real.has(key(r))).map(
      (r) => r.id,
    ),
  );
}
