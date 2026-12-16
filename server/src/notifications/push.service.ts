import { Injectable, Logger, type OnModuleDestroy } from '@nestjs/common';
import { createSign } from 'node:crypto';
import { connect, type ClientHttp2Session } from 'node:http2';
import { PrismaService } from '../prisma/prisma.service';
import {
  apnsPayload,
  deadToken,
  fcmMessage,
  IOS_BUNDLE,
  readJson,
  readPem,
  type PushApp,
  type PushMessage,
} from './push-rules';

const b64url = (v: string | Buffer) => Buffer.from(v).toString('base64url');

interface ServiceAccount {
  project_id: string;
  client_email: string;
  private_key: string;
}

/**
 * 앱 푸시. 앱 안 알림함(Notification)에 알림이 생길 때 같은 내용을 기기로 보낸다.
 * - iOS: APNs 에 직접 (APNS_KEY_ID · APNS_TEAM_ID · APNS_KEY = Apple 개발자 Keys 에서 받은 .p8)
 * - Android: Firebase Cloud Messaging HTTP v1 (FCM_SERVICE_ACCOUNT = Firebase 서비스 계정 JSON)
 * 키가 없는 쪽은 보내지 않는다(알림함에는 그대로 남는다). 받는 쪽에서 지운 앱의 토큰은 지운다.
 */
@Injectable()
export class PushService implements OnModuleDestroy {
  private readonly logger = new Logger(PushService.name);
  private readonly apnsKey = readPem(process.env.APNS_KEY);
  private readonly apnsKeyId = process.env.APNS_KEY_ID?.trim() ?? '';
  private readonly apnsTeam = process.env.APNS_TEAM_ID?.trim() ?? '';
  private readonly fcm = readJson<ServiceAccount>(
    process.env.FCM_SERVICE_ACCOUNT,
  );
  private apnsJwt: { at: number; v: string } | null = null;
  private fcmToken: { exp: number; v: string } | null = null;
  private sessions = new Map<string, ClientHttp2Session>();

  constructor(private readonly prisma: PrismaService) {}

  get status() {
    return {
      ios: !!(this.apnsKey && this.apnsKeyId && this.apnsTeam),
      android: !!this.fcm?.private_key,
    };
  }

  onModuleDestroy() {
    for (const s of this.sessions.values()) s.close();
  }

  // ───────── 기기

  /** 앱이 받은 기기 토큰을 로그인 사용자에게 붙인다 (같은 기기에 다른 사람이 로그인하면 옮긴다) */
  async register(
    userId: string,
    d: {
      platform: 'ios' | 'android';
      token: string;
      app: PushApp;
      sandbox?: boolean;
    },
  ) {
    await this.prisma.pushDevice.upsert({
      where: { token: d.token },
      create: {
        userId,
        platform: d.platform,
        token: d.token,
        app: d.app,
        sandbox: !!d.sandbox,
      },
      update: {
        userId,
        platform: d.platform,
        app: d.app,
        sandbox: !!d.sandbox,
      },
    });
    return { ok: true, sending: this.status[d.platform] };
  }

  count(userId: string) {
    return this.prisma.pushDevice.count({ where: { userId } });
  }

  /** 로그아웃: 이 기기로는 더 보내지 않는다 */
  async remove(userId: string, token: string) {
    await this.prisma.pushDevice.deleteMany({ where: { userId, token } });
  }

  // ───────── 보내기

  /** 사용자들의 기기 전부로. 실패해도 던지지 않는다(알림함은 이미 남았다) */
  async send(userIds: string[], n: PushMessage) {
    if (!userIds.length) return { sent: 0, failed: 0 };
    const st = this.status;
    if (!st.ios && !st.android) return { sent: 0, failed: 0 };
    const devices = await this.prisma.pushDevice.findMany({
      where: { userId: { in: userIds } },
    });
    let sent = 0;
    let failed = 0;
    await Promise.all(
      devices.map(async (d) => {
        const platform = d.platform === 'ios' ? 'ios' : 'android';
        if (!st[platform]) return;
        try {
          const r =
            platform === 'ios'
              ? await this.apns(
                  d.token,
                  (d.app as PushApp) || 'hq',
                  d.sandbox,
                  n,
                )
              : await this.fcmSend(d.token, n);
          if (r.ok) sent++;
          else {
            failed++;
            if (deadToken(platform, r.status, r.reason))
              await this.prisma.pushDevice
                .delete({ where: { id: d.id } })
                .catch(() => undefined);
            else
              this.logger.warn(`푸시 실패 ${platform} ${r.status} ${r.reason}`);
          }
        } catch (e) {
          failed++;
          this.logger.warn(`푸시 실패 ${platform}: ${(e as Error).message}`);
        }
      }),
    );
    return { sent, failed };
  }

  // ───────── APNs

  private apnsToken() {
    // Apple 은 20분~1시간마다 새 토큰을 바란다
    if (this.apnsJwt && Date.now() - this.apnsJwt.at < 40 * 60_000)
      return this.apnsJwt.v;
    const head = b64url(JSON.stringify({ alg: 'ES256', kid: this.apnsKeyId }));
    const body = b64url(
      JSON.stringify({
        iss: this.apnsTeam,
        iat: Math.floor(Date.now() / 1000),
      }),
    );
    const sig = createSign('SHA256')
      .update(`${head}.${body}`)
      .sign({ key: this.apnsKey!, dsaEncoding: 'ieee-p1363' });
    this.apnsJwt = { at: Date.now(), v: `${head}.${body}.${b64url(sig)}` };
    return this.apnsJwt.v;
  }

  private session(host: string) {
    const cur = this.sessions.get(host);
    if (cur && !cur.closed && !cur.destroyed) return cur;
    const s = connect(`https://${host}`);
    s.on('error', () => this.sessions.delete(host));
    s.on('close', () => this.sessions.delete(host));
    s.setTimeout(10 * 60_000, () => s.close());
    this.sessions.set(host, s);
    return s;
  }

  private apns(token: string, app: PushApp, sandbox: boolean, n: PushMessage) {
    const host = sandbox ? 'api.sandbox.push.apple.com' : 'api.push.apple.com';
    const body = JSON.stringify(apnsPayload(n));
    return new Promise<{ ok: boolean; status: number; reason: string }>(
      (resolve, reject) => {
        const req = this.session(host).request({
          ':method': 'POST',
          ':path': `/3/device/${token}`,
          authorization: `bearer ${this.apnsToken()}`,
          'apns-topic': IOS_BUNDLE[app] ?? IOS_BUNDLE.hq,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'content-type': 'application/json',
        });
        let status = 0;
        let data = '';
        req.setTimeout(15_000, () => req.close());
        req.on('response', (h) => (status = Number(h[':status'] ?? 0)));
        req.on('data', (c: Buffer) => (data += c.toString()));
        req.on('end', () => {
          let reason = '';
          try {
            reason =
              (JSON.parse(data || '{}') as { reason?: string }).reason ?? '';
          } catch {
            reason = data;
          }
          resolve({ ok: status === 200, status, reason });
        });
        req.on('error', reject);
        req.end(body);
      },
    );
  }

  // ───────── FCM

  private async fcmAccess() {
    if (this.fcmToken && this.fcmToken.exp - Date.now() > 5 * 60_000)
      return this.fcmToken.v;
    const sa = this.fcm!;
    const now = Math.floor(Date.now() / 1000);
    const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
    const body = b64url(
      JSON.stringify({
        iss: sa.client_email,
        scope: 'https://www.googleapis.com/auth/firebase.messaging',
        aud: 'https://oauth2.googleapis.com/token',
        iat: now,
        exp: now + 3600,
      }),
    );
    const sig = createSign('RSA-SHA256')
      .update(`${head}.${body}`)
      .sign(sa.private_key);
    const r = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${head}.${body}.${b64url(sig)}`,
      }),
    });
    const j = (await r.json().catch(() => ({}))) as {
      access_token?: string;
      expires_in?: number;
      error_description?: string;
    };
    if (!r.ok || !j.access_token)
      throw new Error(`FCM 인증 실패: ${j.error_description ?? r.status}`);
    this.fcmToken = {
      v: j.access_token,
      exp: Date.now() + (j.expires_in ?? 3600) * 1000,
    };
    return this.fcmToken.v;
  }

  private async fcmSend(token: string, n: PushMessage) {
    const r = await fetch(
      `https://fcm.googleapis.com/v1/projects/${this.fcm!.project_id}/messages:send`,
      {
        method: 'POST',
        headers: {
          authorization: `Bearer ${await this.fcmAccess()}`,
          'content-type': 'application/json',
        },
        body: JSON.stringify(fcmMessage(token, n)),
      },
    );
    if (r.ok) return { ok: true, status: r.status, reason: '' };
    const j = (await r.json().catch(() => ({}))) as {
      error?: {
        status?: string;
        message?: string;
        details?: { errorCode?: string }[];
      };
    };
    const reason = [
      j.error?.status,
      ...(j.error?.details ?? []).map((x) => x.errorCode),
      j.error?.message,
    ]
      .filter(Boolean)
      .join(' ');
    return { ok: false, status: r.status, reason };
  }
}
