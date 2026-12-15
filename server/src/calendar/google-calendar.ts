import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { createSign } from 'node:crypto';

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
const b64u = (s: string | Buffer) =>
  Buffer.from(s)
    .toString('base64')
    .replace(/=+$/, '')
    .replace(/\+/g, '-')
    .replace(/\//g, '_');

/**
 * 구글 캘린더 연동 (서비스 계정). 본사 캘린더를 서비스 계정 이메일에 "일정 변경" 권한으로 공유해 두면
 * 서버가 그 캘린더를 읽고 쓴다. GOOGLE_CALENDAR_ID · GOOGLE_SA_EMAIL · GOOGLE_SA_KEY 가 모두 있어야 켜진다.
 */
@Injectable()
export class GoogleCalendar {
  private readonly logger = new Logger(GoogleCalendar.name);
  private token: { v: string; exp: number } | null = null;

  constructor(private readonly config: ConfigService) {}

  private get cfg() {
    const id = this.config.get<string>('GOOGLE_CALENDAR_ID');
    const email = this.config.get<string>('GOOGLE_SA_EMAIL');
    // 환경 변수에는 줄바꿈을 \n 으로 넣는 경우가 많다
    const key = this.config.get<string>('GOOGLE_SA_KEY')?.replace(/\\n/g, '\n');
    return id && email && key ? { id, email, key } : null;
  }

  get enabled() {
    return !!this.cfg;
  }
  get calendarId() {
    return this.cfg?.id ?? null;
  }

  private async accessToken() {
    const c = this.cfg;
    if (!c) throw new Error('구글 캘린더가 연결되지 않았어요.');
    if (this.token && this.token.exp > Date.now() + 60_000) return this.token.v;
    const now = Math.floor(Date.now() / 1000);
    const head = b64u(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const body = b64u(
      JSON.stringify({
        iss: c.email,
        scope: 'https://www.googleapis.com/auth/calendar',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
      }),
    );
    const sig = b64u(
      createSign('RSA-SHA256').update(`${head}.${body}`).sign(c.key),
    );
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${head}.${body}.${sig}`,
      }),
    });
    const j = (await r.json()) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!r.ok || !j.access_token)
      throw new Error(`구글 로그인 실패: ${j.error_description ?? r.status}`);
    this.token = {
      v: j.access_token,
      exp: Date.now() + (j.expires_in ?? 3600) * 1000,
    };
    return this.token.v;
  }

  private async call<T>(
    path: string,
    init: { method?: string; body?: unknown } = {},
  ): Promise<T> {
    const c = this.cfg!;
    const r = await fetch(`${API}/${encodeURIComponent(c.id)}/events${path}`, {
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
