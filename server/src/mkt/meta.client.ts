import { Injectable } from '@nestjs/common';
import { decryptField } from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';

/**
 * Meta 공식 API (Instagram Graph · Threads). 토큰은 ExternalAccount(kind instagram | threads, scope hq).oauth.accessToken
 * 에 서버 키로 암호화해 둔다(DESIGN.md 7.4). 토큰이 없으면 null 을 돌려주고 호출하지 않는다.
 */
@Injectable()
export class MetaClient {
  constructor(private readonly prisma: PrismaService) {}

  async token(kind: 'instagram' | 'threads', scope = 'hq') {
    const a = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind, scope } },
      select: { oauth: true, status: true },
    });
    const enc = (a?.oauth as { accessToken?: string } | null)?.accessToken;
    return enc && a?.status !== 'revoked' ? decryptField(enc) : null;
  }

  private async get<T>(url: string): Promise<T> {
    const r = await fetch(url);
    const j = (await r.json().catch(() => ({}))) as T & {
      error?: { message?: string };
    };
    if (!r.ok)
      throw new Error(`Meta ${r.status}: ${j.error?.message ?? '응답 없음'}`);
    return j;
  }

  private async post(url: string, params: Record<string, string>) {
    const r = await fetch(url, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams(params),
    });
    const j = (await r.json().catch(() => ({}))) as {
      id?: string;
      error?: { message?: string };
    };
    if (!r.ok || !j.id)
      throw new Error(`Meta ${r.status}: ${j.error?.message ?? '응답 없음'}`);
    return j.id;
  }

  /** 인스타 댓글에 답글. 토큰이 없으면 null */
  async replyInstagram(commentId: string, message: string) {
    const t = await this.token('instagram');
    if (!t) return null;
    return this.post(
      `https://graph.facebook.com/v21.0/${encodeURIComponent(commentId)}/replies`,
      { message, access_token: t },
    );
  }

  /** 스레드 댓글에 답글 (만들기 → 게시 두 단계). 토큰이 없으면 null */
  async replyThreads(replyToId: string, text: string) {
    const t = await this.token('threads');
    if (!t) return null;
    const c = await this.post('https://graph.threads.net/v1.0/me/threads', {
      media_type: 'TEXT',
      text,
      reply_to_id: replyToId,
      access_token: t,
    });
    return this.post('https://graph.threads.net/v1.0/me/threads_publish', {
      creation_id: c,
      access_token: t,
    });
  }

  // ───────── 게시물 올리기

  private igIds: { at: number; map: Map<string, string> } | null = null;

  /** 본사 페이스북 토큰으로 관리하는 인스타 비즈니스 계정: 아이디 → 인스타 사용자 id (10분 보관) */
  private async igUserId(token: string, handle: string) {
    if (!this.igIds || Date.now() - this.igIds.at > 600_000) {
      const map = new Map<string, string>();
      let url: string | null =
        `${FB}/me/accounts?fields=instagram_business_account{id,username}&limit=100&access_token=${encodeURIComponent(token)}`;
      while (url) {
        const j: {
          data?: {
            instagram_business_account?: { id: string; username: string };
          }[];
          paging?: { next?: string };
        } = await this.get(url);
        for (const p of j.data ?? []) {
          const ig = p.instagram_business_account;
          if (ig) map.set(ig.username.toLowerCase(), ig.id);
        }
        url = j.paging?.next ?? null;
      }
      this.igIds = { at: Date.now(), map };
    }
    const id = this.igIds.map.get(handle.toLowerCase());
    if (!id)
      throw new Error(
        `@${handle} 인스타 계정이 본사 페이스북 페이지에 연결되어 있지 않아요 (비즈니스 계정 · 페이지 연결 필요)`,
      );
    return id;
  }

  /** 컨테이너가 다 처리될 때까지 기다린다 (영상은 몇 분 걸릴 수 있다) */
  private async waitReady(
    url: string,
    field: 'status_code' | 'status',
    ms = 300_000,
  ) {
    const until = Date.now() + ms;
    for (;;) {
      const j = await this.get<Record<string, string | undefined>>(url);
      const st = j[field];
      if (!st || st === 'FINISHED' || st === 'PUBLISHED') return;
      if (st === 'ERROR' || st === 'EXPIRED')
        throw new Error(
          `미디어 처리 실패 (${st}${j.error_message ? `: ${j.error_message}` : ''})`,
        );
      if (Date.now() > until) throw new Error('미디어 처리가 너무 오래 걸려요');
      await sleep(5000);
    }
  }

  /**
   * 인스타 게시물 · 릴스 · 스토리 올리기. 본사 페이스북 토큰(instagram, hq) 하나로 연결된 모든 매장 계정에 올린다.
   * media: 공개 주소. 게시물은 사진 1장이면 단일, 여러 장이면 캐러셀(최대 10)
   */
  async publishInstagram(
    handle: string,
    kind: 'feed' | 'reel' | 'story',
    media: PubMedia[],
    caption: string,
  ): Promise<Published> {
    const t = await this.token('instagram');
    if (!t) throw new Error('인스타 토큰이 없어요 (계정 · 로그인에서 연결)');
    if (!media.length) throw new Error('올릴 사진 · 영상이 없어요');
    const ig = await this.igUserId(t, handle);
    const mk = async (p: Record<string, string>) => {
      const id = await this.post(`${FB}/${ig}/media`, {
        ...p,
        access_token: t,
      });
      await this.waitReady(
        `${FB}/${id}?fields=status_code&access_token=${encodeURIComponent(t)}`,
        'status_code',
      );
      return id;
    };
    const one = (m: PubMedia): Record<string, string> =>
      m.video ? { video_url: m.url } : { image_url: m.url };
    let creation: string;
    if (kind === 'reel') {
      const v = media.find((m) => m.video);
      if (!v) throw new Error('릴스는 영상이 있어야 해요');
      creation = await mk({ media_type: 'REELS', video_url: v.url, caption });
    } else if (kind === 'story') {
      creation = await mk({ media_type: 'STORIES', ...one(media[0]) });
    } else if (media.length === 1) {
      creation = await mk({
        ...(media[0].video ? { media_type: 'REELS' } : {}),
        ...one(media[0]),
        caption,
      });
    } else {
      const children: string[] = [];
      for (const m of media.slice(0, 10))
        children.push(
          await mk({
            is_carousel_item: 'true',
            ...(m.video ? { media_type: 'VIDEO' } : {}),
            ...one(m),
          }),
        );
      creation = await mk({
        media_type: 'CAROUSEL',
        children: children.join(','),
        caption,
      });
    }
    const id = await this.post(`${FB}/${ig}/media_publish`, {
      creation_id: creation,
      access_token: t,
    });
    const p = await this.get<{ permalink?: string }>(
      `${FB}/${id}?fields=permalink&access_token=${encodeURIComponent(t)}`,
    ).catch(() => ({ permalink: undefined }));
    return { id, url: p.permalink ?? null };
  }

  /** 스레드 올리기. 스레드 토큰은 계정마다 따로다: ExternalAccount(threads, scope = hq 또는 매장 id) */
  async publishThreads(
    scope: string,
    media: PubMedia[],
    text: string,
  ): Promise<Published> {
    const t = await this.token('threads', scope);
    if (!t) throw new Error('스레드 토큰이 없어요 (계정 · 로그인에서 연결)');
    const mk = async (p: Record<string, string>) => {
      const id = await this.post(`${TH}/me/threads`, { ...p, access_token: t });
      await this.waitReady(
        `${TH}/${id}?fields=status,error_message&access_token=${encodeURIComponent(t)}`,
        'status',
      );
      return id;
    };
    const one = (m: PubMedia): Record<string, string> =>
      m.video
        ? { media_type: 'VIDEO', video_url: m.url }
        : { media_type: 'IMAGE', image_url: m.url };
    const txt = text.slice(0, 500);
    let creation: string;
    if (!media.length) creation = await mk({ media_type: 'TEXT', text: txt });
    else if (media.length === 1)
      creation = await mk({ ...one(media[0]), text: txt });
    else {
      const children: string[] = [];
      for (const m of media.slice(0, 10))
        children.push(await mk({ ...one(m), is_carousel_item: 'true' }));
      creation = await mk({
        media_type: 'CAROUSEL',
        children: children.join(','),
        text: txt,
      });
    }
    const id = await this.post(`${TH}/me/threads_publish`, {
      creation_id: creation,
      access_token: t,
    });
    const p = await this.get<{ permalink?: string }>(
      `${TH}/${id}?fields=permalink&access_token=${encodeURIComponent(t)}`,
    ).catch(() => ({ permalink: undefined }));
    return { id, url: p.permalink ?? null };
  }
}

const FB = 'https://graph.facebook.com/v21.0';
const TH = 'https://graph.threads.net/v1.0';
const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export interface PubMedia {
  url: string;
  video: boolean;
}
export interface Published {
  id: string;
  url: string | null;
}
