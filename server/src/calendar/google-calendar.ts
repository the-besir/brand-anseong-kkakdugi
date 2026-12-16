import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  createHmac,
  createSign,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import { decryptField, encryptField } from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';
import {
  matchWords,
  pickBrandCal,
  toChoice,
  type CalChoice,
  type GCalItem,
} from './cal-pick';

/** 구글 캘린더 일정 (필요한 필드만) */
export interface GEvent {
  id: string;
  status?: string;
  summary?: string;
  location?: string;
  description?: string;
  colorId?: string;
  start: { date?: string; dateTime?: string; timeZone?: string };
  end: { date?: string; dateTime?: string; timeZone?: string };
}
export type GEventInput = Omit<GEvent, 'id' | 'status'>;

const API = 'https://www.googleapis.com/calendar/v3/calendars';
const LIST_API = 'https://www.googleapis.com/calendar/v3/users/me/calendarList';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
/** 일정 읽고 쓰기 + 캘린더 목록 보기만 (캘린더 만들기 · 지우기 · 공유 바꾸기는 못 한다) */
const SCOPES = [
  'https://www.googleapis.com/auth/calendar.events',
  'https://www.googleapis.com/auth/calendar.calendarlist.readonly',
];
const b64u = (s: string | Buffer) =>
  Buffer.from(s)
    .toString('base64')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

type Auth =
  | {
      mode: 'oauth';
      clientId: string;
      clientSecret: string;
      refresh: string;
      account: string | null;
    }
  | { mode: 'sa'; email: string; key: string };

/** Setting 'google.oauth': 본사 화면에서 구글 로그인으로 연결한 계정 (갱신 토큰은 암호화) */
const S_OAUTH = 'google.oauth';
/** Setting 'google.calendar': 화면에서 고르거나 자동으로 고른 캘린더 */
const S_CAL = 'google.calendar';

type OAuthSetting = {
  account: string | null;
  refresh: string; // encryptField
  by: string;
  at: string;
};

/**
 * 구글 캘린더 연동.
 * - oauth (기본): 본사 화면 캘린더 → [구글 계정 연결]로 구글 로그인 → 갱신 토큰을 DB 에 암호화해 둔다.
 *   필요한 환경변수는 OAuth 클라이언트 GOOGLE_OAUTH_CLIENT_ID · GOOGLE_OAUTH_CLIENT_SECRET (모든 브랜드 같은 값) 뿐이다.
 *   구글이 돌아오는 주소는 ADMIN_URL/cal/google 이라 OAuth 클라이언트의 승인된 리디렉션 URI 에 넣어 둬야 한다.
 *   쓸 캘린더: 연결한 계정 자신이 브랜드 계정이면 그 기본 캘린더, 아니면 공유받은 캘린더 중 브랜드 낱말
 *   (GOOGLE_CALENDAR_MATCH, 기본 안성깍두기 · anseongkkakdugi)이 맞는 것. 애매하면 캘린더 화면에서 고른다.
 * - sa (예비): 서비스 계정 GOOGLE_SA_EMAIL · GOOGLE_SA_KEY + GOOGLE_CALENDAR_ID. 화면 연결이 없을 때만 쓴다.
 * GOOGLE_CALENDAR_ID 를 넣으면 어느 방식이든 그 캘린더를 쓴다.
 */
@Injectable()
export class GoogleCalendar {
  private readonly logger = new Logger(GoogleCalendar.name);
  private token: { v: string; exp: number } | null = null;
  private calId: { v: string | null; at: number } | null = null;
  private authCache: { v: Auth | null; at: number } | null = null;

  constructor(
    private readonly config: ConfigService,
    private readonly prisma: PrismaService,
  ) {}

  private env(k: string) {
    return this.config.get<string>(k)?.trim() || '';
  }
  private get client() {
    const clientId = this.env('GOOGLE_OAUTH_CLIENT_ID');
    const clientSecret = this.env('GOOGLE_OAUTH_CLIENT_SECRET');
    return clientId && clientSecret ? { clientId, clientSecret } : null;
  }
  /** 구글 로그인으로 연결할 수 있는지 (OAuth 클라이언트가 서버에 있는지) */
  get canConnect() {
    return !!this.client;
  }
  get redirectUri() {
    return `${(process.env.ADMIN_URL ?? 'http://localhost:14001').replace(/\/$/, '')}/cal/google`;
  }
  private get words() {
    return matchWords(this.config.get<string>('GOOGLE_CALENDAR_MATCH'));
  }

  private async auth(): Promise<Auth | null> {
    if (this.authCache && Date.now() - this.authCache.at < 60_000)
      return this.authCache.v;
    let v: Auth | null = null;
    const c = this.client;
    if (c) {
      const s = await this.prisma.setting.findUnique({
        where: { key: S_OAUTH },
      });
      const o = s?.value as OAuthSetting | null;
      const refresh = o?.refresh ? decryptField(o.refresh) : null;
      if (refresh)
        v = { mode: 'oauth', ...c, refresh, account: o?.account ?? null };
    }
    if (!v) {
      const email = this.env('GOOGLE_SA_EMAIL');
      // 환경 변수에는 줄바꿈을 \n 으로 넣는 경우가 많다
      const key = this.env('GOOGLE_SA_KEY').replace(/\\n/g, '\n');
      if (email && key && this.env('GOOGLE_CALENDAR_ID'))
        v = { mode: 'sa', email, key };
    }
    this.authCache = { v, at: Date.now() };
    return v;
  }

  /** 구글과 연결돼 있는지 (캘린더를 아직 못 골랐어도 true) */
  async enabled() {
    return !!(await this.auth());
  }
  /** 연결 방식과 연결한 구글 계정 */
  async who() {
    const a = await this.auth();
    return {
      mode: a?.mode ?? null,
      account: a?.mode === 'oauth' ? a.account : (a?.email ?? null),
    };
  }

  private reset() {
    this.token = null;
    this.calId = null;
    this.authCache = null;
  }

  // ── 구글 로그인 (OAuth) ──────────────────────────────

  /** 가짜 요청을 막는 state: 누가(userId) · 언제까지, JWT_SECRET 으로 서명 */
  private sign(body: string) {
    return createHmac('sha256', process.env.JWT_SECRET ?? '')
      .update(`gcal:${body}`)
      .digest('base64url');
  }
  authUrl(userId: string) {
    const c = this.client;
    if (!c)
      throw new Error(
        '서버에 구글 OAuth 클라이언트(GOOGLE_OAUTH_CLIENT_ID · SECRET)가 없어요.',
      );
    const body = b64u(
      JSON.stringify({
        u: userId,
        e: Date.now() + 10 * 60_000,
        n: randomBytes(8).toString('hex'),
      }),
    );
    const q = new URLSearchParams({
      client_id: c.clientId,
      redirect_uri: this.redirectUri,
      response_type: 'code',
      scope: SCOPES.join(' '),
      access_type: 'offline',
      prompt: 'consent', // 갱신 토큰을 매번 새로 받는다
      include_granted_scopes: 'true',
      state: `${body}.${this.sign(body)}`,
    });
    return `https://accounts.google.com/o/oauth2/v2/auth?${q}`;
  }
  private checkState(state: string, userId: string) {
    const [body, sig] = state.split('.');
    const want = body ? this.sign(body) : '';
    if (
      !body ||
      !sig ||
      sig.length !== want.length ||
      !timingSafeEqual(Buffer.from(sig), Buffer.from(want))
    )
      throw new Error('연결 요청이 올바르지 않아요. 다시 눌러 주세요.');
    const j = JSON.parse(Buffer.from(body, 'base64url').toString()) as {
      u: string;
      e: number;
    };
    if (j.u !== userId)
      throw new Error('연결을 시작한 계정과 지금 로그인한 계정이 달라요.');
    if (j.e < Date.now())
      throw new Error('연결 시간이 지났어요. 다시 눌러 주세요.');
  }

  /** 구글이 돌려준 code 로 갱신 토큰을 받아 저장한다 */
  async connect(code: string, state: string, userId: string) {
    const c = this.client;
    if (!c) throw new Error('서버에 구글 OAuth 클라이언트가 없어요.');
    this.checkState(state, userId);
    const r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        code,
        client_id: c.clientId,
        client_secret: c.clientSecret,
        redirect_uri: this.redirectUri,
      }),
    });
    const j = (await r.json()) as {
      access_token?: string;
      refresh_token?: string;
      expires_in?: number;
      scope?: string;
      error?: string;
      error_description?: string;
    };
    if (!r.ok || !j.access_token)
      throw new Error(
        `구글 연결 실패: ${j.error_description ?? j.error ?? r.status}`,
      );
    if (!j.refresh_token)
      throw new Error('구글이 갱신 토큰을 주지 않았어요. 다시 연결해 주세요.');
    const granted = (j.scope ?? '').split(' ');
    if (!SCOPES.every((s) => granted.includes(s)))
      throw new Error(
        '캘린더 권한에 모두 체크해야 해요. 다시 연결하고 권한 화면에서 모두 허용해 주세요.',
      );
    // 연결한 계정 = 그 계정의 기본 캘린더 ID (이메일)
    const lr = await fetch(`${LIST_API}?minAccessRole=owner&maxResults=250`, {
      headers: { authorization: `Bearer ${j.access_token}` },
    });
    const list =
      ((await lr.json().catch(() => ({}))) as { items?: GCalItem[] }).items ??
      [];
    const account = list.find((x) => x.primary)?.id ?? null;
    const value: OAuthSetting = {
      account,
      refresh: encryptField(j.refresh_token),
      by: userId,
      at: new Date().toISOString(),
    };
    await this.prisma.$transaction([
      this.prisma.setting.upsert({
        where: { key: S_OAUTH },
        create: { key: S_OAUTH, value: value, updatedBy: userId },
        update: { value: value, updatedBy: userId },
      }),
      this.prisma.setting.deleteMany({ where: { key: S_CAL } }),
    ]);
    this.reset();
    this.token = {
      v: j.access_token,
      exp: Date.now() + (j.expires_in ?? 3600) * 1000,
    };
    return account;
  }

  /** 연결 끊기: 구글에도 토큰 취소를 알리고 저장한 것을 지운다 */
  async disconnect() {
    const s = await this.prisma.setting.findUnique({ where: { key: S_OAUTH } });
    const o = s?.value as OAuthSetting | null;
    const refresh = o?.refresh ? decryptField(o.refresh) : null;
    if (refresh)
      await fetch(
        `https://oauth2.googleapis.com/revoke?token=${encodeURIComponent(refresh)}`,
        { method: 'POST' },
      ).catch(() => undefined);
    await this.prisma.setting.deleteMany({
      where: { key: { in: [S_OAUTH, S_CAL] } },
    });
    this.reset();
    return o?.account ?? null;
  }

  // ── 접근 토큰 ─────────────────────────────────────

  /** 연결 확인: 구글에서 접근 토큰을 실제로 받아 본다 (키가 지워졌거나 토큰이 끊겼으면 여기서 오류) */
  async check() {
    await this.accessToken();
  }

  private async accessToken() {
    const a = await this.auth();
    if (!a) throw new Error('구글 캘린더가 연결되지 않았어요.');
    if (this.token && this.token.exp > Date.now() + 60_000) return this.token.v;
    let body: URLSearchParams;
    if (a.mode === 'oauth') {
      body = new URLSearchParams({
        grant_type: 'refresh_token',
        client_id: a.clientId,
        client_secret: a.clientSecret,
        refresh_token: a.refresh,
      });
    } else {
      const now = Math.floor(Date.now() / 1000);
      const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
      const claim = b64u(
        JSON.stringify({
          iss: a.email,
          scope: 'https://www.googleapis.com/auth/calendar',
          aud: TOKEN_URL,
          iat: now,
          exp: now + 3600,
        }),
      );
      const sig = b64u(
        createSign('RSA-SHA256').update(`${head}.${claim}`).sign(a.key),
      );
      body = new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${head}.${claim}.${sig}`,
      });
    }
    const r = await fetch(TOKEN_URL, {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body,
    });
    const j = (await r.json()) as {
      access_token?: string;
      expires_in?: number;
      error?: string;
      error_description?: string;
    };
    if (!r.ok || !j.access_token)
      throw new Error(
        j.error === 'invalid_grant' && a.mode === 'oauth'
          ? '구글 연결이 끊겼어요. 캘린더 화면에서 구글 계정을 다시 연결해 주세요.'
          : `구글 로그인 실패: ${j.error_description ?? j.error ?? r.status}`,
      );
    this.token = {
      v: j.access_token,
      exp: Date.now() + (j.expires_in ?? 3600) * 1000,
    };
    return this.token.v;
  }

  // ── 캘린더 고르기 ─────────────────────────────────

  /** 연결한 계정이 볼 수 있는 캘린더 (oauth 만. 서비스 계정은 공유받은 목록을 못 본다) */
  async calendars(): Promise<CalChoice[]> {
    if ((await this.auth())?.mode !== 'oauth') return [];
    const out: GCalItem[] = [];
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams({
        maxResults: '250',
        ...(pageToken ? { pageToken } : {}),
      });
      const r = await fetch(`${LIST_API}?${q}`, {
        headers: { authorization: `Bearer ${await this.accessToken()}` },
      });
      const j = (await r.json().catch(() => ({}))) as {
        items?: GCalItem[];
        nextPageToken?: string;
        error?: { message?: string };
      };
      if (!r.ok)
        throw new Error(`구글 캘린더 ${r.status}: ${j.error?.message ?? ''}`);
      out.push(...(j.items ?? []));
      pageToken = j.nextPageToken;
    } while (pageToken);
    const w = this.words;
    return out.map((c) => toChoice(c, w));
  }

  /**
   * 쓸 캘린더 ID. 환경변수 → 화면에서 고른 값 → (oauth) 목록에서 자동으로 고르기.
   * 자동으로 고르면 저장해 두고, 못 고르면 5분 동안은 다시 묻지 않는다.
   */
  async calendarId(): Promise<string | null> {
    const env = this.env('GOOGLE_CALENDAR_ID');
    if (env) return env;
    if (this.calId && (this.calId.v || Date.now() - this.calId.at < 300_000))
      return this.calId.v;
    const s = await this.prisma.setting.findUnique({ where: { key: S_CAL } });
    const saved = (s?.value as { id?: string } | null)?.id;
    if (saved) {
      this.calId = { v: saved, at: Date.now() };
      return saved;
    }
    let v: string | null = null;
    if ((await this.auth())?.mode === 'oauth') {
      const list = await this.calendars();
      const id = pickBrandCal(
        list.map((c) => ({
          id: c.id,
          summary: c.name,
          primary: c.primary,
          accessRole: c.writable ? 'writer' : 'reader',
        })),
        this.words,
      );
      if (id) {
        await this.save(id, 'auto');
        v = id;
        this.logger.log(`구글 캘린더 자동 연결: ${id}`);
      }
    }
    this.calId = { v, at: Date.now() };
    return v;
  }

  /** 화면에서 고른 캘린더 저장 (null 이면 지우고 다시 자동으로 고른다) */
  async save(id: string | null, by: string) {
    if (id)
      await this.prisma.setting.upsert({
        where: { key: S_CAL },
        create: { key: S_CAL, value: { id }, updatedBy: by },
        update: { value: { id }, updatedBy: by },
      });
    else await this.prisma.setting.deleteMany({ where: { key: S_CAL } });
    this.calId = null;
  }

  private async call<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    const id = await this.calendarId();
    if (!id)
      throw new Error(
        '쓸 구글 캘린더를 아직 못 골랐어요. 브랜드 캘린더를 더비서 계정에 공유했는지 확인하고, 캘린더 화면에서 골라 주세요.',
      );
    const r = await fetch(`${API}/${encodeURIComponent(id)}/events${path}`, {
      method: init.method ?? 'GET',
      headers: {
        authorization: `Bearer ${await this.accessToken()}`,
        ...(init.body ? { 'content-type': 'application/json' } : {}),
      },
      body: init.body ? JSON.stringify(init.body) : undefined,
    });
    if (r.status === 204 || r.status === 410) return undefined as T;
    const j = (await r.json().catch(() => ({}))) as T & {
      error?: { message?: string };
    };
    if (!r.ok)
      throw new Error(`구글 캘린더 ${r.status}: ${j.error?.message ?? ''}`);
    return j;
  }

  /** 기간 안 일정 (반복 일정은 하나씩 펼친다) */
  async list(from: Date, to: Date): Promise<GEvent[]> {
    const out: GEvent[] = [];
    let pageToken: string | undefined;
    do {
      const q = new URLSearchParams({
        timeMin: from.toISOString(),
        timeMax: to.toISOString(),
        singleEvents: 'true',
        orderBy: 'startTime',
        maxResults: '2500',
        ...(pageToken ? { pageToken } : {}),
      });
      const j = await this.call<{ items?: GEvent[]; nextPageToken?: string }>(
        `?${q}`,
      );
      out.push(...(j.items ?? []).filter((e) => e.status !== 'cancelled'));
      pageToken = j.nextPageToken;
    } while (pageToken);
    return out;
  }

  insert(e: GEventInput) {
    return this.call<GEvent>('', { method: 'POST', body: e });
  }
  patch(id: string, e: GEventInput) {
    return this.call<GEvent>(`/${encodeURIComponent(id)}`, {
      method: 'PATCH',
      body: e,
    });
  }
  async remove(id: string) {
    try {
      await this.call(`/${encodeURIComponent(id)}`, { method: 'DELETE' });
    } catch (err) {
      // 이미 지워진 일정이면 넘어간다
      if (!/ 404:/.test((err as Error).message)) throw err;
      this.logger.warn(`구글 일정 ${id} 은 이미 없어요`);
    }
  }
}
