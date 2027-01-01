import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { kakaoChannelIdOf, placeIdOf } from '@the-besir/shared';
import { decryptField } from '../common/crypto';
import { kstDate } from '../common/kst';
import { JobsService } from '../jobs/jobs.service';
import { NotificationsService } from '../notifications/notifications.service';
import type { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { FatalJobError } from '../jobs/job-worker';
import { JetteService, jetteViaServer } from '../jette/jette.service';
import { PosService, posViaServer } from '../pos/pos.service';
import { RoutinesService } from '../routines/routines.service';
import { asksHq } from '../mkt/sns-rules';
import {
  minutesSince,
  nextStreak,
  numbersOnly,
  Streak,
  STREAK_ALERT,
} from './collector-rules';
import { fromCollector, type OpenubJobParams } from '../geo/openub-rules';
import { OpenubDirect, type OpenubCompParams } from '../geo/openub-direct';
import {
  NEAR_RADIUS,
  nearFromOpenub,
  type ObCompBuilding,
} from '../comp/comp-rules';
import { COLLECTOR_KINDS, type CollectorKind } from './collector.dto';

type Workers = Record<
  string,
  { at: string; version?: string; profiles?: string[] }
>;
const WORKERS = 'collector.workers';
/** 오픈업 예비 조회(로그인 없이 서버가 직접)를 맡은 작업의 worker 이름 */
const OPENUB_DIRECT_WORKER = 'server-openub-direct';
const OPENUB_DIRECT_KINDS = ['openub.area', 'openub.comp'];
/** 경쟁점은 건물 270곳까지 묻는다. 이보다 오래 걸리면 리스 정리가 실패로 둔다 */
const OPENUB_DIRECT_LEASE_MS = 15 * 60_000;
/** 계정 화면 '맥미니에서 로그인'이 다루는 계정 종류 → 작업 · 프로필 */
const LOGIN = {
  naver_place: { job: 'naver.login', prefix: 'naver', label: '네이버' },
  instagram: { job: 'instagram.login', prefix: 'instagram', label: '인스타' },
} as const;
export type LoginKind = keyof typeof LOGIN;
/** 계정 화면 '로그인 확인' (로그인은 하지 않고 살아 있는지만) */
const CHECK_JOB = 'naver.session-check';
const LOGIN_JOBS: string[] = [
  ...Object.values(LOGIN).map((x) => x.job),
  CHECK_JOB,
  'naver.bizes',
];
const kindOfLoginJob = (job: string) =>
  (Object.keys(LOGIN) as LoginKind[]).find((k) => LOGIN[k].job === job);
const ALERTED = 'collector.alerted';
/** 수집기가 작업 중 사람에게 묻는 것 (오픈업 인증번호) */
const askKey = (jobId: string) => `collector.ask.${jobId}`;
/** POS 매장별 연속 실패 (오케이포스 · 키움 로그인이 막혔을 때 알리려고) */
const streakKey = (storeId: string) => `collector.streak.pos.${storeId}`;
type AskState = { question: string; at: string; answer: string | null };
/** 로그인 중 만난 추가 인증 (네이버 자동입력 방지 문자 · 휴대폰 승인): 본사 화면에 띄우고 답을 받는다 */
const challengeKey = (jobId: string) => `collector.challenge.${jobId}`;
type ChallengeType = 'approve' | 'code' | 'captcha';
type ChallengeState = {
  type: ChallengeType;
  image: string | null;
  message: string | null;
  at: string;
  expiresAt: string;
  answer: string | null;
};
/** 수집기가 답을 기다리는 시간 (the-besir-collector relayCaptcha 4분) */
const CHALLENGE_MS = 4 * 60_000;
/** 이만큼 연락이 없으면 본사에 알린다 */
const DOWN_MIN = 60;

interface ReviewIn {
  externalId?: string;
  author?: string | null;
  rating?: number | null;
  body?: string;
  visitedAt?: string | null;
  writtenAt?: string | null;
  reply?: string | null;
  /** 네이버에 사장님 답글을 단 시각 (ISO, 날짜만 알면 그날 0시). 예전 수집기는 없음 */
  replyAt?: string | null;
  visitCount?: number | null;
  visitTags?: string[] | null;
  origin?: string | null;
}

/**
 * 맥미니 수집기(the-besir-collector) 창구. 공식 API 가 없어 브라우저로 봐야 하는 일(네이버 플레이스 · 카카오 채널)을
 * 루틴이 작업 대기열에 넣고, 수집기가 가져가 처리한 결과를 여기서 받아 저장한다. 규격: the-besir-collector/docs/CONTRACT.md
 */
@Injectable()
export class CollectorService {
  private readonly logger = new Logger(CollectorService.name);

  constructor(
    routines: RoutinesService,
    private readonly prisma: PrismaService,
    private readonly jobs: JobsService,
    private readonly notifications: NotificationsService,
    private readonly pos: PosService,
    private readonly jette: JetteService,
    private readonly openubDirect: OpenubDirect,
  ) {
    routines.define({
      key: 'collector.stats',
      label: '네이버 리뷰 수 · 카카오 친구 수 (맥미니)',
      desc: '30분마다 매장별 네이버 플레이스 리뷰 수 · 평점과 카카오톡 채널 친구 수를 맥미니 수집기에 맡긴다',
      schedule: '*/30 8-23 * * *',
      run: (c) => this.enqueueStats(c.slot),
    });
    routines.define({
      key: 'collector.reviews',
      label: '네이버 리뷰 가져오기 (맥미니)',
      desc: '1시간마다 매장별 새 네이버 리뷰를 맥미니 수집기에 맡긴다 (자동 답글 주기와 같게, 2026-12-30). 새 리뷰는 AI 댓글 관리 수신함으로 간다',
      schedule: '0 * * * *',
      run: (c) => this.enqueueReviews(c.slot),
    });
    routines.define({
      key: 'collector.igComments',
      label: '인스타 댓글 가져오기 (맥미니)',
      desc: '공식 토큰이 없을 때, 맥미니에 로그인해 둔 인스타 계정의 최근 게시물 댓글을 1시간마다 가져와 수신함에 넣는다 (자동 답글 주기와 같게, 2026-12-30)',
      schedule: '0 * * * *',
      run: (c) => this.enqueueIgComments(c.slot),
    });
    routines.define({
      key: 'collector.openub',
      label: '오픈업 로그인 유지 (맥미니)',
      // 오픈업 로그인 토큰은 하루를 못 버틴다(12-16 17:35 쓴 뒤 다음 날 09:00 에 이미 풀림). 2시간마다 새로 받아 둔다
      desc: '2시간마다 맥미니가 오픈업을 열어 로그인 토큰을 새로 받는다. 풀려 있으면 연동 화면에 "로그인이 풀렸어요"로 표시한다 (알림은 보내지 않음, 오픈업 계정은 모든 브랜드 공용)',
      schedule: '10 */2 * * *',
      run: (c) => this.enqueueOpenubKeepalive(c.slot),
    });
    routines.define({
      key: 'collector.watch',
      label: '맥미니 수집기 확인',
      desc: `수집기가 ${DOWN_MIN}분 넘게 연락이 없으면 본사 관리자에게 알린다`,
      schedule: '*/15 * * * *',
      run: () => this.watch(),
    });
  }

  private get on() {
    return (process.env.COLLECTOR_TOKEN ?? '').length >= 24;
  }

  // ───────── 수집기가 부르는 곳

  async lease(worker: string, kinds: CollectorKind[], max = 5) {
    const out: {
      id: string;
      kind: string;
      params: unknown;
      attempts: number;
    }[] = [];
    // POS_VIA=server 면 POS 작업은 서버 처리기가 맡는다
    if (posViaServer()) kinds = kinds.filter((k) => !k.startsWith('pos.'));
    // JETTE_VIA=server 면 제때도 서버 처리기가 맡는다
    if (jetteViaServer()) kinds = kinds.filter((k) => k !== 'jette.orders');
    for (let i = 0; i < max; i++) {
      const j = await this.jobs.lease(worker, kinds);
      if (!j) break;
      let params = j.params;
      if (j.kind === 'naver.review-reply') {
        const extra = await this.replyParams(
          (j.params ?? {}) as Record<string, string>,
        );
        if ('skip' in extra) {
          await this.jobs.complete(worker, j.id, { skipped: extra.skip });
          i--;
          continue;
        }
        params = { ...(j.params as object), ...extra };
      }
      if (j.kind === 'instagram.comment-reply') {
        const extra = await this.igReplyParams(
          (j.params ?? {}) as Record<string, string>,
        );
        if ('skip' in extra) {
          await this.jobs.complete(worker, j.id, { skipped: extra.skip });
          i--;
          continue;
        }
        params = { ...(j.params as object), ...extra };
      }
      if (j.kind.startsWith('pos.') || j.kind === 'jette.orders') {
        // POS · 제때 계정도 비밀번호는 넘겨줄 때만 붙인다
        try {
          params =
            j.kind === 'jette.orders'
              ? await this.jette.collectorParams(j.params)
              : await this.pos.collectorParams(
                  (j.params ?? {}) as Record<string, unknown>,
                );
        } catch (e) {
          await this.jobs.fail(
            worker,
            j.id,
            (e as Error).message,
            !(e instanceof FatalJobError),
          );
          i--;
          continue;
        }
      }
      if (j.kind === 'openub.login') {
        // 이름 · 휴대폰 번호는 작업에 남기지 않고 넘겨줄 때만 붙인다
        const a = await this.prisma.externalAccount.findUnique({
          where: { kind_scope: { kind: 'openub', scope: 'hq' } },
        });
        const name = (a?.config as { name?: string } | null)?.name;
        if (!a?.username || !name) {
          await this.jobs.fail(
            worker,
            j.id,
            '오픈업 이름 · 휴대폰 번호가 저장돼 있지 않아요',
            false,
          );
          i--;
          continue;
        }
        params = { ...(j.params as object), name, phone: a.username };
      }
      // 로그인 작업에만 비밀번호를 붙인다. 로그인 확인(session-check) · 연동 확인(bizes)은 LOGIN_JOBS(상태 보기용)에 있지만
      // 로그인 종류가 없어서, 예전엔 여기서 계정을 찾다 500 이 나 맥미니가 작업을 못 받았다 (2027-01-01)
      const lk = kindOfLoginJob(j.kind);
      if (lk) {
        // 비밀번호는 작업에 저장하지 않고, 넘겨줄 때만 붙인다
        const cred = await this.loginCred(
          lk,
          String((j.params as { scope?: string })?.scope ?? ''),
        );
        if (!cred && !(j.params as { manual?: boolean })?.manual) {
          await this.jobs.fail(
            worker,
            j.id,
            '아이디 · 비밀번호가 저장돼 있지 않아요',
            false,
          );
          i--;
          continue;
        }
        params = { ...(j.params as object), ...(cred ?? {}) };
      }
      out.push({
        id: j.id,
        kind: j.kind,
        params,
        attempts: j.attempts,
      });
    }
    return out;
  }

  /**
   * 답글 등록 작업에 수집기가 쓸 정보를 붙인다 (대기열에 먼저 들어가 있던 작업도 이때 채워진다).
   * 이미 등록됐거나 지워진 리뷰는 넘기지 않는다
   */
  private async replyParams(
    p: Record<string, string>,
  ): Promise<Record<string, string | null> | { skip: string }> {
    const r = await this.prisma.review.findUnique({
      where: { id: p.reviewId },
    });
    if (!r) return { skip: '리뷰가 지워졌어요' };
    if (r.replyStatus === 'posted') return { skip: '이미 등록됐어요' };
    const st = await this.prisma.store.findUnique({
      where: { id: r.storeId },
      select: { name: true, links: true },
    });
    if (!st) return { skip: '매장이 없어요' };
    const placeId = placeIdOf({
      name: st.name,
      links: st.links as Record<string, string> | null,
    });
    if (!placeId) return { skip: '매장 플레이스 주소가 없어요' };
    return {
      placeId,
      profile: await this.smartplaceProfile(r.storeId),
      author: r.author,
      original: r.body.slice(0, 300),
      writtenAt: r.writtenAt ? kstDate(r.writtenAt) : null,
      body: p.body ?? r.replyBody ?? '',
    };
  }

  /**
   * 이 매장 스마트플레이스에 들어갈 로그인 프로필: 늘 개발사 네이버 계정 하나(naver/hq).
   * 2027-01-01 결정: 매장마다 사장님 계정으로 로그인하면 네이버가 보호조치를 걸어서, 개발사 계정을
   * 매장 플레이스의 주인 · 관리자로 초대받고 플레이스 아이디로 매장을 구분한다. 예전 매장 계정은 쓰지 않는다
   */
  async smartplaceProfile(_storeId: string) {
    return Promise.resolve('naver/hq');
  }

  /** 개발사 계정 '플레이스 연동 확인': 맥미니가 스마트플레이스 업체 목록을 읽어 온다 */
  async requestBizes() {
    if (!this.on)
      throw new BadRequestException('맥미니 수집기가 아직 연결되지 않았어요.');
    if (!(await this.alive()))
      throw new BadRequestException(
        '맥미니 수집기가 꺼져 있어요. 맥미니를 확인해 주세요.',
      );
    const cur = await this.prisma.job.findFirst({
      where: {
        kind: 'naver.bizes',
        status: { in: ['QUEUED', 'LEASED', 'RUNNING'] },
      },
    });
    if (cur) return { jobId: cur.id };
    const j = await this.jobs.enqueue(
      'naver.bizes',
      { scope: 'hq', profile: 'naver/hq' },
      { maxAttempts: 1, priority: 0 },
    );
    return { jobId: j.id };
  }

  /** 매장마다 플레이스 아이디 · 개발사 계정이 관리하는지 (마지막 '플레이스 연동 확인' 기준) */
  async bizStatus() {
    const [saved, stores, job] = await Promise.all([
      this.prisma.setting.findUnique({ where: { key: 'naver.bizes' } }),
      this.openStores(),
      this.prisma.job.findFirst({
        where: { kind: 'naver.bizes' },
        orderBy: { createdAt: 'desc' },
        select: { id: true, status: true, error: true, finishedAt: true },
      }),
    ]);
    const v = (saved?.value ?? null) as {
      at: string;
      bizes: { placeId: string; bizId: string; name: string }[];
    } | null;
    const has = new Set((v?.bizes ?? []).map((b) => b.placeId));
    return {
      at: v?.at ?? null,
      bizes: v?.bizes ?? [],
      last: job,
      stores: stores.map((s) => {
        const placeId = placeIdOf(s);
        return {
          storeId: s.id,
          placeId,
          managed: !placeId || !v ? null : has.has(placeId),
        };
      }),
    };
  }

  // ───────── 맥미니에서 네이버 로그인 (계정 화면 버튼)

  private async loginCred(kind: LoginKind, scope: string) {
    const a = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind, scope } },
    });
    const password = decryptField(a?.secret);
    if (!a?.username || !password) return null;
    return { username: a.username, password };
  }

  /** 계정 화면 '맥미니에서 로그인': 저장된 네이버 계정으로 맥미니 브라우저에 로그인시킨다 */
  async requestLogin(
    scope: string,
    kind: LoginKind = 'naver_place',
    manual = false,
  ) {
    const L = LOGIN[kind];
    if (!this.on)
      throw new BadRequestException('맥미니 수집기가 아직 연결되지 않았어요.');
    if (!(await this.alive()))
      throw new BadRequestException(
        '맥미니 수집기가 꺼져 있어요. 맥미니를 확인해 주세요.',
      );
    if (scope !== 'hq') {
      const st = await this.prisma.store.findUnique({ where: { id: scope } });
      if (!st) throw new BadRequestException('매장을 찾지 못했어요.');
    }
    if (!manual && !(await this.loginCred(kind, scope)))
      throw new BadRequestException(
        `${L.label} 아이디와 비밀번호를 먼저 저장해 주세요.`,
      );
    // 이미 진행 중인 로그인이 있으면 그걸 이어서 본다
    const cur = await this.prisma.job.findFirst({
      where: {
        kind: L.job,
        status: { in: ['QUEUED', 'LEASED', 'RUNNING'] },
        params: { path: ['scope'], equals: scope },
      },
    });
    if (cur) return { jobId: cur.id };
    const j = await this.jobs.enqueue(
      L.job,
      { scope, profile: `${L.prefix}/${scope}`, manual },
      { maxAttempts: 1, priority: 0 },
    );
    return { jobId: j.id };
  }

  /** 계정 화면 '로그인 확인': 맥미니 브라우저에 그 계정 네이버 로그인이 살아 있는지 본다 (아이디 입력 없음) */
  async requestCheck(scope: string) {
    if (!this.on)
      throw new BadRequestException('맥미니 수집기가 아직 연결되지 않았어요.');
    if (!(await this.alive()))
      throw new BadRequestException(
        '맥미니 수집기가 꺼져 있어요. 맥미니를 확인해 주세요.',
      );
    const cur = await this.prisma.job.findFirst({
      where: {
        kind: { in: [CHECK_JOB, LOGIN.naver_place.job] },
        status: { in: ['QUEUED', 'LEASED', 'RUNNING'] },
        params: { path: ['scope'], equals: scope },
      },
    });
    if (cur) return { jobId: cur.id };
    const j = await this.jobs.enqueue(
      CHECK_JOB,
      { scope, profile: `naver/${scope}` },
      { maxAttempts: 1, priority: 0 },
    );
    return { jobId: j.id };
  }

  // ───────── 오픈업 로그인 (휴대폰 인증번호: 본사 화면에서 넣으면 맥미니가 받아 로그인)

  /** 수집기가 작업 중 사람에게 물을 것을 남긴다 */
  async ask(worker: string, id: string, question: string) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    if (!j || j.worker !== worker)
      throw new NotFoundException('맡은 작업이 아니에요.');
    const value = { question, at: new Date().toISOString(), answer: null };
    await this.prisma.setting.upsert({
      where: { key: askKey(id) },
      create: { key: askKey(id), value },
      update: { value },
    });
    return { ok: true };
  }

  /** 수집기가 사람이 넣은 답을 받아 간다 (한 번 주면 지운다) */
  async answer(worker: string, id: string) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    if (!j || j.worker !== worker)
      throw new NotFoundException('맡은 작업이 아니에요.');
    const s = await this.prisma.setting.findUnique({
      where: { key: askKey(id) },
    });
    const v = (s?.value ?? null) as AskState | null;
    if (!v?.answer) return { answer: null };
    await this.prisma.setting.deleteMany({ where: { key: askKey(id) } });
    return { answer: v.answer };
  }

  /** 본사 화면 [오픈업 로그인]: 맥미니가 오픈업에 휴대폰 번호로 로그인을 시작한다 (인증번호가 휴대폰으로 간다) */
  async openubLogin() {
    if (!this.on)
      throw new BadRequestException('맥미니 수집기가 아직 연결되지 않았어요.');
    if (!(await this.alive()))
      throw new BadRequestException(
        '맥미니 수집기가 꺼져 있어요. 맥미니를 확인해 주세요.',
      );
    const a = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: 'openub', scope: 'hq' } },
    });
    if (!a?.username || !(a.config as { name?: string } | null)?.name)
      throw new BadRequestException(
        '연동 화면에서 오픈업 이름 · 휴대폰 번호를 먼저 넣어 주세요.',
      );
    const cur = await this.prisma.job.findFirst({
      where: {
        kind: 'openub.login',
        status: { in: ['QUEUED', 'LEASED', 'RUNNING'] },
      },
    });
    if (cur) return { jobId: cur.id };
    const j = await this.jobs.enqueue(
      'openub.login',
      {},
      { maxAttempts: 1, priority: 0 },
    );
    return { jobId: j.id };
  }

  /** 오픈업 로그인 진행: 인증번호를 기다리면 question 이 온다 */
  async openubLoginStatus(jobId: string) {
    const j = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!j || j.kind !== 'openub.login')
      throw new NotFoundException('로그인 요청을 찾지 못했어요.');
    const s = await this.prisma.setting.findUnique({
      where: { key: askKey(jobId) },
    });
    const v = (s?.value ?? null) as AskState | null;
    return {
      status: j.status,
      error: j.error,
      waitingCode: !!v && !v.answer,
      question: v && !v.answer ? v.question : null,
    };
  }

  /** 본사 화면에서 넣은 인증번호를 맥미니에 전한다 */
  async openubCode(jobId: string, code: string) {
    const c = code.replace(/\D/g, '');
    if (c.length < 4)
      throw new BadRequestException('인증번호를 숫자로 넣어 주세요.');
    const s = await this.prisma.setting.findUnique({
      where: { key: askKey(jobId) },
    });
    const v = (s?.value ?? null) as AskState | null;
    if (!v)
      throw new BadRequestException('지금은 인증번호를 기다리고 있지 않아요.');
    await this.prisma.setting.update({
      where: { key: askKey(jobId) },
      data: { value: { ...v, answer: c } },
    });
    return { ok: true };
  }

  /** 로그인 진행 상황 (계정 화면이 몇 초마다 묻는다). 추가 인증을 기다리면 challenge 가 온다 */
  async loginStatus(jobId: string) {
    const j = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!j || !LOGIN_JOBS.includes(j.kind))
      throw new NotFoundException('로그인 요청을 찾지 못했어요.');
    const v = await this.challengeOf(jobId);
    const live =
      v && !v.answer && ['LEASED', 'RUNNING'].includes(j.status) ? v : null;
    return {
      status: j.status,
      error: j.error,
      result: j.result,
      challenge: live
        ? {
            type: live.type,
            image: live.image,
            message: live.message,
            expiresAt: live.expiresAt,
          }
        : null,
      /** 답을 넣었고 맥미니가 받아 확인하는 중 */
      answered: !!v?.answer,
    };
  }

  // ───────── 추가 인증 중계 (라이트와 같은 규격: 수집기 CONTRACT.md 'jobs/:id/challenge')

  private async challengeOf(jobId: string) {
    const s = await this.prisma.setting.findUnique({
      where: { key: challengeKey(jobId) },
    });
    return (s?.value ?? null) as ChallengeState | null;
  }

  /** 수집기: 로그인 중 만난 추가 인증을 본사 화면에 띄운다 */
  async postChallenge(
    worker: string,
    id: string,
    c: { type: ChallengeType; image?: string; message?: string },
  ) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    if (!j || j.worker !== worker)
      throw new NotFoundException('맡은 작업이 아니에요.');
    const now = Date.now();
    const value: ChallengeState = {
      type: c.type,
      image: c.image?.startsWith('data:image/') ? c.image : null,
      message: c.message ?? null,
      at: new Date(now).toISOString(),
      expiresAt: new Date(now + CHALLENGE_MS).toISOString(),
      answer: null,
    };
    await this.prisma.setting.upsert({
      where: { key: challengeKey(id) },
      create: { key: challengeKey(id), value },
      update: { value },
    });
    return { ok: true, expiresAt: value.expiresAt };
  }

  /** 수집기: 본사 화면에서 넣은 답 (아직이면 null, 작업이 끝났거나 시간이 지났으면 canceled) */
  async challengeAnswer(id: string) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    const v = await this.challengeOf(id);
    const running = !!j && ['LEASED', 'RUNNING'].includes(j.status);
    const expired = !!v && Date.parse(v.expiresAt) < Date.now();
    if (!running || !v || expired) {
      if (v && (expired || !running))
        await this.prisma.setting.deleteMany({
          where: { key: challengeKey(id) },
        });
      return { answer: null, canceled: !running || expired };
    }
    if (!v.answer) return { answer: null, canceled: false };
    // 한 번 주면 지운다 (틀리면 수집기가 새 문제를 다시 올린다)
    await this.prisma.setting.deleteMany({ where: { key: challengeKey(id) } });
    return { answer: v.answer, canceled: false };
  }

  /** 본사 계정 화면: 보안 확인 답을 맥미니에 전한다 */
  async answerChallenge(jobId: string, answer: string) {
    const j = await this.prisma.job.findUnique({ where: { id: jobId } });
    if (!j || !LOGIN_JOBS.includes(j.kind))
      throw new NotFoundException('로그인 요청을 찾지 못했어요.');
    const v = await this.challengeOf(jobId);
    if (!v || v.type === 'approve' || !['LEASED', 'RUNNING'].includes(j.status))
      throw new BadRequestException('지금은 보안 확인을 기다리고 있지 않아요.');
    if (Date.parse(v.expiresAt) < Date.now())
      throw new BadRequestException(
        '보안 확인 시간이 지났어요. 맥미니에서 로그인을 다시 눌러 주세요.',
      );
    const a = answer.trim();
    if (!a) throw new BadRequestException('답을 넣어 주세요.');
    await this.prisma.setting.update({
      where: { key: challengeKey(jobId) },
      data: { value: { ...v, answer: a } },
    });
    return { ok: true };
  }

  /** 본사 계정 화면: 맥미니에 로그인돼 있는 프로필 (살아 있는 수집기 기준) */
  async profiles() {
    const s = await this.prisma.setting.findUnique({ where: { key: WORKERS } });
    const all = (s?.value ?? {}) as unknown as Workers;
    const alive = Object.values(all).filter(
      (w) => (minutesSince(w.at) ?? Infinity) <= DOWN_MIN,
    );
    return {
      alive: alive.length > 0,
      profiles: [...new Set(alive.flatMap((w) => w.profiles ?? []))],
    };
  }

  async done(worker: string, id: string, result: Record<string, unknown>) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    if (!j || j.worker !== worker)
      throw new NotFoundException('맡은 작업이 아니에요.');
    await this.prisma.setting.deleteMany({
      where: { key: { in: [askKey(id), challengeKey(id)] } },
    });
    try {
      const saved = await this.apply(
        j.kind as CollectorKind,
        (j.params ?? {}) as Record<string, string | null | undefined>,
        result,
      );
      await this.jobs.complete(worker, id, {
        ...saved,
      });
      await this.trackStreak(j, true).catch(() => undefined);
      return { ok: true, ...saved };
    } catch (e) {
      await this.jobs.fail(
        worker,
        id,
        `결과 저장 실패: ${(e as Error).message}`,
        false,
      );
      throw e;
    }
  }

  async fail(
    worker: string,
    id: string,
    error: string,
    retry: boolean,
    needsLogin: boolean,
  ) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    if (!j || j.worker !== worker)
      throw new NotFoundException('맡은 작업이 아니에요.');
    // 오픈업 로그인이 풀려 맥미니가 못 찾으면 서버가 로그인 없이 바로 이어서 찾는다
    if (needsLogin && OPENUB_DIRECT_KINDS.includes(j.kind)) {
      await this.prisma.job.update({
        where: { id },
        data: {
          status: 'RUNNING',
          worker: OPENUB_DIRECT_WORKER,
          leaseUntil: new Date(Date.now() + 4 * OPENUB_DIRECT_LEASE_MS),
        },
      });
      void this.runOpenubDirect(id);
    } else
      await this.jobs.fail(
        worker,
        id,
        error.slice(0, 1000),
        retry && !needsLogin,
      );
    // 답글 등록 중 로그인이 풀렸으면 그 계정을 '만료'로
    // (작업에 저장된 params 에는 프로필이 없어 매장으로 다시 고른다)
    const sid = (j.params as { storeId?: string })?.storeId;
    const prof =
      j.kind === 'naver.review-reply' && needsLogin && sid
        ? /^naver\/(.+)$/.exec(await this.smartplaceProfile(sid))
        : null;
    if (prof)
      await this.prisma.externalAccount.updateMany({
        where: { kind: 'naver_place', scope: prof[1] },
        data: {
          status: 'expired',
          message: '맥미니 로그인이 풀렸어요',
          checkedAt: new Date(),
        },
      });
    if (j.kind === 'jette.orders' && needsLogin)
      await this.jette.collectorLoginFailed(error);
    if (j.kind.startsWith('pos.') && needsLogin)
      await this.pos.collectorLoginFailed(
        (j.params ?? {}) as Record<string, unknown>,
        `POS 로그인 실패: ${error.slice(0, 150)}`,
      );
    if (
      j.kind === 'openub.login' ||
      (j.kind.startsWith('openub.') && needsLogin)
    )
      await this.prisma.externalAccount.updateMany({
        where: { kind: 'openub', scope: 'hq' },
        data: {
          status: j.kind === 'openub.login' ? 'login_failed' : 'expired',
          message: `${j.kind === 'openub.login' ? '로그인 실패' : '로그인이 풀렸어요'}: ${error.slice(0, 150)}`,
          checkedAt: new Date(),
        },
      });
    await this.prisma.setting.deleteMany({
      where: { key: { in: [askKey(id), challengeKey(id)] } },
    });
    const lk = kindOfLoginJob(j.kind);
    if (lk && (j.params as { scope?: string })?.scope)
      await this.prisma.externalAccount.updateMany({
        where: {
          kind: lk,
          scope: (j.params as { scope: string }).scope,
        },
        data: {
          status: 'login_failed',
          message: `맥미니 로그인 실패: ${error.slice(0, 150)}`,
          checkedAt: new Date(),
        },
      });
    // 답글 등록을 더 이어 갈 수 없으면 리뷰를 '실패'로 두고 알린다 (본사가 직접 붙여넣을 수 있게)
    const p = (j.params ?? {}) as Record<string, string>;
    if (
      j.kind === 'naver.review-reply' &&
      p.reviewId &&
      (!retry || needsLogin || j.attempts >= j.maxAttempts)
    ) {
      await this.prisma.review.updateMany({
        where: { id: p.reviewId, replyStatus: { not: 'posted' } },
        data: { replyStatus: 'failed' },
      });
      if (!needsLogin)
        await this.notifications.notifyHqAdmins({
          kind: 'review.reply.failed',
          title: '네이버 리뷰 답글을 등록하지 못했어요',
          body: `${error.slice(0, 200)} · 답글 관리에서 고쳐 다시 올릴 수 있어요`,
          link: '/mkt?tab=reply',
        });
    }
    if (
      j.kind === 'instagram.comment-reply' &&
      p.commentId &&
      (!retry || needsLogin || j.attempts >= j.maxAttempts)
    ) {
      await this.prisma.comment.updateMany({
        where: { id: p.commentId, replyStatus: { not: 'posted' } },
        data: { replyStatus: 'failed' },
      });
      if (!needsLogin)
        await this.notifications.notifyHqAdmins({
          kind: 'comment.reply.failed',
          title: '인스타 댓글 답글을 달지 못했어요',
          body: `${error.slice(0, 200)} · 리뷰 · 댓글 화면에서 직접 달아 주세요`,
          link: '/mkt?tab=reply',
        });
    }
    await this.trackStreak(j, false, error).catch(() => undefined);
    // 오픈업 로그인이 풀려도 알림은 보내지 않는다 (서버가 로그인 없이 이어서 찾고, 상태는 연동 화면에 남는다)
    if (needsLogin && !j.kind.startsWith('openub.'))
      await this.notifications.notifyHqAdmins({
        kind: 'collector.login',
        title: '맥미니 수집기: 다시 로그인이 필요해요',
        body: `${j.kind} · ${error.slice(0, 200)}`,
        link: '/mkt/acct',
      });
    return { ok: true };
  }

  /**
   * POS 작업이 매장별로 연달아 실패하면 운영사에 한 번 알리고, 다시 되면 한 번 더 알린다.
   * 사이트가 자동 접속을 막아 로그인 화면이 안 뜨는 일처럼 '다시 로그인'으로 잡히지 않는 실패도 놓치지 않게.
   */
  private async trackStreak(
    j: { kind: string; params: unknown },
    ok: boolean,
    error?: string,
  ) {
    const storeId = (j.params as { storeId?: string } | null)?.storeId;
    if (!j.kind.startsWith('pos.') || !storeId) return;
    const key = streakKey(storeId);
    const row = await this.prisma.setting.findUnique({ where: { key } });
    if (ok && !row) return;
    const { next, alert } = nextStreak(
      row?.value as Streak | undefined,
      ok,
      error,
    );
    if (next)
      await this.prisma.setting.upsert({
        where: { key },
        create: { key, value: next },
        update: { value: next },
      });
    else await this.prisma.setting.deleteMany({ where: { key } });
    if (!alert) return;
    const store = await this.prisma.store.findUnique({
      where: { id: storeId },
      select: { name: true, posVendor: true },
    });
    const pos = store?.posVendor === 'kiwoom' ? '키움포스' : '오케이포스';
    const name = store?.name ?? storeId;
    await this.notifications.notifyOperators(
      alert === 'fail'
        ? {
            kind: 'collector.pos.streak',
            title: `${name} ${pos} 로그인이 계속 실패해요`,
            body: `맥미니 수집기가 ${STREAK_ALERT}번 연달아 실패했어요. 그동안 이 매장 실시간 매출이 멈춰 있어요. 마지막 오류: ${(error ?? '').slice(0, 150)}`,
            link: '/routines',
          }
        : {
            kind: 'collector.pos.recovered',
            title: `${name} ${pos} 수집이 다시 돼요`,
            body: '맥미니 수집기가 다시 로그인해 실시간 매출을 받아 오고 있어요.',
            link: '/routines',
          },
    );
  }

  async heartbeat(worker: string, version?: string, profiles?: string[]) {
    const s = await this.prisma.setting.findUnique({ where: { key: WORKERS } });
    const all: Workers = {
      ...((s?.value ?? {}) as unknown as Workers),
      [worker]: { at: new Date().toISOString(), version, profiles },
    };
    await this.prisma.setting.upsert({
      where: { key: WORKERS },
      create: { key: WORKERS, value: all },
      update: { value: all },
    });
    // 다시 살아나면 '끊김' 알림 상태를 푼다
    await this.prisma.setting.deleteMany({ where: { key: ALERTED } });
    // challenge: 추가 인증을 본사 화면으로 중계할 수 있다 (수집기가 맥미니 화면 대신 이 길을 쓴다)
    return { ok: true, kinds: COLLECTOR_KINDS, challenge: true };
  }

  /** 본사 화면용: 수집기 상태 */
  async status() {
    const s = await this.prisma.setting.findUnique({ where: { key: WORKERS } });
    const all = (s?.value ?? {}) as unknown as Workers;
    const [queued, failed] = await Promise.all([
      this.prisma.job.count({
        where: { kind: { in: [...COLLECTOR_KINDS] }, status: 'QUEUED' },
      }),
      this.prisma.job.count({
        where: {
          kind: { in: [...COLLECTOR_KINDS] },
          status: 'FAILED',
          finishedAt: { gte: new Date(Date.now() - 86_400_000) },
        },
      }),
    ]);
    return {
      configured: this.on,
      workers: Object.entries(all).map(([name, w]) => ({
        name,
        ...w,
        minutesAgo: minutesSince(w.at),
      })),
      queued,
      failed24h: failed,
    };
  }

  // ───────── 루틴

  /** 맥미니 수집기가 최근에 연락했는지 (오픈업 조회처럼 바로 맡길 때 확인) */
  /** 오픈업을 맥미니(로그인한 계정)로 찾을 수 있나: 맥미니가 켜져 있고 오픈업 로그인이 살아 있을 때만 */
  async openubViaCollector() {
    if (!this.on || !(await this.alive())) return false;
    const a = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: 'openub', scope: 'hq' } },
      select: { status: true },
    });
    return a?.status === 'connected';
  }

  /**
   * 오픈업 예비 조회: 맥미니 대신 서버가 로그인 없이 찾는 작업을 만든다. 화면은 맥미니 작업과 똑같이 jobId 로 묻는다.
   * 결과에는 anon: true 가 붙는다. 오픈업이 로그인 없이 주지 않은 칸은 화면에서 빈칸.
   */
  async startOpenubDirect(
    kind: 'openub.area' | 'openub.comp',
    params: Prisma.InputJsonValue,
  ) {
    const j = await this.prisma.job.create({
      data: {
        kind,
        params,
        priority: 0,
        maxAttempts: 1,
        attempts: 1,
        status: 'RUNNING',
        worker: OPENUB_DIRECT_WORKER,
        startedAt: new Date(),
        // 차례를 기다리는 동안 리스 정리에 걸리지 않게 넉넉히 (시작할 때 다시 15분으로)
        leaseUntil: new Date(Date.now() + 4 * OPENUB_DIRECT_LEASE_MS),
      },
    });
    void this.runOpenubDirect(j.id);
    return j;
  }

  /** 예비 조회는 종류별로 2개씩만 동시에 (전체 매장 찾기가 한꺼번에 와도 오픈업이 막지 않게) */
  private readonly directSlots: Record<string, number> = {};
  private readonly directWait: Record<string, (() => void)[]> = {};

  private async runOpenubDirect(id: string) {
    const j = await this.prisma.job.findUnique({ where: { id } });
    if (!j) return;
    const k = j.kind;
    if ((this.directSlots[k] ?? 0) >= 2)
      await new Promise<void>((res) => (this.directWait[k] ??= []).push(res));
    this.directSlots[k] = (this.directSlots[k] ?? 0) + 1;
    try {
      await this.prisma.job.updateMany({
        where: { id, worker: OPENUB_DIRECT_WORKER, status: 'RUNNING' },
        data: { leaseUntil: new Date(Date.now() + OPENUB_DIRECT_LEASE_MS) },
      });
      await this.runOpenubDirectNow(j);
    } finally {
      this.directSlots[k]--;
      this.directWait[k]?.shift()?.();
    }
  }

  private async runOpenubDirectNow(j: {
    id: string;
    kind: string;
    params: Prisma.JsonValue;
  }) {
    const id = j.id;
    const p = (j.params ?? {}) as Record<string, unknown>;
    const done = { worker: OPENUB_DIRECT_WORKER, status: 'RUNNING' as const };
    try {
      const raw =
        j.kind === 'openub.comp'
          ? await this.openubDirect.comp(p as unknown as OpenubCompParams)
          : await this.openubDirect.area(p as unknown as OpenubJobParams);
      const saved = await this.apply(
        j.kind as CollectorKind,
        p as Record<string, string | null | undefined>,
        raw,
      );
      await this.prisma.job.updateMany({
        where: { id, ...done },
        data: {
          status: 'DONE',
          result: { ...saved, anon: true },
          error: null,
          finishedAt: new Date(),
        },
      });
    } catch (e) {
      this.logger.warn(
        `오픈업 예비 조회 실패 ${j.kind}: ${(e as Error).message}`,
      );
      await this.prisma.job.updateMany({
        where: { id, ...done },
        data: {
          status: 'FAILED',
          error: (e as Error).message.slice(0, 1000),
          finishedAt: new Date(),
        },
      });
    }
  }

  async alive() {
    const s = await this.prisma.setting.findUnique({ where: { key: WORKERS } });
    const all = (s?.value ?? {}) as unknown as Workers;
    return Object.values(all).some(
      (w) => (minutesSince(w.at) ?? Infinity) < DOWN_MIN * 3,
    );
  }

  private async openStores() {
    const L = await this.prisma.store.findMany({
      where: { type: { not: 'PARTNER' }, status: { not: 'CLOSED' } },
      select: { id: true, name: true, links: true },
    });
    return L.map((s) => ({
      ...s,
      links: (s.links ?? {}) as Record<string, string>,
    }));
  }

  /** 수집기가 없거나 오래 끊겨 있으면 작업을 쌓지 않는다 (켜졌을 때 낡은 작업이 몰리지 않게) */
  async enqueueStats(slot: string) {
    if (!this.on) return { status: 'skipped', reason: 'COLLECTOR_TOKEN 없음' };
    if (!(await this.alive()))
      return { status: 'skipped', reason: '수집기 연락 없음' };
    let n = 0;
    const runAfter = new Date();
    for (const s of await this.openStores()) {
      const placeId = placeIdOf(s);
      if (placeId) {
        await this.jobs.enqueue(
          'naver.place-stats',
          { storeId: s.id, placeId },
          {
            dedupeKey: `naver.place-stats:${s.id}:${slot}`,
            maxAttempts: 2,
            runAfter,
          },
        );
        n++;
      }
      const ch = kakaoChannelIdOf(s.links.kakao);
      if (ch) {
        await this.jobs.enqueue(
          'kakao.channel-stats',
          { storeId: s.id, channelId: ch },
          {
            dedupeKey: `kakao.channel-stats:${s.id}:${slot}`,
            maxAttempts: 2,
            runAfter,
          },
        );
        n++;
      }
    }
    const hq = await this.prisma.socialAccount.findFirst({
      where: { platform: 'kakao_channel', storeIds: { isEmpty: true } },
    });
    if (hq) {
      await this.jobs.enqueue(
        'kakao.channel-stats',
        { storeId: null, accountId: hq.id, channelId: hq.handle },
        {
          dedupeKey: `kakao.channel-stats:hq:${slot}`,
          maxAttempts: 2,
          runAfter,
        },
      );
      n++;
    }
    return { queued: n };
  }

  // ───────── 인스타 (공식 토큰 없이 맥미니 브라우저로)

  /** 맥미니에 로그인해 둔 인스타 계정마다 댓글 가져오기를 맡긴다. 공식 토큰이 있는 계정은 그쪽(sns.collect)이 맡는다 */
  async enqueueIgComments(slot: string) {
    if (!this.on) return { status: 'skipped', reason: 'COLLECTOR_TOKEN 없음' };
    const { alive, profiles } = await this.profiles();
    if (!alive) return { status: 'skipped', reason: '수집기 꺼짐' };
    const accts = await this.prisma.externalAccount.findMany({
      where: { kind: 'instagram', username: { not: null } },
      select: { scope: true, username: true, oauth: true },
    });
    let n = 0;
    for (const a of accts) {
      if ((a.oauth as { accessToken?: string } | null)?.accessToken) continue;
      const profile = `instagram/${a.scope}`;
      // 로그인해 두지 않은 계정은 건너뛴다 (매번 '다시 로그인' 알림이 가지 않게)
      if (!profiles.includes(profile)) continue;
      await this.jobs.enqueue(
        'instagram.comments',
        { scope: a.scope, profile, handle: a.username },
        {
          dedupeKey: `instagram.comments:${a.scope}:${slot}`,
          maxAttempts: 2,
        },
      );
      n++;
    }
    return { enqueued: n };
  }

  /** 맥미니가 가져온 인스타 댓글을 수신함(Comment)에 넣는다 */
  private async saveIgComments(scope: string, r: Record<string, unknown>) {
    const handle = (typeof r.handle === 'string' ? r.handle : '')
      .replace(/^@/, '')
      .toLowerCase();
    if (!handle) return { added: 0 };
    const acc = await this.prisma.socialAccount.upsert({
      where: { platform_handle: { platform: 'instagram', handle } },
      create: {
        platform: 'instagram',
        handle,
        name: `@${handle}`,
        storeIds: scope === 'hq' ? [] : [scope],
      },
      update: {},
    });
    const L = (Array.isArray(r.comments) ? r.comments : []) as {
      id?: string;
      text?: string;
      username?: string;
      timestamp?: string;
      postCode?: string;
    }[];
    const rows = L.filter(
      (c) => c.id && c.text?.trim() && c.postCode && c.timestamp,
    ).slice(0, 500);
    const res = await this.prisma.comment.createMany({
      data: rows.map((c) => ({
        accountId: acc.id,
        channel: 'ig',
        postExternalId: c.postCode!,
        externalId: String(c.id),
        author: c.username ?? null,
        body: c.text!.trim(),
        writtenAt: new Date(c.timestamp!),
        url: `https://www.instagram.com/p/${c.postCode}/`,
        needsHq: asksHq(c.text ?? ''),
      })),
      skipDuplicates: true,
    });
    await this.prisma.externalAccount.updateMany({
      where: { kind: 'instagram', scope },
      data: {
        status: 'connected',
        message: `맥미니 수집 · 새 댓글 ${res.count}`,
        checkedAt: new Date(),
      },
    });
    return { added: res.count, seen: rows.length };
  }

  /** 인스타 답글 작업에 수집기가 쓸 정보를 붙인다 */
  private async igReplyParams(
    p: Record<string, string>,
  ): Promise<Record<string, string | null> | { skip: string }> {
    const c = await this.prisma.comment.findUnique({
      where: { id: p.commentId },
    });
    if (!c) return { skip: '댓글이 지워졌어요' };
    if (c.replyStatus === 'posted') return { skip: '이미 달았어요' };
    // 게시물 코드: 맥미니가 가져온 댓글은 postExternalId, 공식 API 로 가져온 댓글은 주소에서
    const code =
      /\/(?:p|reel)\/([^/?#]+)/.exec(c.url ?? '')?.[1] ??
      (/^[A-Za-z0-9_-]{5,20}$/.test(c.postExternalId) ? c.postExternalId : '');
    if (!code) return { skip: '게시물 주소를 몰라요' };
    const acc = await this.prisma.socialAccount.findUnique({
      where: { id: c.accountId },
    });
    const ext = acc
      ? await this.prisma.externalAccount.findFirst({
          where: {
            kind: 'instagram',
            username: { equals: acc.handle, mode: 'insensitive' },
          },
          select: { scope: true },
        })
      : null;
    return {
      postCode: code,
      author: c.author,
      original: c.body.slice(0, 300),
      profile: `instagram/${ext?.scope ?? 'hq'}`,
      body: p.body ?? c.replyBody ?? '',
    };
  }

  async enqueueOpenubKeepalive(slot: string) {
    if (!this.on) return { status: 'skipped', reason: 'COLLECTOR_TOKEN 없음' };
    if (!(await this.alive()))
      return { status: 'skipped', reason: '수집기 연락 없음' };
    await this.jobs.enqueue(
      'openub.keepalive',
      {},
      { dedupeKey: `openub.keepalive:${slot}`, maxAttempts: 1 },
    );
    return { queued: 1 };
  }

  /** deep: 지난 수집 날짜를 보지 않고 리뷰를 끝까지(더보기 최대 50번) 다시 읽는다. 고객 분석 방문 정보 채우기용 */
  async enqueueReviews(slot: string, deep = false) {
    if (!this.on) return { status: 'skipped', reason: 'COLLECTOR_TOKEN 없음' };
    if (!(await this.alive()))
      return { status: 'skipped', reason: '수집기 연락 없음' };
    let n = 0;
    for (const s of await this.openStores()) {
      const placeId = placeIdOf(s);
      if (!placeId) continue;
      const last = await this.prisma.review.findFirst({
        where: { storeId: s.id, source: 'naver_place' },
        orderBy: { writtenAt: 'desc' },
        select: { writtenAt: true },
      });
      await this.jobs.enqueue(
        'naver.reviews',
        {
          storeId: s.id,
          placeId,
          since: last?.writtenAt?.toISOString().slice(0, 10) ?? null,
          ...(deep ? { deep: true } : {}),
        },
        {
          dedupeKey: `naver.reviews:${s.id}:${deep ? 'deep:' : ''}${slot}`,
          maxAttempts: 2,
        },
      );
      n++;
    }
    return { queued: n };
  }

  async watch() {
    if (!this.on) return { status: 'skipped' };
    const s = await this.prisma.setting.findUnique({ where: { key: WORKERS } });
    const all = (s?.value ?? {}) as unknown as Workers;
    const ages = Object.values(all).map((w) => minutesSince(w.at) ?? Infinity);
    if (!ages.length)
      return {
        status: 'skipped',
        reason: '수집기가 아직 한 번도 연결되지 않음',
      };
    const min = Math.min(...ages);
    if (min < DOWN_MIN) return { ok: true, minutesAgo: min };
    const alerted = await this.prisma.setting.findUnique({
      where: { key: ALERTED },
    });
    if (!alerted) {
      // 맥미니는 운영사가 돌보는 기계라 운영사에만 알린다
      await this.notifications.notifyOperators({
        kind: 'collector.down',
        title: '맥미니 수집기가 멈췄어요',
        body: `${min}분째 연락이 없어요. 맥미니 전원 · 인터넷을 확인해 주세요. 그동안 POS 매출 · 네이버 리뷰 수 · 카카오 친구 수가 갱신되지 않아요.`,
        link: '/routines',
      });
      await this.prisma.setting.create({
        data: { key: ALERTED, value: { at: new Date().toISOString() } },
      });
    }
    return { status: 'partial', minutesAgo: min };
  }

  // ───────── 결과 저장

  private async apply(
    kind: CollectorKind,
    p: Record<string, string | null | undefined>,
    r: Record<string, unknown>,
  ) {
    if (kind === 'naver.place-stats') {
      const m = numbersOnly(r, ['visitorReviews', 'blogReviews', 'rating']);
      await this.metric({ storeId: p.storeId! }, m);
      return { saved: Object.keys(m) };
    }
    if (kind === 'kakao.channel-stats') {
      const m = numbersOnly(r, ['friends']);
      if (m.friends != null)
        await this.metric(
          p.storeId ? { storeId: p.storeId } : { accountId: p.accountId! },
          { kakaoFriends: m.friends },
        );
      return { saved: Object.keys(m) };
    }
    if (kind === 'jette.orders')
      return (await this.jette.saveCollected(p, r)) as unknown as Record<
        string,
        Prisma.InputJsonValue
      >;
    if (kind.startsWith('pos.'))
      return (await this.pos.saveCollected(kind, p, r)) as Record<
        string,
        Prisma.InputJsonValue
      >;
    if (kind === 'naver.reviews')
      return this.saveReviews(p.storeId!, (r.reviews ?? []) as ReviewIn[]);
    if (kind === 'instagram.comments') return this.saveIgComments(p.scope!, r);
    // 오픈업 원본을 화면 결과로 정리해 작업 결과로 남긴다 (DB 에 따로 저장하지 않음)
    if (kind === 'openub.keepalive' || kind === 'openub.login') {
      await this.prisma.externalAccount.updateMany({
        where: { kind: 'openub', scope: 'hq' },
        data: {
          status: 'connected',
          message: '맥미니 로그인됨',
          checkedAt: new Date(),
        },
      });
      return { loggedIn: true };
    }
    if (kind === 'openub.comp') return this.saveComp(p, r);
    if (kind === 'openub.area')
      return fromCollector(
        p as unknown as OpenubJobParams,
        r,
      ) as unknown as Record<string, Prisma.InputJsonValue>;
    if (kind === 'instagram.comment-reply') {
      await this.prisma.comment.update({
        where: { id: p.commentId! },
        data: {
          replyStatus: 'posted',
          repliedAt:
            typeof r.postedAt === 'string' ? new Date(r.postedAt) : new Date(),
        },
      });
      return { posted: p.commentId };
    }
    // 계정 연결 해제: 맥미니가 그 계정 브라우저 프로필을 지웠다
    if (kind === 'profile.delete') return { deleted: p.profile ?? null };
    // 개발사 계정이 관리하는 업체 목록 (계정 화면 '플레이스 연동 확인')
    if (kind === 'naver.bizes') {
      const bizes = (Array.isArray(r.bizes) ? r.bizes : [])
        .map((b: unknown) => b as Record<string, unknown>)
        .map((b) => ({
          placeId: typeof b.placeId === 'string' ? b.placeId : '',
          bizId: typeof b.bizId === 'string' ? b.bizId : '',
          name: typeof b.name === 'string' ? b.name.slice(0, 80) : '',
        }))
        .filter((b) => b.bizId)
        .slice(0, 500);
      const value = { at: new Date().toISOString(), bizes };
      await this.prisma.setting.upsert({
        where: { key: 'naver.bizes' },
        create: { key: 'naver.bizes', value },
        update: { value },
      });
      await this.prisma.externalAccount.updateMany({
        where: { kind: 'naver_place', scope: 'hq' },
        data: {
          status: 'connected',
          message: `맥미니 로그인됨 · 플레이스 ${bizes.length}곳 연동`,
          checkedAt: new Date(),
        },
      });
      return { bizes: bizes.length };
    }
    if (kind === CHECK_JOB) {
      const ok = r.loggedIn === true;
      const kept = r.session === 'kept';
      await this.prisma.externalAccount.updateMany({
        where: { kind: 'naver_place', scope: p.scope! },
        data: ok
          ? {
              status: 'connected',
              message: kept
                ? '맥미니 로그인 확인됨'
                : "맥미니 로그인 확인됨 · '로그인 상태 유지'가 꺼져 있어 맥미니를 다시 켜면 풀려요",
              checkedAt: new Date(),
            }
          : {
              status: 'expired',
              message:
                '맥미니 로그인이 풀렸어요. 맥미니 로그인을 다시 해 주세요',
              checkedAt: new Date(),
            },
      });
      return {
        loggedIn: ok,
        session: typeof r.session === 'string' ? r.session : 'none',
      };
    }
    const lk = kindOfLoginJob(kind);
    if (lk) {
      await this.prisma.externalAccount.updateMany({
        where: { kind: lk, scope: p.scope! },
        data: {
          status: 'connected',
          message: '맥미니 로그인됨',
          checkedAt: new Date(),
        },
      });
      // 개발사 계정에 로그인되면 관리 업체를 바로 읽어 온다 (매장마다 권한이 있는지 계정 화면에 보이게)
      if (lk === 'naver_place' && p.scope === 'hq')
        await this.jobs.enqueue(
          'naver.bizes',
          { scope: 'hq', profile: 'naver/hq' },
          {
            maxAttempts: 1,
            priority: 0,
            dedupeKey: `naver.bizes:login:${Date.now()}`,
          },
        );
      return { loggedIn: p.scope };
    }
    // naver.review-reply (already: 네이버에 이미 답글이 있어 새로 달지 않음)
    const id = p.reviewId!;
    await this.prisma.review.update({
      where: { id },
      data: {
        replyStatus: 'posted',
        repliedAt:
          typeof r.postedAt === 'string' ? new Date(r.postedAt) : new Date(),
        ...(typeof r.existing === 'string' && r.existing.trim()
          ? { replyBody: r.existing.trim() }
          : {}),
      },
    });
    return { posted: id, already: r.already === true };
  }

  /** 주변 경쟁점(openub.comp) 결과를 CompetitorScan 으로 저장하고 화면에 줄 모양으로 돌려준다 */
  private async saveComp(
    p: Record<string, unknown>,
    r: Record<string, unknown>,
  ) {
    const storeId = String(p.storeId);
    const radius = Number(p.radius) || NEAR_RADIUS;
    const places = nearFromOpenub(
      Number(p.lat),
      Number(p.lng),
      radius,
      (Array.isArray(r.buildings) ? r.buildings : []) as ObCompBuilding[],
    );
    const row = await this.prisma.competitorScan.create({
      data: {
        storeId,
        radius,
        scanned: Number(r.scanned) || 0,
        at: new Date(),
        places: places as unknown as Prisma.InputJsonValue,
      },
    });
    return {
      storeId,
      radius,
      at: row.at.toISOString(),
      places: places as unknown as Prisma.InputJsonValue,
    };
  }

  private async metric(
    who: { storeId?: string; accountId?: string },
    nums: Record<string, number>,
  ) {
    if (!Object.keys(nums).length) return;
    const date = new Date(`${kstDate()}T00:00:00Z`);
    const where = {
      storeId: who.storeId ?? null,
      accountId: who.accountId ?? null,
      date,
    };
    const cur = await this.prisma.socialMetricDaily.findFirst({ where });
    if (cur)
      await this.prisma.socialMetricDaily.update({
        where: { id: cur.id },
        data: {
          metrics: { ...(cur.metrics as Record<string, number>), ...nums },
        },
      });
    else
      await this.prisma.socialMetricDaily.create({
        data: { ...where, metrics: nums },
      });
  }

  /** 새 리뷰만 넣는다. 네이버에 사장님 답글이 이미 달려 있으면 '등록됨'으로 */
  private async saveReviews(storeId: string, L: ReviewIn[]) {
    const rows = L.filter((x) => x.externalId && x.body?.trim()).slice(0, 3000);
    const r = await this.prisma.review.createMany({
      data: rows.map((x) => ({
        storeId,
        source: 'naver_place',
        externalId: String(x.externalId),
        author: x.author?.trim() || null,
        rating: typeof x.rating === 'number' ? x.rating : null,
        body: x.body!.trim(),
        writtenAt: x.writtenAt ? new Date(x.writtenAt) : null,
        visitedAt: x.visitedAt
          ? new Date(`${x.visitedAt.slice(0, 10)}T00:00:00Z`)
          : null,
        replyBody: x.reply?.trim() || null,
        replyStatus: x.reply?.trim() ? 'posted' : 'none',
        repliedAt: x.reply?.trim() ? replyAtOf(x) : null,
        ...visitOf(x),
      })),
      skipDuplicates: true,
    });
    // 이미 있던 리뷰는 방문 정보(고객 분석)만 채운다. 비어 있는 것만 (수집기 옛 버전 · 붙여넣기로 넣은 리뷰)
    const withVisit = rows.filter((x) => typeof x.visitCount === 'number');
    if (withVisit.length) {
      const empty = await this.prisma.review.findMany({
        where: {
          source: 'naver_place',
          externalId: { in: withVisit.map((x) => String(x.externalId)) },
          visitCount: null,
        },
        select: { id: true, externalId: true },
      });
      const by = new Map(withVisit.map((x) => [String(x.externalId), x]));
      for (const e of empty)
        await this.prisma.review.update({
          where: { id: e.id },
          data: visitOf(by.get(e.externalId)!),
        });
      if (empty.length)
        this.logger.log(
          `네이버 리뷰 ${empty.length}건 방문 정보 채움 (${storeId})`,
        );
    }
    // 우리가 직접 네이버에 답글을 단 리뷰는 상태를 맞춘다
    for (const x of rows.filter((y) => y.reply?.trim()))
      await this.prisma.review.updateMany({
        where: {
          source: 'naver_place',
          externalId: String(x.externalId),
          replyStatus: { not: 'posted' },
        },
        data: {
          replyStatus: 'posted',
          replyBody: x.reply!.trim(),
          repliedAt: replyAtOf(x) ?? new Date(),
        },
      });
    // 답글 단 시각을 몰랐던 게시됨 리뷰(사장님이 네이버에서 직접 단 답글)는 네이버 날짜로 채운다
    for (const x of rows.filter((y) => y.reply?.trim() && replyAtOf(y)))
      await this.prisma.review.updateMany({
        where: {
          source: 'naver_place',
          externalId: String(x.externalId),
          replyStatus: 'posted',
          repliedAt: null,
        },
        data: { repliedAt: replyAtOf(x) },
      });
    if (r.count)
      this.logger.log(`네이버 리뷰 ${r.count}건 새로 저장 (${storeId})`);
    return { added: r.count, seen: rows.length };
  }
}

/** 수집기가 읽은 네이버 답글 시각 (없거나 이상하면 null) */
function replyAtOf(x: ReviewIn) {
  const t = x.replyAt ? Date.parse(x.replyAt) : NaN;
  return Number.isNaN(t) ? null : new Date(t);
}

/** 수집기 리뷰 → 방문 정보 칸 (고객 분석) */
function visitOf(x: ReviewIn) {
  return {
    visitCount: typeof x.visitCount === 'number' ? x.visitCount : null,
    visitTags: Array.isArray(x.visitTags)
      ? x.visitTags.filter((t) => typeof t === 'string' && t).slice(0, 20)
      : [],
    origin: x.origin?.trim() || null,
  };
}
