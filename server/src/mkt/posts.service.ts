import {
  BadRequestException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import type { Post, PostMedia, PostTarget, Prisma } from '@prisma/client';
import { AiService } from '../ai/ai.service';
import { AuditService } from '../audit/audit.service';
import type { AuthUser } from '../auth/auth.types';
import { FilesService } from '../files/files.service';
import { PrismaService } from '../prisma/prisma.service';
import { RoutinesService } from '../routines/routines.service';
import { MetaClient, type PubMedia } from './meta.client';
import {
  SLOT_OF,
  mediaProblem,
  postStatusOf,
  publishError,
  tagProblem,
  type PostChannel,
} from './post-rules';
import type { CaptionsDto, PostDraftDto, PostDto, RetryDto } from './posts.dto';

type Full = Post & { media: PostMedia[]; targets: PostTarget[] };
const FULL = {
  media: { orderBy: { sort: 'asc' } },
  targets: { orderBy: { id: 'asc' } },
} satisfies Prisma.PostInclude;
const PLATFORM = (ch: string) => (ch === 'th' ? 'threads' : 'instagram');
/** 한 번 돌 때 올리는 곳 수 (루틴이 1분마다). 인스타 · 스레드 한도는 계정마다라 매장끼리 같은 시각에 올려도 된다 */
const PER_RUN = 200;
/** 동시에 올리는 곳 수 (서버 · Meta 에 한꺼번에 몰리지 않게) */
const PARALLEL = 5;

/** 그 채널이 연결 안 된 계정: 실패로 치지 않고 건너뛴다 */
class Skip extends Error {}
/** '지금 바로 올리기' 한 번에 올리는 곳 수 (한 게시물의 매장 계정 전부) */
const MAX_NOW = 60;

/** 전 매장 게시물: 작성 · 임시 저장 · 승인(예약) · 인스타 / 스레드 올리기 · 다시 올리기 */
@Injectable()
export class PostsService {
  private readonly logger = new Logger(PostsService.name);

  constructor(
    routines: RoutinesService,
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly files: FilesService,
    private readonly meta: MetaClient,
    private readonly ai: AiService,
  ) {
    routines.define({
      key: 'posts.publish',
      label: '게시물 올리기',
      desc: `승인된 게시물을 예약 시각이 되면 인스타 · 스레드에 올린다. 1분마다 돌고, 모든 매장 계정을 ${PARALLEL}곳씩 동시에 바로 올린다`,
      schedule: '* * * * *',
      run: () => this.publishDue(),
    });
  }

  // ───────── 조회

  async list(limit = 50) {
    const rows = await this.prisma.post.findMany({
      include: FULL,
      orderBy: { createdAt: 'desc' },
      take: Math.min(limit, 200),
    });
    return this.view(rows);
  }

  async get(id: string) {
    return (await this.view([await this.find(id)]))[0];
  }

  private async find(id: string): Promise<Full> {
    const p = await this.prisma.post.findUnique({
      where: { id },
      include: FULL,
    });
    if (!p) throw new NotFoundException('게시물을 찾을 수 없어요.');
    return p;
  }

  private async view(rows: Full[]) {
    const fileIds = [
      ...new Set(rows.flatMap((p) => p.media.map((m) => m.fileId))),
    ];
    const accIds = [
      ...new Set(rows.flatMap((p) => p.targets.map((t) => t.accountId))),
    ];
    const [files, accs] = await Promise.all([
      this.prisma.fileObject.findMany({ where: { id: { in: fileIds } } }),
      this.prisma.socialAccount.findMany({ where: { id: { in: accIds } } }),
    ]);
    const fm = new Map(files.map((f) => [f.id, f]));
    const am = new Map(accs.map((a) => [a.id, a]));
    return rows.map((p) => ({
      id: p.id,
      title: p.title,
      body: p.body,
      tags: p.tags,
      channels: p.channels,
      status: p.status,
      scheduledAt: p.scheduledAt,
      createdAt: p.createdAt,
      updatedAt: p.updatedAt,
      media: p.media.map((m) => {
        const f = fm.get(m.fileId);
        return {
          fileId: m.fileId,
          slot: m.slot,
          sort: m.sort,
          url: f ? this.files.url(f.key) : null,
          type: f?.mime.startsWith('video') ? 'video' : 'image',
        };
      }),
      targets: p.targets.map((t) => {
        const a = am.get(t.accountId);
        return {
          id: t.id,
          handle: a?.handle ?? '',
          name: a?.name ?? '',
          storeIds: a?.storeIds ?? [],
          channel: t.channel,
          caption: t.caption,
          status: t.status,
          url: t.url,
          error: t.error,
          publishedAt: t.publishedAt,
        };
      }),
    }));
  }

  // ───────── 작성 · 저장

  async save(actor: AuthUser, d: PostDto, id?: string) {
    if (id) {
      const p = await this.find(id);
      if (
        p.targets.some(
          (t) => t.status === 'posted' || t.status === 'publishing',
        )
      )
        throw new BadRequestException(
          '이미 올라가기 시작한 게시물은 고칠 수 없어요. 새로 만들어 주세요.',
        );
    }
    const fileIds = [...new Set(d.media.map((m) => m.fileId))];
    const found = await this.prisma.fileObject.count({
      where: { id: { in: fileIds } },
    });
    if (found !== fileIds.length)
      throw new BadRequestException(
        '사진 · 영상 일부를 찾을 수 없어요. 다시 넣어 주세요.',
      );

    // 계정(인스타 · 스레드 아이디)은 SocialAccount 로 모은다
    const accId = new Map<string, string>();
    for (const t of d.targets) {
      const platform = PLATFORM(t.channel);
      const handle = t.handle.trim().replace(/^@/, '');
      const k = `${platform}:${handle}`;
      if (accId.has(k)) continue;
      const a = await this.prisma.socialAccount.upsert({
        where: { platform_handle: { platform, handle } },
        create: {
          platform,
          handle,
          name: t.name.trim(),
          storeIds: t.storeIds ?? [],
        },
        update: { name: t.name.trim(), storeIds: t.storeIds ?? [] },
      });
      accId.set(k, a.id);
    }
    for (const t of d.targets) {
      const why = tagProblem(t.channel as PostChannel, t.caption, t.handle);
      if (why) throw new BadRequestException(why);
    }
    const channels = [...new Set(d.targets.map((t) => t.channel))];
    const data = {
      title: d.title.trim(),
      body: d.body,
      tags: d.tags?.trim() || null,
      channels,
      scheduledAt: d.scheduledAt ? new Date(d.scheduledAt) : null,
      status: 'DRAFT' as const,
    };
    const media = d.media.map((m) => ({
      fileId: m.fileId,
      slot: m.slot,
      sort: m.sort,
    }));
    const targets = d.targets.map((t) => ({
      accountId: accId.get(
        `${PLATFORM(t.channel)}:${t.handle.trim().replace(/^@/, '')}`,
      )!,
      channel: t.channel,
      caption: t.caption,
    }));
    const post = await this.prisma.$transaction(async (tx) => {
      if (id) {
        await tx.postMedia.deleteMany({ where: { postId: id } });
        await tx.postTarget.deleteMany({ where: { postId: id } });
        return tx.post.update({
          where: { id },
          data: {
            ...data,
            media: { create: media },
            targets: { create: targets },
          },
        });
      }
      return tx.post.create({
        data: {
          ...data,
          createdBy: actor.id,
          media: { create: media },
          targets: { create: targets },
        },
      });
    });
    await this.audit.log({
      actor,
      action: id ? 'post.update' : 'post.create',
      target: 'Post',
      targetId: post.id,
      diff: { targets: targets.length, media: media.length },
    });
    return this.get(post.id);
  }

  /** 승인하고 올리기: 예약 시각(비우면 지금)에 루틴이 올린다. now 면 루틴을 기다리지 않고 바로 올리기 시작 */
  async schedule(actor: AuthUser, id: string, at?: string, now = false) {
    const p = await this.find(id);
    if (p.status !== 'DRAFT')
      throw new BadRequestException(
        '임시 저장 상태의 게시물만 승인할 수 있어요.',
      );
    if (!p.targets.length)
      throw new BadRequestException('올릴 매장 계정을 골라 주세요.');
    const files = await this.prisma.fileObject.findMany({
      where: { id: { in: p.media.map((m) => m.fileId) } },
    });
    const media = p.media.map((m) => ({
      slot: m.slot,
      video: !!files.find((f) => f.id === m.fileId)?.mime.startsWith('video'),
    }));
    for (const ch of new Set(p.targets.map((t) => t.channel))) {
      const why = mediaProblem(ch as PostChannel, media);
      if (why) throw new BadRequestException(why);
    }
    for (const t of p.targets) {
      const why = tagProblem(t.channel as PostChannel, t.caption ?? '');
      if (why) throw new BadRequestException(why);
    }
    const when = now
      ? new Date()
      : at
        ? new Date(at)
        : (p.scheduledAt ?? new Date());
    await this.prisma.$transaction([
      this.prisma.postTarget.updateMany({
        where: { postId: id },
        data: { status: 'pending', error: null },
      }),
      this.prisma.post.update({
        where: { id },
        data: { status: 'SCHEDULED', scheduledAt: when },
      }),
    ]);
    await this.audit.log({
      actor,
      action: 'post.schedule',
      target: 'Post',
      targetId: id,
      diff: { at: when.toISOString(), targets: p.targets.length, now },
    });
    if (now) this.kick(id);
    return this.get(id);
  }

  /** 예약된 게시물을 지금 바로 올리기 (예약 시각을 지금으로 당기고 바로 시작) */
  async publishNow(actor: AuthUser, id: string) {
    const p = await this.find(id);
    if (p.status !== 'SCHEDULED')
      throw new BadRequestException('예약 중인 게시물만 바로 올릴 수 있어요.');
    await this.prisma.post.update({
      where: { id },
      data: { scheduledAt: new Date() },
    });
    await this.audit.log({
      actor,
      action: 'post.now',
      target: 'Post',
      targetId: id,
    });
    this.kick(id);
    return this.get(id);
  }

  /** 이 게시물만 뒤에서 바로 올린다(요청은 기다리지 않음). 루틴과 겹쳐도 대상마다 먼저 잡은 쪽만 올린다 */
  private kick(id: string) {
    void this.publishDue(MAX_NOW, id).catch((e: Error) =>
      this.logger.warn(`게시물 ${id} 바로 올리기 실패: ${e.message}`),
    );
  }

  /** 예약 취소: 아직 안 올라간 곳만 멈춘다. 다시 고쳐 쓸 수 있게 임시 저장으로 돌린다(올라간 곳이 없으면) */
  async cancel(actor: AuthUser, id: string) {
    const p = await this.find(id);
    if (p.status !== 'SCHEDULED' && p.status !== 'PUBLISHING')
      throw new BadRequestException('예약 중인 게시물만 취소할 수 있어요.');
    const anyPosted = p.targets.some((t) => t.status === 'posted');
    await this.prisma.$transaction([
      this.prisma.postTarget.updateMany({
        where: { postId: id, status: 'pending' },
        data: { status: anyPosted ? 'canceled' : 'pending' },
      }),
      this.prisma.post.update({
        where: { id },
        data: { status: anyPosted ? 'PARTIAL' : 'DRAFT' },
      }),
    ]);
    await this.audit.log({
      actor,
      action: 'post.cancel',
      target: 'Post',
      targetId: id,
    });
    return this.get(id);
  }

  /** 실패한 곳(과 멈춘 곳) 다시 올리기 */
  async retry(actor: AuthUser, id: string, d: RetryDto = {}) {
    const p = await this.find(id);
    const again = p.targets.filter((t) =>
      ['failed', 'publishing', 'canceled'].includes(t.status),
    );
    if (!again.length) throw new BadRequestException('다시 올릴 곳이 없어요.');
    // 고친 글: 다시 올릴 곳 것만 받는다
    const edits = Object.entries(d.captions ?? {}).filter(
      ([tid, c]) =>
        typeof c === 'string' && c.trim() && again.some((t) => t.id === tid),
    );
    for (const t of again) {
      const c = edits.find(([tid]) => tid === t.id)?.[1] ?? t.caption ?? '';
      const why = tagProblem(t.channel as PostChannel, c);
      if (why) throw new BadRequestException(why);
    }
    await this.prisma.$transaction([
      ...edits.map(([tid, c]) =>
        this.prisma.postTarget.update({
          where: { id: tid },
          data: { caption: c.trim() },
        }),
      ),
      ...(d.tags !== undefined
        ? [
            this.prisma.post.update({
              where: { id },
              data: { tags: d.tags.trim() || null },
            }),
          ]
        : []),
      this.prisma.postTarget.updateMany({
        where: { id: { in: again.map((t) => t.id) } },
        data: { status: 'pending', error: null },
      }),
      this.prisma.post.update({
        where: { id },
        data: { status: 'SCHEDULED', scheduledAt: new Date() },
      }),
    ]);
    await this.audit.log({
      actor,
      action: 'post.retry',
      target: 'Post',
      targetId: id,
      diff: { targets: again.length, edited: edits.length },
    });
    this.kick(id);
    return this.get(id);
  }

  async remove(actor: AuthUser, id: string) {
    const p = await this.find(id);
    if (p.status === 'PUBLISHING')
      throw new BadRequestException(
        '올리는 중에는 지울 수 없어요. 취소한 뒤 지워 주세요.',
      );
    await this.prisma.post.delete({ where: { id } });
    await this.audit.log({
      actor,
      action: 'post.delete',
      target: 'Post',
      targetId: id,
      diff: { title: p.title },
    });
  }

  // ───────── AI 글쓰기

  /**
   * AI 초안: 넣은 사진(최대 4장, 영상은 뺀다)을 보고 게시물 이름과 기본 글을 쓴다.
   * 기본 글은 매장마다 바뀌는 {지역} · {동네} · {매장} · {영업시간} 을 그대로 써서 모든 매장 계정에 쓸 수 있게
   */
  async draft(d: PostDraftDto, userId?: string) {
    const files = d.fileIds.length
      ? await this.prisma.fileObject.findMany({
          where: { id: { in: d.fileIds } },
          select: { id: true, key: true, mime: true, name: true },
        })
      : [];
    const images = d.fileIds
      .map((id) => files.find((f) => f.id === id))
      .filter((f): f is NonNullable<typeof f> => !!f?.mime.startsWith('image/'))
      .slice(0, 4)
      .map((f) => ({ key: f.key, mime: f.mime, name: f.name }));
    const hint = d.hint?.trim() ?? '';
    if (!images.length && !hint)
      throw new BadRequestException(
        '사진을 넣거나 쓰고 싶은 내용을 기본 글에 적어 주세요.',
      );
    const r = await this.ai.run({
      task: 'post.draft',
      userId,
      images,
      instructions: [
        '너는 철판 쭈꾸미 프랜차이즈 "안성깍두기"의 인스타그램 · 스레드 담당자다.',
        '첨부한 사진(있으면)을 보고 무엇이 보이는지(메뉴 · 상황 · 분위기 · 계절)를 바탕으로 게시물 초안을 쓴다. 사진에 없는 메뉴 · 가격 · 이벤트 · 할인은 지어내지 않는다.',
        '"메모"가 있으면 그 내용과 방향을 우선 따른다.',
        'title: 앱 안에서만 보는 게시물 이름. 25자 이내, 무엇을 올리는지 알 수 있게.',
        'body: 모든 매장 계정에 같이 쓰는 기본 글. 매장마다 바뀌는 자리는 {지역} {동네} {매장} {영업시간} 을 그대로 쓴다.',
        ' - 3~5줄, 동네 사람에게 말하듯 따뜻하고 짧게, 이모지는 1~2개',
        ' - 첫 줄에 {지역} 이나 {동네} 를 한 번 넣는다',
        ' - 빈 줄 뒤 마지막 두 줄은 "📍 {매장}" 과 "⏰ {영업시간}"',
        ' - 해시태그는 넣지 않는다(따로 붙인다)',
        '응답은 JSON 객체 하나만: {"title": "...", "body": "..."}',
      ].join('\n'),
      input: JSON.stringify({
        photos: images.length,
        memo: hint || null,
      }),
      maxOutputTokens: 1500,
      refType: 'Post',
    });
    const m = /\{[\s\S]*\}/.exec(r.text);
    let out: { title?: unknown; body?: unknown } = {};
    try {
      out = m ? (JSON.parse(m[0]) as typeof out) : {};
    } catch {
      throw new BadRequestException(
        'AI 응답을 읽지 못했어요. 다시 눌러 주세요.',
      );
    }
    const title =
      typeof out.title === 'string' ? out.title.trim().slice(0, 80) : '';
    const body =
      typeof out.body === 'string' ? out.body.trim().slice(0, 5000) : '';
    if (!body)
      throw new BadRequestException(
        'AI 가 글을 쓰지 못했어요. 다시 눌러 주세요.',
      );
    return { title, body, photos: images.length };
  }

  /** 매장(계정)마다 동네에 맞춰 새로 쓴 글. 응답: { [key]: 글 } */
  async captions(
    d: CaptionsDto,
    userId?: string,
  ): Promise<Record<string, string>> {
    const r = await this.ai.run({
      task: 'post.caption',
      userId,
      instructions: [
        '너는 철판 쭈꾸미 프랜차이즈 "안성깍두기"의 인스타그램 담당자다.',
        '기본 글의 내용과 말투를 살려, 매장(계정)마다 그 동네 사람에게 말하듯 서로 다른 인스타 글을 쓴다.',
        '매장마다 첫 문장을 다르게 쓰고, 과장 광고 · 가격 · 사실이 아닌 이벤트는 쓰지 않는다. 이모지는 1~2개.',
        '끝에 "📍 {매장}" 과 영업시간이 있으면 "⏰ {영업시간}" 줄을 넣고, 해시태그 줄은 넣지 않는다(따로 붙인다).',
        '응답은 JSON 객체 하나만: {"<key>": "<글>", ...}',
      ].join('\n'),
      input: JSON.stringify({ base: d.base, targets: d.targets }),
      maxOutputTokens: 6000,
      refType: 'Post',
    });
    const m = /\{[\s\S]*\}/.exec(r.text);
    let out: Record<string, unknown> = {};
    try {
      out = m ? (JSON.parse(m[0]) as Record<string, unknown>) : {};
    } catch {
      throw new BadRequestException(
        'AI 응답을 읽지 못했어요. 다시 눌러 주세요.',
      );
    }
    const res: Record<string, string> = {};
    for (const t of d.targets) {
      const v = out[t.key];
      if (typeof v === 'string' && v.trim()) res[t.key] = v.trim();
    }
    return res;
  }

  // ───────── 올리기 (루틴)

  async publishDue(max = PER_RUN, postId?: string) {
    const posts = await this.prisma.post.findMany({
      where: {
        ...(postId ? { id: postId } : {}),
        status: { in: ['SCHEDULED', 'PUBLISHING'] },
        scheduledAt: { lte: new Date() },
      },
      include: FULL,
      orderBy: { scheduledAt: 'asc' },
      take: 10,
    });
    let tried = 0;
    let posted = 0;
    let failed = 0;
    for (const p of posts) {
      if (p.status === 'SCHEDULED')
        await this.prisma.post.update({
          where: { id: p.id },
          data: { status: 'PUBLISHING' },
        });
      const pending = p.targets.filter((x) => x.status === 'pending');
      const claimed: PostTarget[] = [];
      for (const t of pending) {
        if (tried >= max) break;
        const claim = await this.prisma.postTarget.updateMany({
          where: { id: t.id, status: 'pending' },
          data: { status: 'publishing' },
        });
        if (!claim.count) continue;
        tried++;
        claimed.push(t);
      }
      // 매장 계정마다 따로라 같은 시각에 올린다 (PARALLEL 곳씩)
      await pool(claimed, PARALLEL, async (t) => {
        try {
          const r = await this.publishOne(p, t);
          await this.prisma.postTarget.update({
            where: { id: t.id },
            data: {
              status: 'posted',
              externalId: r.id,
              url: r.url,
              error: r.note ?? null,
              publishedAt: new Date(),
            },
          });
          posted++;
        } catch (e) {
          // 그 채널이 연결 안 된 계정은 실패가 아니라 건너뜀 (다른 채널은 따로 올라간다)
          if (e instanceof Skip) {
            await this.prisma.postTarget.update({
              where: { id: t.id },
              data: { status: 'skipped', error: e.message },
            });
            return;
          }
          const msg = publishError((e as Error).message).slice(0, 500);
          this.logger.warn(`게시물 ${p.id} · ${t.channel} 실패: ${msg}`);
          await this.prisma.postTarget.update({
            where: { id: t.id },
            data: { status: 'failed', error: msg },
          });
          failed++;
        }
      });
      await this.settle(p.id);
    }
    return { posts: posts.length, posted, failed };
  }

  private async settle(id: string) {
    const ts = await this.prisma.postTarget.findMany({
      where: { postId: id },
      select: { status: true },
    });
    const st = postStatusOf(ts.map((t) => t.status));
    if (st)
      await this.prisma.post.update({ where: { id }, data: { status: st } });
  }

  private async publishOne(p: Full, t: PostTarget) {
    const acc = await this.prisma.socialAccount.findUnique({
      where: { id: t.accountId },
    });
    if (!acc) throw new Error('계정 정보가 없어요');
    const slot = SLOT_OF[t.channel as PostChannel];
    const ms = p.media.filter((m) => m.slot === slot);
    const files = await this.prisma.fileObject.findMany({
      where: { id: { in: ms.map((m) => m.fileId) } },
    });
    const media: PubMedia[] = ms.flatMap((m) => {
      const f = files.find((x) => x.id === m.fileId);
      return f
        ? [{ url: this.files.url(f.key), video: f.mime.startsWith('video') }]
        : [];
    });
    // 토큰은 계정(아이디)마다 찾아 쓴다: 매장 토큰, 없으면 본사 토큰
    if (t.channel === 'th') {
      if (!(await this.meta.thFor(acc.handle)))
        throw new Skip(`@${acc.handle} 스레드가 연결되지 않아 건너뛰었어요`);
      return this.meta.publishThreads(acc.handle, media, t.caption);
    }
    const kind =
      t.channel === 'reel' ? 'reel' : t.channel === 'story' ? 'story' : 'feed';
    // 위치 태그는 붙이지 않는다 (페이스북 페이지 ID 를 Meta 가 'Invalid parameter' 로 거절)
    return this.meta.publishInstagram(acc.handle, kind, media, t.caption);
  }
}

/** 할 일을 n개씩 동시에 (하나가 끝나면 다음 것) */
async function pool<T>(items: T[], n: number, fn: (x: T) => Promise<void>) {
  let i = 0;
  const worker = async () => {
    while (i < items.length) await fn(items[i++]);
  };
  await Promise.all(Array.from({ length: Math.min(n, items.length) }, worker));
}
