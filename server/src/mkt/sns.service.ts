import { Injectable, Logger } from '@nestjs/common';
import type { Prisma } from '@prisma/client';
import { decryptField } from '../common/crypto';
import { kstDate } from '../common/kst';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import { MetaClient, type IgConn } from './meta.client';
import { TH_API as TH } from './meta-rules';
import { asksHq } from './sns-rules';

const RECENT = 12;

type RawComment = {
  id: string;
  text?: string;
  username?: string;
  timestamp: string;
};

/** 수집 결과: newComments 는 이번에 새로 들어온 인스타 · 스레드 댓글 수 */
type Collected = {
  instagram:
    | { skipped: string }
    | { error: string }
    | { accounts: number; comments: number; errors: string[] };
  threads: { scope: string; ok: boolean; message: string; comments?: number }[];
  newComments: number;
};

export interface RecentPost {
  id: string;
  at: string;
  text: string;
  url: string | null;
  likes: number;
  comments: number;
  views?: number;
  reposts?: number;
  shares?: number;
}

async function get<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = (await r.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };
  if (!r.ok)
    throw new Error(`Meta ${r.status}: ${j.error?.message ?? '응답 없음'}`);
  return j;
}

/**
 * 인스타 · 스레드 숫자와 댓글 수집 (공식 API).
 * - 인스타: 토큰이 있는 계정마다(ExternalAccount instagram/hq · 매장). 본사 페이스북 토큰이면 페이지에 연결된 계정 전부,
 *   인스타 로그인 토큰이면 그 계정 하나. 매장 토큰으로 찾은 계정은 그 매장 계정이 된다(storeIds).
 * - 스레드: 토큰이 있는 계정마다(ExternalAccount threads/hq · 매장)
 * 숫자는 SocialMetricDaily(계정 × 날짜), 최근 게시물은 Setting 'sns.recent', 댓글은 Comment(답글 수신함)로 간다.
 */
@Injectable()
export class SnsService {
  private readonly logger = new Logger(SnsService.name);

  constructor(
    routines: RoutinesService,
    private readonly prisma: PrismaService,
    private readonly meta: MetaClient,
  ) {
    routines.define({
      key: 'sns.collect',
      label: '인스타 · 스레드 수집',
      desc: '팔로워 · 게시물 반응 숫자와 새 댓글을 공식 API 로 가져온다 (1시간마다)',
      schedule: '0 * * * *',
      run: () => this.collect(),
    });
    routines.define({
      key: 'sns.followers',
      label: '인스타 · 스레드 팔로워',
      desc: '팔로워 · 팔로잉 · 게시물 수만 가볍게 가져온다 (30분마다, 기존 어사이드와 같은 주기)',
      schedule: '*/30 * * * *',
      run: () => this.collectFollowers(),
    });
    routines.define({
      key: 'sns.comments',
      label: '인스타 · 스레드 새 댓글',
      desc: '최근 게시물의 새 댓글만 가볍게 가져온다 (10분마다, 자동 답글이 50 ~ 60분 뒤에 달리게)',
      schedule: '*/10 * * * *',
      run: () => this.collectComments(),
    });
    routines.define({
      key: 'meta.refresh',
      label: '인스타 · 스레드 토큰 연장',
      desc: '60일짜리 토큰(인스타 로그인 · 스레드)을 만료 전에 새 토큰으로 바꿔 둔다 (매주 월요일 04시)',
      schedule: '0 4 * * 1',
      run: () => this.meta.refreshTokens(),
    });
  }

  /** 토큰이 다루는 인스타 계정 목록 + 토큰별 성공 · 실패 표시 */
  private async igConns() {
    const { conns, errors } = await this.meta.igConnections();
    for (const e of errors)
      await this.mark('instagram', e.scope, false, e.message);
    return conns;
  }

  private igAccount(c: IgConn) {
    return this.account(
      'instagram',
      c.username,
      c.scope === 'hq' ? [] : [c.scope],
    );
  }

  /** 30분마다: 팔로워 숫자만 (API 호출을 계정당 1번으로 줄인다) */
  async collectFollowers() {
    let ig = 0;
    let th = 0;
    for (const c of await this.igConns()) {
      try {
        const a = await get<{
          followers_count?: number;
          follows_count?: number;
          media_count?: number;
        }>(
          `${c.base}/${c.igId}?fields=followers_count,follows_count,media_count&access_token=${encodeURIComponent(c.token)}`,
        );
        const acc = await this.igAccount(c);
        await this.snapshot(acc.id, {
          followers: a.followers_count ?? null,
          following: a.follows_count ?? null,
          posts: a.media_count ?? null,
        });
        ig++;
      } catch (e) {
        this.logger.warn(
          `인스타 팔로워 (@${c.username}): ${(e as Error).message}`,
        );
      }
    }
    for (const a of await this.prisma.externalAccount.findMany({
      where: { kind: 'threads' },
    })) {
      const tk = await this.token('threads', a.scope);
      if (!tk) continue;
      try {
        const k = encodeURIComponent(tk);
        const me = await get<{ username: string }>(
          `${TH}/me?fields=username&access_token=${k}`,
        );
        const fol = await get<{
          data?: { total_value?: { value?: number } }[];
        }>(
          `${TH}/me/threads_insights?metric=followers_count&access_token=${k}`,
        );
        const acc = await this.account(
          'threads',
          me.username,
          a.scope === 'hq' ? [] : [a.scope],
        );
        await this.snapshot(acc.id, {
          followers: fol.data?.[0]?.total_value?.value ?? null,
        });
        th++;
      } catch (e) {
        this.logger.warn(`스레드 팔로워 (${a.scope}): ${(e as Error).message}`);
      }
    }
    return { status: ig || th ? 'ok' : 'skipped', instagram: ig, threads: th };
  }

  private async token(kind: 'instagram' | 'threads', scope: string) {
    const a = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind, scope } },
    });
    const enc = (a?.oauth as { accessToken?: string } | null)?.accessToken;
    return enc && a?.status !== 'revoked' ? decryptField(enc) : null;
  }

  private async mark(
    kind: string,
    scope: string,
    ok: boolean,
    message: string,
  ) {
    await this.prisma.externalAccount
      .update({
        where: { kind_scope: { kind, scope } },
        data: {
          status: ok ? 'connected' : 'login_failed',
          message,
          checkedAt: new Date(),
        },
      })
      .catch(() => undefined);
  }

  /** 돌고 있는 수집 (루틴 · 새로고침이 겹치면 같은 결과를 기다린다) */
  private running: Promise<Collected> | null = null;
  private last: { at: number; r: Collected } | null = null;

  /** 인스타 · 스레드 수집. 동시에 두 번 돌지 않고, 30초 안에 다시 부르면 직전 결과를 돌려준다 */
  async collect(): Promise<Collected> {
    if (this.running) return this.running;
    if (this.last && Date.now() - this.last.at < 30_000) return this.last.r;
    this.running = (async () => {
      const ig = await this.collectInstagram().catch((e: Error) => ({
        error: e.message,
      }));
      const th = await this.collectThreads();
      const igN = 'comments' in ig ? ig.comments : 0;
      const thN = th.reduce((a, x) => a + (x.comments ?? 0), 0);
      return { instagram: ig, threads: th, newComments: igN + thN };
    })();
    try {
      const r = await this.running;
      this.last = { at: Date.now(), r };
      return r;
    } finally {
      this.running = null;
    }
  }

  // ───────── 인스타

  private async collectInstagram(): Promise<
    | { skipped: string }
    | { accounts: number; comments: number; errors: string[] }
  > {
    const conns = await this.igConns();
    if (!conns.length) return { skipped: '인스타 토큰 없음' };
    let comments = 0;
    const errors: string[] = [];
    const per = new Map<string, { n: number; err: number }>();
    for (const c of conns) {
      const tk = encodeURIComponent(c.token);
      const sc = per.get(c.scope) ?? { n: 0, err: 0 };
      per.set(c.scope, sc);
      try {
        const ig = await get<{
          followers_count?: number;
          follows_count?: number;
          media_count?: number;
        }>(
          `${c.base}/${c.igId}?fields=followers_count,follows_count,media_count&access_token=${tk}`,
        );
        const acc = await this.igAccount(c);
        const media = await get<{
          data?: {
            id: string;
            caption?: string;
            timestamp: string;
            like_count?: number;
            comments_count?: number;
            permalink?: string;
          }[];
        }>(
          `${c.base}/${c.igId}/media?fields=id,caption,timestamp,like_count,comments_count,permalink&limit=${RECENT}&access_token=${tk}`,
        );
        const recent: RecentPost[] = (media.data ?? []).map((m) => ({
          id: m.id,
          at: m.timestamp,
          text: (m.caption ?? '').slice(0, 200),
          url: m.permalink ?? null,
          likes: m.like_count ?? 0,
          comments: m.comments_count ?? 0,
        }));
        await this.snapshot(
          acc.id,
          {
            followers: ig.followers_count ?? null,
            following: ig.follows_count ?? null,
            posts: ig.media_count ?? null,
            likes: recent.reduce((a, m) => a + m.likes, 0),
            comments: recent.reduce((a, m) => a + m.comments, 0),
            recentN: recent.length,
          },
          recent,
        );
        // 댓글 (답글 수신함)
        for (const m of recent.filter((x) => x.comments > 0)) {
          comments += await this.igComments(c, acc.id, m.id, m.url);
        }
        sc.n++;
      } catch (e) {
        sc.err++;
        errors.push(`@${c.username}: ${(e as Error).message}`);
      }
    }
    for (const [scope, r] of per)
      await this.mark(
        'instagram',
        scope,
        r.n > 0,
        `인스타 ${r.n}개 수집${r.err ? ` · 실패 ${r.err}` : ''}`,
      );
    return { accounts: conns.length, comments, errors };
  }

  // ───────── 스레드

  private async collectThreads() {
    const L = await this.prisma.externalAccount.findMany({
      where: { kind: 'threads' },
    });
    const out: {
      scope: string;
      ok: boolean;
      message: string;
      comments?: number;
    }[] = [];
    for (const a of L) {
      const t = await this.token('threads', a.scope);
      if (!t) continue;
      const tk = encodeURIComponent(t);
      try {
        const me = await get<{ id: string; username: string }>(
          `${TH}/me?fields=id,username&access_token=${tk}`,
        );
        const acc = await this.account(
          'threads',
          me.username,
          a.scope === 'hq' ? [] : [a.scope],
        );
        const fol = await get<{
          data?: { total_value?: { value?: number } }[];
        }>(
          `${TH}/me/threads_insights?metric=followers_count&access_token=${tk}`,
        ).catch(() => ({ data: [] }));
        const th = await get<{
          data?: {
            id: string;
            text?: string;
            timestamp: string;
            permalink?: string;
          }[];
        }>(
          `${TH}/me/threads?fields=id,text,timestamp,permalink&limit=${RECENT}&access_token=${tk}`,
        );
        const recent: RecentPost[] = [];
        let comments = 0;
        for (const p of th.data ?? []) {
          type Ins = {
            data?: { name: string; values?: { value: number }[] }[];
          };
          const ins: Ins = await get<Ins>(
            `${TH}/${p.id}/insights?metric=views,likes,replies,reposts,quotes,shares&access_token=${tk}`,
          ).catch((): Ins => ({ data: [] }));
          const v = (n: string) =>
            ins.data?.find((x) => x.name === n)?.values?.[0]?.value ?? 0;
          const r: RecentPost = {
            id: p.id,
            at: p.timestamp,
            text: (p.text ?? '').slice(0, 200),
            url: p.permalink ?? null,
            views: v('views'),
            likes: v('likes'),
            comments: v('replies'),
            reposts: v('reposts') + v('quotes'),
            shares: v('shares'),
          };
          recent.push(r);
          // 답글은 글마다 늘 읽는다: 스레드 통계(replies)는 늦게 잡히거나 실패해 0 으로 오는 일이 있어
          // 그 숫자만 보고 건너뛰면 새 댓글을 놓친다
          {
            const got = await this.thReplies(
              t,
              acc.id,
              me.username,
              p.id,
              r.url,
            );
            r.comments = Math.max(r.comments, got.n);
            comments += got.added;
          }
        }
        const sum = (
          k: 'views' | 'likes' | 'comments' | 'reposts' | 'shares',
        ) => recent.reduce((a, m) => a + (m[k] ?? 0), 0);
        await this.snapshot(
          acc.id,
          {
            followers: fol.data?.[0]?.total_value?.value ?? null,
            posts: recent.length,
            views: sum('views'),
            likes: sum('likes'),
            comments: sum('comments'),
            reposts: sum('reposts'),
            shares: sum('shares'),
            recentN: recent.length,
          },
          recent,
        );
        await this.mark(
          'threads',
          a.scope,
          true,
          `@${me.username} 수집 · 새 댓글 ${comments}`,
        );
        out.push({
          scope: a.scope,
          ok: true,
          message: `@${me.username}`,
          comments,
        });
      } catch (e) {
        const msg = (e as Error).message.slice(0, 300);
        await this.mark('threads', a.scope, false, msg);
        out.push({ scope: a.scope, ok: false, message: msg });
      }
    }
    return out;
  }

  // ───────── 댓글

  /** 인스타 게시물 하나의 댓글 → 수신함 (새로 들어온 수) */
  private async igComments(
    c: IgConn,
    accountId: string,
    mediaId: string,
    url: string | null,
  ) {
    const cs = await get<{ data?: RawComment[] }>(
      `${c.base}/${mediaId}/comments?fields=id,text,username,timestamp&limit=50&access_token=${encodeURIComponent(c.token)}`,
    );
    return this.saveComments(
      accountId,
      'ig',
      mediaId,
      url,
      (cs.data ?? []).filter((x) => x.username?.toLowerCase() !== c.username),
    );
  }

  /** 스레드 글 하나의 답글 → 수신함. n 은 읽은 답글 수, added 는 새로 들어온 수 */
  private async thReplies(
    token: string,
    accountId: string,
    username: string,
    postId: string,
    url: string | null,
  ) {
    const rs = await get<{ data?: RawComment[] }>(
      `${TH}/${postId}/replies?fields=id,text,username,timestamp&access_token=${encodeURIComponent(token)}`,
    ).catch(() => ({ data: [] as RawComment[] }));
    const L = rs.data ?? [];
    const added = await this.saveComments(
      accountId,
      'th',
      postId,
      url,
      L.filter((c) => c.username?.toLowerCase() !== username.toLowerCase()),
    );
    return { n: L.length, added };
  }

  /**
   * 10분마다: 새 댓글만 가볍게 (자동 답글이 댓글 단 뒤 50 ~ 60분에 달리게).
   * 숫자 · 게시물 반응은 1시간 수집이 맡는다
   */
  async collectComments() {
    if (this.running) return { status: 'skipped', reason: '전체 수집 중' };
    let ig = 0;
    let th = 0;
    const errors: string[] = [];
    for (const c of await this.igConns()) {
      try {
        const media = await get<{
          data?: { id: string; comments_count?: number; permalink?: string }[];
        }>(
          `${c.base}/${c.igId}/media?fields=id,comments_count,permalink&limit=${RECENT}&access_token=${encodeURIComponent(c.token)}`,
        );
        const acc = await this.igAccount(c);
        for (const m of (media.data ?? []).filter(
          (x) => (x.comments_count ?? 0) > 0,
        ))
          ig += await this.igComments(c, acc.id, m.id, m.permalink ?? null);
      } catch (e) {
        errors.push(`@${c.username}: ${(e as Error).message.slice(0, 200)}`);
      }
    }
    for (const c of (await this.meta.thConnections()).conns) {
      try {
        const L = await get<{ data?: { id: string; permalink?: string }[] }>(
          `${TH}/me/threads?fields=id,permalink&limit=${RECENT}&access_token=${encodeURIComponent(c.token)}`,
        );
        const acc = await this.account(
          'threads',
          c.username,
          c.scope === 'hq' ? [] : [c.scope],
        );
        for (const p of L.data ?? [])
          th += (
            await this.thReplies(
              c.token,
              acc.id,
              c.username,
              p.id,
              p.permalink ?? null,
            )
          ).added;
      } catch (e) {
        errors.push(
          `스레드 @${c.username}: ${(e as Error).message.slice(0, 200)}`,
        );
      }
    }
    return {
      status: errors.length && !ig && !th ? 'partial' : 'ok',
      instagram: ig,
      threads: th,
      errors,
    };
  }

  // ───────── 저장

  private async account(
    platform: 'instagram' | 'threads',
    handle: string,
    storeIds?: string[],
  ) {
    const h = handle.toLowerCase();
    return this.prisma.socialAccount
      .upsert({
        where: { platform_handle: { platform, handle: h } },
        create: {
          platform,
          handle: h,
          name: `@${h}`,
          storeIds: storeIds ?? [],
        },
        update: {},
      })
      .then(async (a) =>
        // 매장 토큰으로 찾은 계정인데 아직 매장이 안 붙어 있으면 붙인다
        storeIds?.length && !a.storeIds.length
          ? this.prisma.socialAccount.update({
              where: { id: a.id },
              data: { storeIds },
            })
          : a,
      );
  }

  private async snapshot(
    accountId: string,
    nums: Record<string, number | null>,
    /** 없으면 최근 게시물 목록은 그대로 둔다 */
    recent?: RecentPost[],
  ) {
    const date = new Date(`${kstDate()}T00:00:00Z`);
    const metrics = Object.fromEntries(
      Object.entries(nums).filter(([, v]) => v != null),
    );
    const cur = await this.prisma.socialMetricDaily.findFirst({
      where: { accountId, storeId: null, date },
    });
    if (cur)
      await this.prisma.socialMetricDaily.update({
        where: { id: cur.id },
        data: {
          metrics: { ...(cur.metrics as Record<string, number>), ...metrics },
        },
      });
    else
      await this.prisma.socialMetricDaily.create({
        data: { accountId, storeId: null, date, metrics },
      });
    if (!recent) return;
    const s = await this.prisma.setting.findUnique({
      where: { key: 'sns.recent' },
    });
    const all = {
      ...((s?.value ?? {}) as unknown as Record<string, RecentPost[]>),
      [accountId]: recent,
    };
    await this.prisma.setting.upsert({
      where: { key: 'sns.recent' },
      create: {
        key: 'sns.recent',
        value: all as unknown as Prisma.InputJsonValue,
      },
      update: { value: all as unknown as Prisma.InputJsonValue },
    });
  }

  /** 새 댓글만 넣는다 (이미 있는 댓글의 답글 상태는 건드리지 않는다) */
  private async saveComments(
    accountId: string,
    channel: 'ig' | 'th',
    postExternalId: string,
    url: string | null,
    L: { id: string; text?: string; username?: string; timestamp: string }[],
  ) {
    if (!L.length) return 0;
    const r = await this.prisma.comment.createMany({
      data: L.filter((c) => c.text?.trim()).map((c) => ({
        accountId,
        channel,
        postExternalId,
        externalId: c.id,
        author: c.username ?? null,
        body: c.text!.trim(),
        writtenAt: new Date(c.timestamp),
        url,
        needsHq: asksHq(c.text ?? ''),
      })),
      skipDuplicates: true,
    });
    return r.count;
  }

  // ───────── 화면

  /** 인스타 · 스레드 탭: 계정별 최신 숫자 · 날짜별 스냅숏 · 최근 게시물 */
  async view(platform: 'instagram' | 'threads') {
    const accs = await this.prisma.socialAccount.findMany({
      where: { platform },
    });
    const ids = accs.map((a) => a.id);
    const since = new Date(Date.now() - 400 * 86_400_000);
    const [rows, rec, tok] = await Promise.all([
      this.prisma.socialMetricDaily.findMany({
        where: { accountId: { in: ids }, date: { gte: since } },
        orderBy: { date: 'asc' },
      }),
      this.prisma.setting.findUnique({ where: { key: 'sns.recent' } }),
      this.prisma.externalAccount.findMany({
        where: { kind: platform },
        select: {
          scope: true,
          status: true,
          message: true,
          checkedAt: true,
          oauth: true,
        },
      }),
    ]);
    const recent = (rec?.value ?? {}) as unknown as Record<
      string,
      RecentPost[]
    >;
    return {
      connected: tok.some(
        (t) => (t.oauth as { accessToken?: string } | null)?.accessToken,
      ),
      status: tok.map((t) => ({
        scope: t.scope,
        status: t.status,
        message: t.message,
        checkedAt: t.checkedAt,
      })),
      accounts: accs.map((a) => ({
        id: a.id,
        handle: a.handle,
        name: a.name,
        storeIds: a.storeIds,
        snaps: rows
          .filter((r) => r.accountId === a.id)
          .map((r) => ({
            date: r.date.toISOString().slice(0, 10),
            ...(r.metrics as Record<string, number>),
          })),
        recent: recent[a.id] ?? [],
      })),
    };
  }
}
