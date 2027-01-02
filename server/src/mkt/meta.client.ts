import { Injectable, Logger } from '@nestjs/common';
import { decryptField, encryptField } from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  FB_API as FB,
  IG_API,
  TH_API as TH,
  hasPlace,
  igTokenKind,
  pageRef,
  refreshUrl,
  scopeOrder,
  shouldRefresh,
  tokenKindOf,
  type IgPlace,
} from './meta-rules';

/** 토큰으로 다룰 수 있는 인스타 계정 하나 */
export interface IgConn {
  /** 토큰이 저장된 곳: hq 또는 storeId */
  scope: string;
  /** graph.facebook.com (페이스북 토큰) 또는 graph.instagram.com (인스타 로그인 토큰) */
  base: string;
  token: string;
  igId: string;
  username: string;
  /** 이 계정이 연결된 페이스북 페이지에 주소가 있으면 그 장소 (위치 태그 자동) */
  page?: IgPlace | null;
}

type PageLoc = { street?: string; city?: string; latitude?: number };

/** 토큰으로 다룰 수 있는 스레드 계정 하나 */
export interface ThConn {
  scope: string;
  token: string;
  username: string;
}

interface Oauth {
  accessToken?: string;
  savedAt?: string;
  refreshedAt?: string;
  expiresAt?: string;
  /** 인스타 · 스레드 로그인(OAuth)으로 받은 토큰 */
  via?: 'oauth';
  /** 구성 ID 로그인(페이스북 창)에서 허용한 인스타 계정 번호: 페이지에 안 붙은 계정도 찾게 */
  igIds?: string[];
}

/**
 * Meta 공식 API (Instagram Graph · Threads). 토큰은 ExternalAccount(kind instagram | threads, scope hq 또는 storeId).oauth.accessToken
 * 에 서버 키로 암호화해 둔다(DESIGN.md 7.4). 매장마다 토큰을 넣을 수 있고, 본사 페이스북 토큰 하나로 여러 매장 계정을 묶어도 된다.
 * 계정(아이디)마다 어느 토큰으로 다룰지 찾아 쓴다. 토큰이 없는 계정은 null 을 돌려주고 호출하지 않는다(맥미니 브라우저가 맡는다).
 */
@Injectable()
export class MetaClient {
  private readonly logger = new Logger(MetaClient.name);

  constructor(private readonly prisma: PrismaService) {}

  /** 저장된 토큰들 (폐기 표시된 것 제외), 매장 토큰 먼저 */
  private async tokens(kind: 'instagram' | 'threads') {
    const L = await this.prisma.externalAccount.findMany({
      where: { kind, status: { not: 'revoked' } },
      select: { scope: true, oauth: true, updatedAt: true, username: true },
    });
    return L.flatMap((a) => {
      const o = a.oauth as Oauth | null;
      const t = decryptField(o?.accessToken);
      return t
        ? [
            {
              scope: a.scope,
              token: t,
              at: a.updatedAt.getTime(),
              igIds: o?.igIds ?? [],
              oauth: o?.via === 'oauth',
              username: a.username?.replace(/^@/, '').toLowerCase() ?? null,
            },
          ]
        : [];
    }).sort((a, b) => scopeOrder(a.scope, b.scope));
  }

  /**
   * 로그인(OAuth)한 칸의 계정 → 그 칸. 이 계정은 다른 토큰(본사 페이스북 토큰 등)으로 다루지 않는다.
   * 로그인 토큰이 만료 · 오류여도 본사 토큰으로 몰래 넘어가지 않는다(다시 로그인하거나 연결을 해제하면 본사 토큰으로 돌아간다)
   */
  private oauthOwners(
    T: { scope: string; oauth: boolean; username: string | null }[],
  ) {
    const m = new Map<string, string>();
    for (const t of T) if (t.oauth && t.username) m.set(t.username, t.scope);
    return m;
  }

  /** 이 토큰이 저장돼 있는지 (맥미니로 넘길지 판단용) */
  async hasToken(kind: 'instagram' | 'threads', scope: string) {
    return (await this.tokens(kind)).some((t) => t.scope === scope);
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

  // ───────── 계정 찾기

  private igCache: {
    sig: string;
    at: number;
    conns: IgConn[];
    errors: { scope: string; message: string }[];
  } | null = null;

  /** 토큰 하나가 다루는 인스타 계정들 */
  async igAccountsOf(
    scope: string,
    token: string,
    igIds: string[] = [],
  ): Promise<IgConn[]> {
    const tk = encodeURIComponent(token);
    if (igTokenKind(token) === 'ig_login') {
      const me = await this.get<{
        user_id?: string;
        id: string;
        username: string;
      }>(`${IG_API}/me?fields=user_id,username&access_token=${tk}`);
      return [
        {
          scope,
          base: IG_API,
          token,
          igId: me.user_id ?? me.id,
          username: me.username.toLowerCase(),
        },
      ];
    }
    const out: IgConn[] = [];
    // 로그인(OAuth)에서 고른 계정이 있으면 그 계정만 다룬다 (같은 사람이 관리하는 다른 매장 페이지는 건드리지 않게)
    let url: string | null = igIds.length
      ? null
      : `${FB}/me/accounts?fields=id,name,location,instagram_business_account{id,username}&limit=100&access_token=${tk}`;
    while (url) {
      const j: {
        data?: {
          id: string;
          name?: string;
          location?: PageLoc;
          instagram_business_account?: { id: string; username: string };
        }[];
        paging?: { next?: string };
      } = await this.get(url);
      for (const p of j.data ?? []) {
        const ig = p.instagram_business_account;
        if (ig)
          out.push({
            scope,
            base: FB,
            token,
            igId: ig.id,
            username: ig.username.toLowerCase(),
            page: hasPlace(p.location)
              ? { id: p.id, name: p.name ?? null }
              : null,
          });
      }
      url = j.paging?.next ?? null;
    }
    // 구성 ID 로그인(페이스북 창)으로 허용한 인스타: 페이지 없이 계정 번호로 찾는다
    const assigned = igIds.length
      ? { data: [] as { id: string }[] }
      : await this.get<{ data?: { id: string }[] }>(
          `${FB}/me/assigned_instagram_accounts?fields=id&access_token=${tk}`,
        ).catch(() => ({ data: [] as { id: string }[] }));
    const more = [
      ...new Set([...(assigned.data ?? []).map((a) => a.id), ...igIds]),
    ].filter((id) => !out.some((c) => c.igId === id));
    for (const id of more) {
      const me = await this.get<{ id: string; username?: string }>(
        `${FB}/${id}?fields=id,username&access_token=${tk}`,
      ).catch(() => null);
      if (me?.username)
        out.push({
          scope,
          base: FB,
          token,
          igId: me.id,
          username: me.username.toLowerCase(),
          page: null,
        });
    }
    return out;
  }

  /**
   * 토큰으로 다룰 수 있는 인스타 계정 전부 (10분 보관, 토큰이 바뀌면 바로 다시 찾는다).
   * 같은 계정이 여러 토큰에서 보이면 매장 토큰을 쓴다.
   */
  async igConnections() {
    const T = await this.tokens('instagram');
    const sig = T.map((t) => `${t.scope}:${t.at}`).join('|');
    if (
      this.igCache &&
      this.igCache.sig === sig &&
      Date.now() - this.igCache.at < 600_000
    )
      return this.igCache;
    const conns: IgConn[] = [];
    const errors: { scope: string; message: string }[] = [];
    const own = this.oauthOwners(T);
    for (const t of T) {
      try {
        for (const c of await this.igAccountsOf(t.scope, t.token, t.igIds)) {
          const o = own.get(c.username);
          if (o && o !== t.scope) continue;
          if (!conns.some((x) => x.username === c.username)) conns.push(c);
        }
      } catch (e) {
        errors.push({
          scope: t.scope,
          message: (e as Error).message.slice(0, 300),
        });
      }
    }
    this.igCache = { sig, at: Date.now(), conns, errors };
    return this.igCache;
  }

  async igFor(handle: string) {
    const h = handle.replace(/^@/, '').toLowerCase();
    return (
      (await this.igConnections()).conns.find((c) => c.username === h) ?? null
    );
  }

  private thCache: {
    sig: string;
    at: number;
    conns: ThConn[];
    errors: { scope: string; message: string }[];
  } | null = null;

  /** 토큰이 있는 스레드 계정 전부 (아이디는 Meta 에 물어 확인, 10분 보관) */
  async thConnections() {
    const T = await this.tokens('threads');
    const sig = T.map((t) => `${t.scope}:${t.at}`).join('|');
    if (
      this.thCache &&
      this.thCache.sig === sig &&
      Date.now() - this.thCache.at < 600_000
    )
      return this.thCache;
    const conns: ThConn[] = [];
    const errors: { scope: string; message: string }[] = [];
    const own = this.oauthOwners(T);
    for (const t of T) {
      try {
        const me = await this.get<{ username: string }>(
          `${TH}/me?fields=username&access_token=${encodeURIComponent(t.token)}`,
        );
        const u = me.username.toLowerCase();
        const o = own.get(u);
        if (o && o !== t.scope) continue;
        conns.push({ scope: t.scope, token: t.token, username: u });
      } catch (e) {
        errors.push({
          scope: t.scope,
          message: (e as Error).message.slice(0, 300),
        });
      }
    }
    this.thCache = { sig, at: Date.now(), conns, errors };
    return this.thCache;
  }

  async thFor(handle: string) {
    const h = handle.replace(/^@/, '').toLowerCase();
    return (
      (await this.thConnections()).conns.find((c) => c.username === h) ?? null
    );
  }

  // ───────── 답글

  /** 인스타 댓글에 답글 (그 댓글이 달린 계정의 토큰으로). 토큰이 없으면 null */
  async replyInstagram(handle: string, commentId: string, message: string) {
    const c = await this.igFor(handle);
    if (!c) return null;
    return this.post(`${c.base}/${encodeURIComponent(commentId)}/replies`, {
      message,
      access_token: c.token,
    });
  }

  /**
   * 이 계정이 그 댓글에 이미 단 답글 (앱에서 직접 단 경우 등). 있으면 본문, 없으면 null.
   * 토큰이 없거나 확인에 실패하면 undefined (모름)
   */
  async ownReply(
    channel: 'ig' | 'th',
    handle: string,
    commentId: string,
  ): Promise<string | null | undefined> {
    const h = handle.replace(/^@/, '').toLowerCase();
    const c = channel === 'th' ? await this.thFor(h) : await this.igFor(h);
    if (!c) return undefined;
    const base = channel === 'th' ? TH : (c as IgConn).base;
    try {
      const r = await this.get<{
        data?: { username?: string; text?: string }[];
      }>(
        `${base}/${encodeURIComponent(commentId)}/replies?fields=username,text&access_token=${encodeURIComponent(c.token)}`,
      );
      const mine = (r.data ?? []).find((x) => x.username?.toLowerCase() === h);
      return mine ? (mine.text ?? '') : null;
    } catch (e) {
      this.logger.warn(
        `답글 확인 실패 (${channel} ${commentId}): ${(e as Error).message}`,
      );
      return undefined;
    }
  }

  /** 스레드 댓글에 답글 (만들기 → 게시 두 단계, 그 계정의 토큰으로). 토큰이 없으면 null */
  async replyThreads(handle: string, replyToId: string, text: string) {
    const c = await this.thFor(handle);
    if (!c) return null;
    const id = await this.post(`${TH}/me/threads`, {
      media_type: 'TEXT',
      text,
      reply_to_id: replyToId,
      access_token: c.token,
    });
    // 만든 답글이 처리될 때까지 기다렸다가 게시 (바로 게시하면 'resource does not exist')
    await this.waitReady(
      `${TH}/${id}?fields=status,error_message&access_token=${encodeURIComponent(c.token)}`,
      'status',
      120_000,
    );
    return this.publishTh(id, c.token);
  }

  /** 스레드 컨테이너 게시. 막 처리된 컨테이너가 아직 안 보인다고 하면 잠깐 뒤 다시 (3번까지) */
  private async publishTh(creation: string, token: string) {
    for (let i = 0; ; i++) {
      try {
        return await this.post(`${TH}/me/threads_publish`, {
          creation_id: creation,
          access_token: token,
        });
      } catch (e) {
        if (i >= 2 || !NOT_YET.test((e as Error).message)) throw e;
        await sleep(3000 * (i + 1));
      }
    }
  }

  // ───────── 게시물 올리기

  /** 컨테이너가 다 처리될 때까지 기다린다 (영상은 몇 분 걸릴 수 있다) */
  private async waitReady(
    url: string,
    field: 'status_code' | 'status',
    ms = 300_000,
  ) {
    const until = Date.now() + ms;
    const start = Date.now();
    for (;;) {
      // 막 만든 컨테이너는 몇 초 동안 '없다'고 나올 수 있다: 처음 30초는 기다렸다 다시 본다
      let j: Record<string, string | undefined>;
      try {
        j = await this.get<Record<string, string | undefined>>(url);
      } catch (e) {
        if (Date.now() - start < 30_000 && NOT_YET.test((e as Error).message)) {
          await sleep(2000);
          continue;
        }
        throw e;
      }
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
   * 인스타 게시물 · 릴스 · 스토리 올리기. 그 계정을 다루는 토큰(매장 토큰, 없으면 본사 페이스북 토큰)으로 올린다.
   * media: 공개 주소. 게시물은 사진 1장이면 단일, 여러 장이면 캐러셀(최대 10)
   */
  async publishInstagram(
    handle: string,
    kind: 'feed' | 'reel' | 'story',
    media: PubMedia[],
    caption: string,
    /** 위치 태그 장소 ID (주소가 있는 페이스북 페이지). 스토리에는 붙지 않는다 */
    placeId?: string | null,
  ): Promise<Published> {
    const c = await this.igFor(handle);
    if (!c)
      throw new Error(
        `@${handle} 인스타 토큰이 없어요 (계정 · 로그인 › 그 매장 › 인스타그램 › 공식 API 토큰)`,
      );
    if (!media.length) throw new Error('올릴 사진 · 영상이 없어요');
    const { base, token: t, igId: ig } = c;
    let note: string | null = null;
    const mk = async (p: Record<string, string>) => {
      let id: string;
      try {
        id = await this.post(`${base}/${ig}/media`, { ...p, access_token: t });
      } catch (e) {
        // 위치가 거절되면 위치 없이 다시 올리고 알려 준다
        // 페이지 ID 를 장소로 못 쓰면 Meta 는 'Invalid parameter' 만 돌려준다
        if (
          !p.location_id ||
          !/location|invalid parameter/i.test((e as Error).message)
        )
          throw e;
        note = `위치 태그를 붙이지 못했어요: ${(e as Error).message.slice(0, 200)}`;
        this.logger.warn(`@${handle} ${note}`);
        const { location_id: _drop, ...rest } = p;
        void _drop;
        id = await this.post(`${base}/${ig}/media`, {
          ...rest,
          access_token: t,
        });
      }
      await this.waitReady(
        `${base}/${id}?fields=status_code&access_token=${encodeURIComponent(t)}`,
        'status_code',
      );
      return id;
    };
    const one = (m: PubMedia): Record<string, string> =>
      m.video ? { video_url: m.url } : { image_url: m.url };
    const loc: Record<string, string> = placeId ? { location_id: placeId } : {};
    let creation: string;
    if (kind === 'reel') {
      const v = media.find((m) => m.video);
      if (!v) throw new Error('릴스는 영상이 있어야 해요');
      creation = await mk({
        media_type: 'REELS',
        video_url: v.url,
        caption,
        ...loc,
      });
    } else if (kind === 'story') {
      creation = await mk({ media_type: 'STORIES', ...one(media[0]) });
    } else if (media.length === 1) {
      creation = await mk({
        ...(media[0].video ? { media_type: 'REELS' } : {}),
        ...one(media[0]),
        caption,
        ...loc,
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
        ...loc,
      });
    }
    const id = await this.post(`${base}/${ig}/media_publish`, {
      creation_id: creation,
      access_token: t,
    });
    const p = await this.get<{ permalink?: string }>(
      `${base}/${id}?fields=permalink&access_token=${encodeURIComponent(t)}`,
    ).catch(() => ({ permalink: undefined }));
    return { id, url: p.permalink ?? null, note };
  }

  /**
   * 위치 태그로 쓸 장소 찾기: 페이스북 페이지 주소 · ID 를 받아 페이스북 토큰으로 이름 · 주소를 확인한다.
   * 페이스북 토큰이 없으면 숫자 ID 만 확인 없이 받는다.
   */
  async findPlace(input: string): Promise<IgPlace> {
    const ref = pageRef(input);
    if (!ref)
      throw new Error(
        '페이스북 페이지 주소(facebook.com/…)나 숫자 ID 를 넣어 주세요',
      );
    const fb = (await this.tokens('instagram')).find(
      (t) => igTokenKind(t.token) === 'facebook',
    );
    if (!fb) {
      if (ref.id) return { id: ref.id, name: null };
      throw new Error(
        '페이스북 토큰이 없어 이름 주소로는 찾을 수 없어요. 페이지의 숫자 ID 를 넣어 주세요 (페이지 › 정보 › 페이지 투명성)',
      );
    }
    const p = await this.get<{ id: string; name?: string; location?: PageLoc }>(
      `${FB}/${encodeURIComponent(ref.id ?? ref.name ?? '')}?fields=id,name,location&access_token=${encodeURIComponent(fb.token)}`,
    ).catch((e: Error) => {
      throw new Error(`페이지를 찾지 못했어요 (${e.message.slice(0, 150)})`);
    });
    if (!hasPlace(p.location))
      throw new Error(
        `'${p.name ?? p.id}' 페이지에 주소가 없어요. 페이스북 페이지 정보에 매장 주소를 넣은 뒤 다시 해 주세요`,
      );
    return { id: p.id, name: p.name ?? null };
  }

  /** 스레드 올리기. 그 계정(아이디)의 토큰으로 올린다 */
  async publishThreads(
    handle: string,
    media: PubMedia[],
    text: string,
  ): Promise<Published> {
    const c = await this.thFor(handle);
    if (!c)
      throw new Error(
        `@${handle} 스레드 토큰이 없어요 (계정 · 로그인 › 그 매장 › 스레드 › 공식 API 토큰)`,
      );
    const t = c.token;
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
    const id = await this.publishTh(creation, t);
    const p = await this.get<{ permalink?: string }>(
      `${TH}/${id}?fields=permalink&access_token=${encodeURIComponent(t)}`,
    ).catch(() => ({ permalink: undefined }));
    return { id, url: p.permalink ?? null };
  }

  // ───────── 토큰 연장

  /**
   * 60일짜리 토큰(인스타 로그인 · 스레드)을 만료 전에 새 토큰으로 바꿔 둔다 (매주).
   * 페이스북 페이지 토큰은 만료가 없어 건너뛴다. 실패하면 상태는 두고 message 에만 남긴다.
   */
  async refreshTokens() {
    const L = await this.prisma.externalAccount.findMany({
      where: {
        kind: { in: ['instagram', 'threads'] },
        status: { not: 'revoked' },
      },
    });
    let refreshed = 0;
    const failed: string[] = [];
    for (const a of L) {
      const o = (a.oauth ?? {}) as Oauth;
      const token = decryptField(o.accessToken);
      if (!token) continue;
      const tk = tokenKindOf(a.kind as 'instagram' | 'threads', token);
      // 구성 ID 로그인으로 받은 페이스북 사용자 토큰(60일)은 앱 키로 다시 받는다. 만료 없는 토큰(시스템 사용자)은 건너뛴다
      const appId = process.env.META_IG_APP_ID?.trim();
      const appSecret = process.env.META_IG_APP_SECRET?.trim();
      const url =
        tk === 'facebook' &&
        o.via === 'oauth' &&
        o.expiresAt &&
        appId &&
        appSecret
          ? `${FB}/oauth/access_token?${new URLSearchParams({
              grant_type: 'fb_exchange_token',
              client_id: appId,
              client_secret: appSecret,
              fb_exchange_token: token,
            })}`
          : refreshUrl(tk, token);
      if (!url || !shouldRefresh(o)) continue;
      try {
        const j = await this.get<{
          access_token?: string;
          expires_in?: number;
        }>(url);
        if (!j.access_token) throw new Error('새 토큰이 오지 않았어요');
        const now = new Date();
        await this.prisma.externalAccount.update({
          where: { id: a.id },
          data: {
            oauth: {
              ...o,
              accessToken: encryptField(j.access_token),
              refreshedAt: now.toISOString(),
              ...(j.expires_in
                ? {
                    expiresAt: new Date(
                      now.getTime() + j.expires_in * 1000,
                    ).toISOString(),
                  }
                : {}),
            },
          },
        });
        refreshed++;
      } catch (e) {
        const msg = `토큰 연장 실패: ${(e as Error).message}`.slice(0, 300);
        this.logger.warn(`${a.kind}/${a.scope} ${msg}`);
        failed.push(`${a.kind}/${a.scope}`);
        await this.prisma.externalAccount
          .update({
            where: { id: a.id },
            data: { message: msg, checkedAt: new Date() },
          })
          .catch(() => undefined);
      }
    }
    return { status: failed.length ? 'partial' : 'ok', refreshed, failed };
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
export interface PubMedia {
  url: string;
  video: boolean;
}
export interface Published {
  /** 올리긴 했지만 알릴 것 (위치 태그 실패 등) */
  note?: string | null;
  id: string;
  url: string | null;
}
/** 막 만든 컨테이너를 Meta 가 아직 못 찾을 때 나는 오류 */
const NOT_YET =
  /does not exist|cannot be loaded|not ready|Media ID is not available/i;
