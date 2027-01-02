import {
  ForbiddenException,
  BadRequestException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import type { ExternalAccount, Prisma } from '@prisma/client';
import { CONN_KINDS, type ConnField } from '@the-besir/shared';
import { AuditService } from '../audit/audit.service';
import { JobsService } from '../jobs/jobs.service';
import type { AuthUser } from '../auth/auth.types';
import { decryptField, encryptField } from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';
import { igTokenKind } from '../mkt/meta-rules';
import type { ConnectionDto, RecheckDto, TokenDto } from './connections.dto';
import { closedStoreIds } from '../common/closed-stores';
import {
  cleanCode,
  igAuthUrl,
  INVITE_DAYS,
  makeInvite,
  makeState,
  oauthCallback,
  readInvite,
  readState,
  thAuthUrl,
  type OauthKind,
  type OauthState,
} from './ig-oauth';

/** 기록에 남길 사람 (Meta 가 돌아올 때는 로그인 없이 state 에서 꺼낸다) */
type Actor = Pick<AuthUser, 'id' | 'kind'>;

/** 운영사(더비서) 계정: 브랜드 직원에게 보이지 않고 운영사만 바꾼다 (오픈업: 대표 개인 휴대폰 번호) */
const OPERATOR_KINDS: readonly string[] = ['openub'];

/** 응답용. 비밀번호(secret)·OAuth 토큰은 절대 내보내지 않고 저장 여부만 알린다 */
function view(
  a: ExternalAccount,
  stores: Map<string, string>,
  linked: Linked[] = [],
) {
  return {
    linked,
    id: a.id,
    kind: a.kind,
    scope: a.scope,
    storeName: a.scope === 'hq' ? null : (stores.get(a.scope) ?? '(없는 매장)'),
    username: a.username,
    hasPassword: !!a.secret,
    hasToken: !!(a.oauth as { accessToken?: string } | null)?.accessToken,
    /** 토큰을 어떻게 받았는지: 로그인(OAuth) · 붙여 넣기 */
    via:
      (a.oauth as { via?: string } | null)?.via === 'oauth' ? 'oauth' : 'token',
    config: (a.config ?? {}) as Record<string, string>,
    status: a.status,
    message: a.message,
    checkedAt: a.checkedAt,
    updatedAt: a.updatedAt,
  };
}

/** 토큰 확인 때 비어 있던 매장 링크를 채운 결과 */
type Linked = { storeId: string; store: string; key: string; url: string };

/** 매장 이름에서 '점' · 괄호를 뺀 짧은 이름 (경기광주점 → 경기광주) */
/** 'm.kiwoompaypos.co.kr/login' · 'https://…/' → 'https://m.kiwoompaypos.co.kr' */
export function siteOrigin(v: string) {
  try {
    const u = new URL(/^https?:\/\//i.test(v) ? v : `https://${v}`);
    if (!/^https?:$/.test(u.protocol) || !u.hostname.includes('.'))
      throw new Error();
    return u.origin;
  } catch {
    throw new BadRequestException(
      '접속 사이트 주소를 확인해 주세요. 예: https://m.kiwoompaypos.co.kr',
    );
  }
}

export function shortStoreName(name: string): string {
  return name
    .replace(/\(.*?\)/g, '')
    .replace(/\s+/g, '')
    .replace(/점$/, '');
}

/**
 * 페이지 이름 · 인스타 이름에 매장 짧은 이름이 들어간 짝을 찾는다.
 * 양쪽 모두 하나씩만 맞을 때만 짝짓는다(애매하면 건드리지 않음). 긴 이름이 먼저 맞게 한다(광주 < 경기광주).
 */
export function matchPagesToStores(
  pages: { handle: string; label: string }[],
  stores: { id: string; name: string }[],
): { storeId: string; handle: string }[] {
  const cand = stores
    .map((s) => ({ id: s.id, key: shortStoreName(s.name) }))
    .filter((s) => s.key.length >= 2);
  const pick = new Map<string, string[]>(); // handle → storeIds
  for (const p of pages) {
    const label = p.label.replace(/\s+/g, '');
    const hit = cand.filter((s) => label.includes(s.key));
    // 더 긴 이름에 포함되는 짧은 이름은 뺀다 (경기광주 가 맞으면 광주 는 버림)
    const best = hit.filter(
      (s) => !hit.some((o) => o !== s && o.key.includes(s.key)),
    );
    pick.set(
      p.handle,
      best.map((s) => s.id),
    );
  }
  const byStore = new Map<string, string[]>();
  for (const [h, ids] of pick)
    if (ids.length === 1)
      byStore.set(ids[0], [...(byStore.get(ids[0]) ?? []), h]);
  return [...byStore].flatMap(([storeId, hs]) =>
    hs.length === 1 ? [{ storeId, handle: hs[0] }] : [],
  );
}

const igHandleOf = (u?: string) =>
  (
    String(u ?? '').match(/instagram\.com\/([A-Za-z0-9._]+)/)?.[1] ?? ''
  ).toLowerCase();
const thHandleOf = (u?: string) =>
  (
    String(u ?? '').match(/threads\.(?:net|com)\/@?([A-Za-z0-9._]+)/)?.[1] ?? ''
  ).toLowerCase();
const igUrl = (h: string) => `https://www.instagram.com/${h}/`;
const thUrl = (h: string) => `https://www.threads.net/@${h}`;

/** 외부 계정 연동 정보 (DESIGN.md 7.4). 비밀번호는 encryptField 로 암호화해 둔다 */
@Injectable()
export class ConnectionsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly jobs: JobsService,
  ) {}

  private async storeNames() {
    const s = await this.prisma.store.findMany({
      select: { id: true, name: true },
    });
    return new Map(s.map((x) => [x.id, x.name]));
  }

  /** 오픈업은 운영사(더비서) 계정이라 운영사에게만 보인다 */
  async list(actor?: AuthUser) {
    const [rows, stores] = await Promise.all([
      this.prisma.externalAccount.findMany({
        where:
          actor && actor.kind !== 'OPERATOR'
            ? { kind: { notIn: [...OPERATOR_KINDS] } }
            : undefined,
        orderBy: [{ kind: 'asc' }, { createdAt: 'asc' }],
      }),
      this.storeNames(),
    ]);
    // 폐업 매장 계정은 매장 메뉴에서만 보인다
    const closed = new Set(await closedStoreIds(this.prisma));
    return rows.filter((a) => !closed.has(a.scope)).map((a) => view(a, stores));
  }

  async save(actor: AuthUser, d: ConnectionDto) {
    if (OPERATOR_KINDS.includes(d.kind) && actor.kind !== 'OPERATOR')
      throw new ForbiddenException('운영사 계정만 바꿀 수 있어요.');
    const def = CONN_KINDS[d.kind];
    if (def.scope === 'hq' && d.scope !== 'hq') {
      throw new BadRequestException(`${def.label}는 본사 계정 하나만 둬요.`);
    }
    if (def.scope === 'store' && d.scope === 'hq')
      throw new BadRequestException('매장을 골라 주세요.');
    if (d.scope !== 'hq') {
      const s = await this.prisma.store.findUnique({ where: { id: d.scope } });
      if (!s) throw new BadRequestException('매장을 골라 주세요.');
    }
    // 정의된 칸만 남긴다
    const config: Record<string, string> = {};
    for (const f of def.fields as readonly ConnField[]) {
      if (f.storeOnly && d.scope === 'hq') continue;
      const v = d.config?.[f.key]?.trim();
      if (!v && f.optional) continue;
      if (!v) throw new BadRequestException(`${f.label}을(를) 넣어 주세요.`);
      if (f.options && !f.options.some((o) => o.value === v)) {
        throw new BadRequestException(`${f.label}을(를) 확인해 주세요.`);
      }
      // 사이트 주소는 https://호스트 만 남긴다 (뒤 경로 · 슬래시 없이)
      if (d.kind === 'kiwoom_pos' && f.key === 'site') {
        config.site = siteOrigin(v);
        continue;
      }
      config[f.key] = v;
    }
    const password = d.password?.trim() ? d.password : undefined;
    const prev = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: d.kind, scope: d.scope } },
    });
    // 오픈업은 비밀번호 없이 휴대폰 인증번호로 로그인한다
    if (d.kind !== 'openub' && !prev?.secret && !password) {
      throw new BadRequestException('비밀번호를 넣어 주세요.');
    }
    // 공식 토큰이 있는 계정(인스타 · 스레드)은 토큰 확인 결과와 토큰이 다루는 계정 목록을 그대로 둔다
    const hasToken = !!(prev?.oauth as { accessToken?: string } | null)
      ?.accessToken;
    const handles = (prev?.config as Record<string, string> | null)?.handles;
    const data = {
      username: d.username.trim(),
      config: (handles
        ? { ...config, handles }
        : config) as Prisma.InputJsonValue,
      ...(password ? { secret: encryptField(password) } : {}),
      // 바뀌었으니 다시 확인해야 한다
      ...(hasToken
        ? {}
        : { status: 'unchecked', message: null, checkedAt: null }),
    };
    const a = await this.prisma.externalAccount.upsert({
      where: { kind_scope: { kind: d.kind, scope: d.scope } },
      create: { kind: d.kind, scope: d.scope, ...data },
      update: data,
    });
    // 매장 POS 계정을 넣으면 그 매장은 그 POS 로 매출을 받는다 (매장 정보의 POS 종류 · 매장코드를 맞춘다)
    if (d.scope !== 'hq' && (d.kind === 'kiwoom_pos' || d.kind === 'okpos')) {
      await this.prisma.store.update({
        where: { id: d.scope },
        data: {
          posVendor: d.kind === 'kiwoom_pos' ? 'kiwoom' : 'okpos',
          ...(config.storeCode ? { posStoreId: config.storeCode } : {}),
        },
      });
    }
    await this.audit.log({
      actor,
      action: prev ? 'connection.update' : 'connection.create',
      target: 'ExternalAccount',
      targetId: a.id,
      // 비밀번호는 값 없이 바뀌었는지만 남긴다
      diff: {
        kind: a.kind,
        scope: a.scope,
        username: a.username,
        config,
        passwordChanged: !!password,
      },
    });
    return view(a, await this.storeNames());
  }

  async remove(actor: AuthUser, id: string) {
    const a = await this.prisma.externalAccount.findUnique({ where: { id } });
    if (!a) throw new NotFoundException('연동 정보를 찾을 수 없어요.');
    if (OPERATOR_KINDS.includes(a.kind) && actor.kind !== 'OPERATOR')
      throw new ForbiddenException('운영사 계정만 지울 수 있어요.');
    await this.prisma.externalAccount.delete({ where: { id } });
    // 맥미니 브라우저에 남은 그 계정 로그인(프로필)도 지운다
    const prefix =
      a.kind === 'naver_place'
        ? 'naver'
        : a.kind === 'instagram'
          ? 'instagram'
          : null;
    if (prefix)
      await this.jobs
        .enqueue(
          'profile.delete',
          { scope: a.scope, profile: `${prefix}/${a.scope}` },
          { maxAttempts: 3, priority: 0 },
        )
        .catch(() => undefined);
    await this.audit.log({
      actor,
      action: 'connection.delete',
      target: 'ExternalAccount',
      targetId: id,
      diff: { kind: a.kind, scope: a.scope, username: a.username },
    });
    return { ok: true };
  }

  /**
   * 공식 API 토큰 저장. 본사 · 매장마다 넣을 수 있다.
   * 인스타 = 인스타 로그인 토큰(IGAA…, 계정 하나) 또는 페이스북 토큰(EAA…, 페이지에 연결된 비즈니스 계정 전부), 스레드 = 계정마다.
   * 저장하기 전에 Meta 에 물어 토큰이 살아 있는지 확인하고, 결과를 status · message 에 남긴다.
   */
  async saveToken(actor: AuthUser, d: TokenDto) {
    return this.putToken(actor, d.kind, d.scope, d.accessToken.trim());
  }

  private async putToken(
    actor: Actor,
    kind: 'instagram' | 'threads',
    scope: string,
    token: string,
    o: { expiresAt?: string; via?: 'oauth'; igIds?: string[] } = {},
  ) {
    if (scope !== 'hq') {
      const s = await this.prisma.store.findUnique({ where: { id: scope } });
      if (!s) throw new BadRequestException('매장을 골라 주세요.');
    }
    const check = await verifyMetaToken(kind, token, o.igIds);
    const prev = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind, scope } },
    });
    const data = {
      config: withHandles(prev?.config, check),
      oauth: {
        ...((prev?.oauth ?? {}) as Record<string, unknown>),
        accessToken: encryptField(token),
        savedAt: new Date().toISOString(),
        refreshedAt: undefined,
        expiresAt: o.expiresAt,
        via: o.via,
        igIds: o.igIds,
      } as Prisma.InputJsonValue,
      status: check.ok ? 'connected' : 'login_failed',
      message: check.message,
      checkedAt: new Date(),
    };
    const a = await this.prisma.externalAccount.upsert({
      where: { kind_scope: { kind, scope } },
      create: {
        kind,
        scope,
        username: check.username ?? null,
        ...data,
      },
      update: {
        ...data,
        ...(prev?.username && o.via !== 'oauth'
          ? {}
          : { username: check.username ?? prev?.username ?? null }),
      },
    });
    await this.audit.log({
      actor,
      action: o.via === 'oauth' ? 'connection.oauth' : 'connection.token',
      target: 'ExternalAccount',
      targetId: a.id,
      diff: { kind: a.kind, scope: a.scope, ok: check.ok },
    });
    const linked = await this.autoLink(actor, kind, scope, check);
    return view(a, await this.storeNames(), linked);
  }

  // ───────── 인스타 · 스레드 로그인 (OAuth): 본사 공식 계정과 매장마다
  // 인스타 토큰은 그 매장 칸에(본사 공식 계정은 본사 인스타를 같이 쓰는 매장 칸에, 본사 칸에는 페이스북 토큰이 있다),
  // 스레드 토큰은 그 칸(본사 · 매장)에 저장한다. 로그인한 매장은 본사 토큰 대신 이 토큰만 쓴다(meta.client).

  private oauthApp(kind: OauthKind) {
    // 라이트 · 엘케이빌더와 같은 이름: META_IG_* · META_TH_*
    const p = kind === 'threads' ? 'META_TH' : 'META_IG';
    const id = process.env[`${p}_APP_ID`]?.trim();
    const secret = process.env[`${p}_APP_SECRET`]?.trim();
    if (!id || !secret)
      throw new BadRequestException(
        `서버에 ${kind === 'threads' ? '스레드' : '인스타'} 앱 정보(${p}_APP_ID · ${p}_APP_SECRET)가 없어요.`,
      );
    // 인스타 새 앱(2026~)은 통합 로그인: 구성 ID 가 있으면 비즈니스용 페이스북 로그인 창을 쓴다
    const configId =
      kind === 'instagram'
        ? process.env.META_IG_CONFIG_ID?.trim() || null
        : null;
    return { id, secret, configId };
  }
  private get stateSecret() {
    return process.env.JWT_SECRET ?? '';
  }

  /** 인스타 · 스레드 로그인 주소. serverUrl 은 API_URL 이 없을 때 요청에서 읽은 이 서버 주소 */
  async oauthUrl(
    actor: AuthUser,
    scope: string,
    kind: OauthKind,
    serverUrl: string,
  ) {
    if (scope !== 'hq') {
      const s = await this.prisma.store.findUnique({ where: { id: scope } });
      if (!s) throw new BadRequestException('매장을 골라 주세요.');
    }
    return this.authUrl(actor, scope, kind, serverUrl);
  }

  private authUrl(
    actor: Actor,
    scope: string,
    kind: OauthKind,
    serverUrl: string,
    invite?: string,
  ) {
    const app = this.oauthApp(kind);
    const back = oauthCallback(process.env.API_URL || serverUrl, kind);
    const state = makeState(this.stateSecret, {
      uid: actor.id,
      ukind: actor.kind,
      scope,
      kind,
      redirect: back,
      invite,
    });
    if (app.configId)
      return {
        url: `https://www.facebook.com/dialog/oauth?${new URLSearchParams({
          client_id: app.id,
          config_id: app.configId,
          override_default_response_type: 'true',
          redirect_uri: back,
          response_type: 'code',
          state,
          // 브라우저의 페이스북 계정으로 바로 넘어가지 않고 로그인 방법(인스타 계정 포함)을 고르게 한다
          prompt: 'login',
        })}`,
      };
    return {
      url:
        kind === 'threads'
          ? thAuthUrl(app.id, back, state)
          : igAuthUrl(app.id, back, state),
    };
  }

  /**
   * Meta 가 돌아온 곳(로그인 없이 불림): code → 토큰 → 저장. 돌아갈 관리자 화면 주소를 돌려준다
   */
  async oauthReturn(
    chRaw: string,
    code: string | undefined,
    state: string | undefined,
    error?: string,
  ) {
    // 사장님 공유 링크로 시작했으면 그 링크 화면으로 돌아간다
    let inv: { base: string; token: string } | null = null;
    try {
      const s0 = state ? readState(this.stateSecret, state) : null;
      if (s0?.invite)
        inv = { base: new URL(s0.redirect).origin, token: s0.invite };
    } catch {
      /* 아래에서 다시 확인한다 */
    }
    const back = (q: string) =>
      inv
        ? `${inv.base}/api/v1/meta-oauth/invite/${encodeURIComponent(inv.token)}?${q}`
        : `${(process.env.ADMIN_URL ?? '').replace(/\/$/, '')}/mkt/acct?${q}`;
    const ch = chRaw === 'th' ? 'th' : chRaw === 'ig' ? 'ig' : null;
    if (!ch) return back('meta_error=channel');
    if (error || !code || !state)
      return back(
        `meta_error=${encodeURIComponent(error ?? 'denied')}&ch=${ch}`,
      );
    let st: OauthState;
    try {
      st = readState(this.stateSecret, state);
    } catch (e) {
      return back(
        `meta_error=${encodeURIComponent((e as Error).message)}&ch=${ch}`,
      );
    }
    if ((st.kind === 'threads' ? 'th' : 'ig') !== ch)
      return back(`meta_error=state&ch=${ch}`);
    try {
      const a = await this.oauthExchange(st, code);
      return back(
        `meta_ok=${ch}&msg=${encodeURIComponent(a.message ?? '연결했어요')}`,
      );
    } catch (e) {
      return back(
        `meta_error=${encodeURIComponent((e as Error).message.slice(0, 160))}&ch=${ch}`,
      );
    }
  }

  // ───────── 사장님 공유 링크: 관리자 로그인 없이 매장 인스타 · 스레드 로그인

  /** 매장 칸의 공유 링크 (7일). 사장님이 열어 인스타 · 스레드로 로그인하면 그 매장 칸에 저장된다 */
  async inviteLink(actor: AuthUser, scope: string, serverUrl: string) {
    const s = await this.prisma.store.findUnique({ where: { id: scope } });
    if (!s) throw new BadRequestException('매장을 골라 주세요.');
    const t = makeInvite(this.stateSecret, {
      uid: actor.id,
      ukind: actor.kind,
      scope,
    });
    await this.audit.log({
      actor,
      action: 'connection.invite',
      target: 'Store',
      targetId: scope,
      diff: { store: s.name, days: INVITE_DAYS },
    });
    return {
      url: `${(process.env.API_URL || serverUrl).replace(/\/$/, '')}/api/v1/meta-oauth/invite/${encodeURIComponent(t)}`,
      expiresAt: new Date(readInvite(this.stateSecret, t).e).toISOString(),
    };
  }

  /** 공유 링크의 로그인 버튼: Meta 로그인 주소 */
  inviteStart(token: string, kindRaw: string, serverUrl: string) {
    const iv = readInvite(this.stateSecret, token);
    const kind: OauthKind = kindRaw === 'threads' ? 'threads' : 'instagram';
    return this.authUrl(
      { id: iv.uid, kind: iv.ukind as Actor['kind'] },
      iv.scope,
      kind,
      serverUrl,
      token,
    );
  }

  /** 공유 링크 화면 (사장님 휴대폰). 매장 이름 · 인스타 · 스레드 로그인 상태 · 결과 안내 */
  async invitePage(
    token: string,
    q: { meta_ok?: string; meta_error?: string; ch?: string; msg?: string },
  ) {
    let iv: ReturnType<typeof readInvite>;
    try {
      iv = readInvite(this.stateSecret, token);
    } catch (e) {
      return invHtml({ error: (e as Error).message });
    }
    const s = await this.prisma.store.findUnique({ where: { id: iv.scope } });
    if (!s)
      return invHtml({ error: '매장을 찾지 못했어요. 본사에 문의해 주세요.' });
    const L = await this.prisma.externalAccount.findMany({
      where: { scope: iv.scope, kind: { in: ['instagram', 'threads'] } },
    });
    const st = (k: string) => {
      const a = L.find((x) => x.kind === k);
      const o = a?.oauth as { via?: string; accessToken?: string } | null;
      if (!a || o?.via !== 'oauth' || !o.accessToken) return null;
      return {
        username: a.username,
        ok: a.status === 'connected',
        message: a.message,
      };
    };
    const ch = q.ch === 'th' ? '스레드' : '인스타';
    return invHtml({
      store: s.name,
      token,
      ig: st('instagram'),
      th: st('threads'),
      until: new Date(iv.e),
      notice: q.meta_ok
        ? { ok: true, text: `${ch} 연결을 마쳤어요. ${q.msg ?? ''}`.trim() }
        : q.meta_error
          ? {
              ok: false,
              text: `${ch} 연결이 안 됐어요: ${q.meta_error === 'access_denied' || q.meta_error === 'denied' ? '로그인 · 허용을 취소했어요' : q.meta_error}`,
            }
          : null,
    });
  }

  /** 돌려받은 code → 짧은 토큰 → 60일 토큰으로 바꿔 저장 */
  private async oauthExchange(st: OauthState, code: string) {
    const { scope, kind } = st;
    const actor: Actor = { id: st.uid, kind: st.ukind as Actor['kind'] };
    const app = this.oauthApp(kind);
    if (app.configId)
      return this.igUnified(actor, scope, app, code, st.redirect);
    const th = kind === 'threads';
    const name = th ? '스레드' : '인스타';
    const r = await fetch(
      th
        ? 'https://graph.threads.net/oauth/access_token'
        : 'https://api.instagram.com/oauth/access_token',
      {
        method: 'POST',
        headers: { 'content-type': 'application/x-www-form-urlencoded' },
        body: new URLSearchParams({
          client_id: app.id,
          client_secret: app.secret,
          grant_type: 'authorization_code',
          redirect_uri: st.redirect,
          code: cleanCode(code),
        }),
      },
    );
    const j = (await r.json().catch(() => ({}))) as {
      access_token?: string;
      data?: { access_token?: string }[];
      error_message?: string;
      error?: { message?: string };
    };
    const short = j.access_token ?? j.data?.[0]?.access_token;
    if (!r.ok || !short)
      throw new BadRequestException(
        `${name} 연결 실패: ${j.error_message ?? j.error?.message ?? r.status}`,
      );
    const q = new URLSearchParams({
      grant_type: th ? 'th_exchange_token' : 'ig_exchange_token',
      client_secret: app.secret,
      access_token: short,
    });
    const r2 = await fetch(
      `https://graph.${th ? 'threads.net' : 'instagram.com'}/access_token?${q}`,
    );
    const l = (await r2.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error?: { message?: string };
    };
    if (!r2.ok || !l.access_token)
      throw new BadRequestException(
        `${name} 장기 토큰 받기 실패: ${l.error?.message ?? r2.status}`,
      );
    return this.putToken(actor, kind, scope, l.access_token, {
      via: 'oauth',
      expiresAt: l.expires_in
        ? new Date(Date.now() + l.expires_in * 1000).toISOString()
        : undefined,
    });
  }

  /**
   * 구성 ID 로그인(비즈니스용 페이스북 로그인): code → 토큰(짧으면 60일로, 시스템 사용자 토큰이면 만료 없음) →
   * 허용한 인스타 계정 번호(assigned_instagram_accounts · debug_token granular_scopes · 페이지) → 저장
   */
  private async igUnified(
    actor: Actor,
    scope: string,
    a: { id: string; secret: string },
    code: string,
    redirect: string,
  ) {
    const q = (o: Record<string, string>) => new URLSearchParams(o).toString();
    const fail = (e: unknown) =>
      new BadRequestException(`인스타 연결 실패: ${(e as Error).message}`);
    try {
      let tok = await fbJson<{ access_token: string; expires_in?: number }>(
        `${FBV}/oauth/access_token?${q({
          client_id: a.id,
          client_secret: a.secret,
          redirect_uri: redirect,
          code: cleanCode(code),
        })}`,
      );
      if (tok.expires_in && tok.expires_in < 30 * 86_400)
        tok = await fbJson<{ access_token: string; expires_in?: number }>(
          `${FBV}/oauth/access_token?${q({
            grant_type: 'fb_exchange_token',
            client_id: a.id,
            client_secret: a.secret,
            fb_exchange_token: tok.access_token,
          })}`,
        );
      const t = tok.access_token;
      const dbg = await fbJson<{
        data?: {
          expires_at?: number;
          granular_scopes?: { scope: string; target_ids?: string[] }[];
        };
      }>(
        `${FBV}/debug_token?${q({ input_token: t, access_token: `${a.id}|${a.secret}` })}`,
      ).catch(() => ({ data: undefined }));
      const igIds = [
        ...new Set([
          ...(await assignedIg(t)),
          ...(dbg.data?.granular_scopes ?? [])
            .filter((g) => /^instagram_/.test(g.scope))
            .flatMap((g) => g.target_ids ?? []),
        ]),
      ];
      if (!igIds.length)
        throw new BadRequestException(
          '허용한 인스타 계정이 없어요. 다시 로그인하고 이 매장(본사) 인스타 계정을 골라 주세요.',
        );
      const now = Date.now();
      const exp = tok.expires_in
        ? now + tok.expires_in * 1000
        : dbg.data?.expires_at
          ? dbg.data.expires_at * 1000
          : 0;
      return await this.putToken(actor, 'instagram', scope, t, {
        via: 'oauth',
        igIds,
        expiresAt: exp ? new Date(exp).toISOString() : undefined,
      });
    } catch (e) {
      if (e instanceof BadRequestException) throw e;
      throw fail(e);
    }
  }

  /** 저장된 토큰을 Meta 에 다시 물어본다 (페이지에 매장 인스타를 새로 연결한 뒤 목록 새로 고침) */
  async recheckToken(actor: AuthUser, d: RecheckDto) {
    const prev = await this.prisma.externalAccount.findUnique({
      where: { kind_scope: { kind: d.kind, scope: d.scope } },
    });
    const token = decryptField(
      (prev?.oauth as { accessToken?: string } | null)?.accessToken,
    );
    if (!prev || !token) throw new NotFoundException('저장된 토큰이 없어요.');
    const check = await verifyMetaToken(
      d.kind,
      token,
      (prev.oauth as { igIds?: string[] } | null)?.igIds ?? [],
    );
    const a = await this.prisma.externalAccount.update({
      where: { id: prev.id },
      data: {
        config: withHandles(prev.config, check),
        status: check.ok ? 'connected' : 'login_failed',
        message: check.message,
        checkedAt: new Date(),
        ...(prev.username || !check.username
          ? {}
          : { username: check.username }),
      },
    });
    await this.audit.log({
      actor,
      action: 'connection.token.recheck',
      target: 'ExternalAccount',
      targetId: a.id,
      diff: { kind: a.kind, scope: a.scope, ok: check.ok },
    });
    const linked = await this.autoLink(actor, d.kind, d.scope, check);
    return view(a, await this.storeNames(), linked);
  }

  /**
   * 토큰이 다루는 계정으로 비어 있는 매장 링크를 채운다. 이미 있는 링크는 바꾸지 않는다.
   * - 본사 페이스북 토큰: 페이지 이름 · 인스타 이름에 매장 이름이 들어간 계정을 그 매장 인스타 링크로
   * - 매장 줄 토큰(스레드 · 인스타 로그인): 그 계정을 그 매장 링크로
   */
  private async autoLink(
    actor: Actor,
    kind: 'instagram' | 'threads',
    scope: string,
    check: VerifyResult,
  ): Promise<Linked[]> {
    if (!check.ok) return [];
    const key = kind === 'instagram' ? 'insta' : 'threads';
    const handleOf = kind === 'instagram' ? igHandleOf : thHandleOf;
    const urlOf = kind === 'instagram' ? igUrl : thUrl;
    const stores = await this.prisma.store.findMany({
      select: { id: true, name: true, links: true },
    });
    const linkOf = (s: (typeof stores)[number]) =>
      ((s.links ?? {}) as Record<string, string>)[key];
    const used = new Set(
      stores.map((s) => handleOf(linkOf(s))).filter(Boolean),
    );
    let pairs: { storeId: string; handle: string }[] = [];
    if (scope !== 'hq') {
      const h = check.username?.toLowerCase();
      const s = stores.find((x) => x.id === scope);
      if (h && s && !linkOf(s) && !used.has(h))
        pairs = [{ storeId: s.id, handle: h }];
    } else if (kind === 'instagram' && check.pages?.length) {
      pairs = matchPagesToStores(
        check.pages.filter((p) => !used.has(p.handle)),
        stores.filter((s) => !linkOf(s)),
      );
    }
    const out: Linked[] = [];
    for (const p of pairs) {
      const s = stores.find((x) => x.id === p.storeId)!;
      const links = {
        ...((s.links ?? {}) as Record<string, string>),
        [key]: urlOf(p.handle),
      };
      await this.prisma.store.update({ where: { id: s.id }, data: { links } });
      await this.audit.log({
        actor,
        action: 'store.link.auto',
        target: 'Store',
        targetId: s.id,
        diff: { [key]: links[key] },
      });
      out.push({ storeId: s.id, store: s.name, key, url: links[key] });
    }
    return out;
  }
}

const FBV = 'https://graph.facebook.com/v21.0';
async function fbJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = (await r.json().catch(() => ({}))) as T & {
    error?: { message?: string };
  };
  if (!r.ok) throw new Error(j.error?.message ?? String(r.status));
  return j;
}
/** 시스템 사용자 · 통합 로그인 토큰에 붙은 인스타 계정 번호 */
async function assignedIg(token: string): Promise<string[]> {
  const j = await fbJson<{ data?: { id: string }[] }>(
    `${FBV}/me/assigned_instagram_accounts?fields=id&access_token=${encodeURIComponent(token)}`,
  ).catch(() => ({ data: [] as { id: string }[] }));
  return (j.data ?? []).map((a) => a.id);
}
async function igName(token: string, id: string) {
  const j = await fbJson<{ username?: string }>(
    `${FBV}/${id}?fields=username&access_token=${encodeURIComponent(token)}`,
  ).catch(() => null);
  return j?.username?.toLowerCase() ?? null;
}

/** 토큰이 다루는 인스타 · 스레드 계정을 config.handles(쉼표로 이은 아이디)에 남긴다. 확인에 실패하면 이전 목록을 둔다 */
function withHandles(
  prev: Prisma.JsonValue | undefined,
  check: { ok: boolean; handles?: string[] },
): Prisma.InputJsonValue {
  const base = (prev ?? {}) as Record<string, string>;
  return check.ok && check.handles
    ? { ...base, handles: check.handles.join(',').toLowerCase() }
    : base;
}

/** Meta 토큰 확인: 인스타 로그인 토큰 · 스레드는 내 아이디, 페이스북 토큰은 연결된 비즈니스 계정 목록 */
type VerifyResult = {
  ok: boolean;
  message: string;
  username?: string;
  handles?: string[];
  /** 본사 페이스북 토큰: 페이지마다 인스타 아이디와 이름(페이지 이름 + 인스타 이름) */
  pages?: { handle: string; label: string }[];
};

async function verifyMetaToken(
  kind: 'instagram' | 'threads',
  token: string,
  igIds: string[] = [],
): Promise<VerifyResult> {
  const t = encodeURIComponent(token);
  try {
    // 로그인(OAuth)에서 고른 인스타 계정이 있으면 그 계정만 본다
    if (kind === 'instagram' && igIds.length) {
      const igs: string[] = [];
      for (const id of igIds) {
        const u = await igName(token, id);
        if (u && !igs.includes(u)) igs.push(u);
      }
      return igs.length
        ? {
            ok: true,
            message: `${igs.map((x) => `@${x}`).join(', ')} 연결됨`,
            handles: igs,
            ...(igs.length === 1 ? { username: igs[0] } : {}),
          }
        : { ok: false, message: '허용한 인스타 계정을 찾지 못했어요' };
    }
    if (kind === 'threads') {
      const r = await fetch(
        `https://graph.threads.net/v1.0/me?fields=username&access_token=${t}`,
      );
      const j = (await r.json().catch(() => ({}))) as {
        username?: string;
        error?: { message?: string };
      };
      return r.ok && j.username
        ? {
            ok: true,
            message: `@${j.username} 연결됨`,
            username: j.username,
            handles: [j.username],
          }
        : {
            ok: false,
            message: `토큰 확인 실패: ${j.error?.message ?? r.status}`,
          };
    }
    if (igTokenKind(token) === 'ig_login') {
      const r = await fetch(
        `https://graph.instagram.com/v21.0/me?fields=user_id,username,account_type&access_token=${t}`,
      );
      const j = (await r.json().catch(() => ({}))) as {
        username?: string;
        account_type?: string;
        error?: { message?: string };
      };
      if (!r.ok || !j.username)
        return {
          ok: false,
          message: `토큰 확인 실패: ${j.error?.message ?? r.status}`,
        };
      return j.account_type === 'PERSONAL'
        ? {
            ok: false,
            message: `@${j.username} 은 개인 계정이에요. 인스타 앱에서 프로페셔널(비즈니스 · 크리에이터) 계정으로 바꿔 주세요`,
            username: j.username,
          }
        : {
            ok: true,
            message: `@${j.username} 연결됨`,
            username: j.username,
            handles: [j.username],
          };
    }
    const r = await fetch(
      `https://graph.facebook.com/v21.0/me/accounts?fields=name,instagram_business_account{username,name}&limit=100&access_token=${t}`,
    );
    const j = (await r.json().catch(() => ({}))) as {
      data?: {
        name?: string;
        instagram_business_account?: { username: string; name?: string };
      }[];
      error?: { message?: string };
    };
    if (!r.ok)
      return {
        ok: false,
        message: `토큰 확인 실패: ${j.error?.message ?? r.status}`,
      };
    const igs = (j.data ?? []).flatMap((p) =>
      p.instagram_business_account
        ? [p.instagram_business_account.username]
        : [],
    );
    // 구성 ID 로그인(페이스북 창)으로 허용한 인스타: 페이지 없이 계정 번호로 찾는다
    const ids = [...new Set([...(await assignedIg(token)), ...igIds])];
    for (const id of ids) {
      const u = await igName(token, id);
      if (u && !igs.includes(u)) igs.push(u);
    }
    return igs.length
      ? {
          ok: true,
          message: `인스타 ${igs.length}개 연결: ${igs.map((x) => `@${x}`).join(', ')}`,
          handles: igs,
          pages: (j.data ?? []).flatMap((p) =>
            p.instagram_business_account
              ? [
                  {
                    handle: p.instagram_business_account.username.toLowerCase(),
                    label: `${p.name ?? ''} ${p.instagram_business_account.name ?? ''}`,
                  },
                ]
              : [],
          ),
          ...(igs.length === 1 ? { username: igs[0] } : {}),
        }
      : {
          ok: false,
          message:
            '토큰은 맞지만 페이지에 연결된 인스타 비즈니스 계정이 없어요',
        };
  } catch (e) {
    return {
      ok: false,
      message: `Meta 에 연결하지 못했어요: ${(e as Error).message}`,
    };
  }
}

const esc = (v: string | null | undefined) =>
  String(v ?? '').replace(
    /[&<>"']/g,
    (c) =>
      ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[
        c
      ]!,
  );

type InvSt = {
  username: string | null;
  ok: boolean;
  message: string | null;
} | null;

/** 사장님 공유 링크 화면 (휴대폰 한 장) */
export function invHtml(d: {
  error?: string;
  store?: string;
  token?: string;
  ig?: InvSt;
  th?: InvSt;
  until?: Date;
  notice?: { ok: boolean; text: string } | null;
}) {
  const row = (name: string, kind: string, v: InvSt | undefined) => `
    <div class="row">
      <div class="h"><b>${name}</b>${
        v
          ? `<span class="${v.ok ? 'ok' : 'bad'}">${v.ok ? '연결됨' : '확인 필요'}${v.username ? ` · @${esc(v.username)}` : ''}</span>`
          : '<span class="off">아직 안 함</span>'
      }</div>
      ${v && !v.ok && v.message ? `<p class="m">${esc(v.message)}</p>` : ''}
      <a class="btn ${kind}" href="${esc(d.token)}/start?kind=${kind}">${v ? `${name}로 다시 로그인` : `${name}로 로그인`}</a>
    </div>`;
  const until = d.until
    ? d.until.toLocaleDateString('ko-KR', {
        timeZone: 'Asia/Seoul',
        month: 'long',
        day: 'numeric',
      })
    : '';
  const body = d.error
    ? `<h1>링크를 열 수 없어요</h1><p class="m">${esc(d.error)}</p>`
    : `<h1>${esc(d.store)}</h1>
       <p class="lead">매장 인스타그램 · 스레드 계정으로 로그인하면 본사 관리 화면에 바로 연결돼요. 게시물 올리기 · 댓글 답글에 쓰여요.</p>
       ${d.notice ? `<p class="note ${d.notice.ok ? 'ok' : 'bad'}">${esc(d.notice.text)}</p>` : ''}
       ${row('인스타그램', 'instagram', d.ig)}
       ${row('스레드', 'threads', d.th)}
       <p class="foot">매장 계정으로 로그인해 주세요. 로그인 화면에서 다른 계정이 나오면 계정을 바꿔 주세요. 비밀번호는 본사에 전달되지 않아요.${until ? ` 이 링크는 ${until}까지 쓸 수 있어요.` : ''}</p>`;
  // 링크 주소가 …/invite/<토큰> 이라 버튼의 상대 주소 <토큰>/start 는 …/invite/<토큰>/start 가 된다
  return `<!doctype html><html lang="ko"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex">
<title>${esc(d.store ?? '계정 연결')} · 계정 연결</title>
<style>
*{box-sizing:border-box}body{margin:0;font-family:-apple-system,BlinkMacSystemFont,'Pretendard','Apple SD Gothic Neo',sans-serif;background:#f4f5f7;color:#191c20}
main{max-width:420px;margin:0 auto;padding:32px 20px 48px}
h1{font-size:24px;margin:0 0 8px}.lead{color:#5b616b;line-height:1.55;margin:0 0 20px}
.row{background:#fff;border-radius:16px;padding:18px;margin-bottom:12px}
.h{display:flex;justify-content:space-between;align-items:center;margin-bottom:12px;font-size:16px}
.h span{font-size:14px}.ok{color:#1a7f37}.bad{color:#cf222e}.off{color:#8a9099}
.m{color:#cf222e;font-size:13px;line-height:1.5;margin:0 0 12px}
.btn{display:block;text-align:center;text-decoration:none;color:#fff;font-weight:600;padding:14px;border-radius:12px;font-size:16px}
.btn.instagram{background:linear-gradient(90deg,#f58529,#dd2a7b,#8134af)}.btn.threads{background:#111}
.note{padding:12px 14px;border-radius:12px;font-size:14px;line-height:1.5;margin:0 0 16px}
.note.ok{background:#e6f4ea}.note.bad{background:#fdecea}
.foot{color:#8a9099;font-size:13px;line-height:1.6;margin-top:20px}
</style></head><body><main>${body}</main></body></html>`;
}
