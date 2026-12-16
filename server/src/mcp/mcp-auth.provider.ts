import { Injectable, Logger } from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import type { Request, Response } from 'express';
import type { OAuthRegisteredClientsStore } from '@modelcontextprotocol/sdk/server/auth/clients.js';
import {
  InvalidGrantError,
  InvalidTokenError,
} from '@modelcontextprotocol/sdk/server/auth/errors.js';
import type {
  AuthorizationParams,
  OAuthServerProvider,
} from '@modelcontextprotocol/sdk/server/auth/provider.js';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import type {
  OAuthClientInformationFull,
  OAuthTokenRevocationRequest,
  OAuthTokens,
} from '@modelcontextprotocol/sdk/shared/auth.js';
import { AuditService } from '../audit/audit.service';
import { ThrottleService } from '../auth/throttle.service';
import { randomToken, sha256, verifySecret } from '../common/crypto';
import { PrismaService } from '../prisma/prisma.service';
import { loginPage } from './login-page';

/** 접근 토큰 1시간, 연결(갱신 토큰) 90일. 쓸 때마다 갱신 토큰을 바꾼다 */
const ACCESS_SEC = 3600;
const GRANT_DAYS = 90;
const CODE_MS = 5 * 60_000;
/** 로그인 화면에 실어 보내는 인가 요청 (서명해서 위조를 막는다) */
const PENDING_SEC = 15 * 60;

interface Pending {
  typ: 'mcp-pending';
  cid: string;
  ru: string;
  cc: string;
  st?: string;
  sc: string[];
  rs?: string;
}

interface AccessPayload {
  typ: 'mcp';
  sub: string;
  cid: string;
  sc: string[];
  rs?: string;
}

/**
 * OAuth 오류 문구는 영어로 둔다: invalid_token 문구가 WWW-Authenticate 헤더에 들어가는데 헤더에는 한글을 못 쓴다.
 *
 * AI 커넥터(Claude · ChatGPT) 로그인. 브랜드가 자기 AI 계정(구독)에 우리 MCP 서버를 붙이면,
 * 이 서버가 OAuth 인가 서버가 되어 본사 계정(이메일 + 비밀번호)으로 로그인시킨다.
 *
 * 토큰은 콘솔 로그인과 다른 키(JWT_SECRET + ':mcp')로 서명해서 콘솔 API 에는 쓸 수 없다.
 */
@Injectable()
export class McpAuthProvider implements OAuthServerProvider {
  private readonly logger = new Logger(McpAuthProvider.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly throttle: ThrottleService,
    private readonly audit: AuditService,
  ) {}

  private get secret() {
    return `${process.env.JWT_SECRET}:mcp`;
  }

  get clientsStore(): OAuthRegisteredClientsStore {
    return {
      getClient: async (clientId) => {
        const c = await this.prisma.mcpClient.findUnique({
          where: { id: clientId },
        });
        return (c?.info as OAuthClientInformationFull | undefined) ?? undefined;
      },
      registerClient: async (client) => {
        const full = client as OAuthClientInformationFull;
        await this.prisma.mcpClient.create({
          data: {
            id: full.client_id,
            name: full.client_name?.slice(0, 100) ?? null,
            info: full,
          },
        });
        return full;
      },
    };
  }

  /** 로그인 화면을 보여 준다. 실제 확인은 login() 에서 */
  async authorize(
    client: OAuthClientInformationFull,
    params: AuthorizationParams,
    res: Response,
  ) {
    const pending: Pending = {
      typ: 'mcp-pending',
      cid: client.client_id,
      ru: params.redirectUri,
      cc: params.codeChallenge,
      st: params.state,
      sc: params.scopes ?? [],
      rs: params.resource?.href,
    };
    const req = await this.jwt.signAsync(pending, {
      secret: this.secret,
      expiresIn: PENDING_SEC,
    });
    res
      .status(200)
      .type('html')
      .setHeader('Cache-Control', 'no-store')
      .setHeader('X-Frame-Options', 'DENY')
      .send(loginPage({ req, client: clientLabel(client) }));
  }

  /** POST /oauth/login: 본사 계정 확인 → 인가 코드를 붙여 AI 쪽으로 돌려보낸다 */
  async login(req: Request, res: Response) {
    const body = (req.body ?? {}) as Record<string, string | undefined>;
    let p: Pending;
    try {
      p = await this.jwt.verifyAsync<Pending>(body.req ?? '', {
        secret: this.secret,
      });
      if (p.typ !== 'mcp-pending') throw new Error('typ');
    } catch {
      res
        .status(400)
        .type('html')
        .send(
          loginPage({
            error: '연결 요청이 만료됐어요. AI 앱에서 다시 연결해 주세요.',
          }),
        );
      return;
    }
    const client = await this.clientsStore.getClient(p.cid);
    const again = (error: string) =>
      res
        .status(200)
        .type('html')
        .setHeader('Cache-Control', 'no-store')
        .setHeader('X-Frame-Options', 'DENY')
        .send(
          loginPage({
            req: body.req,
            client: client ? clientLabel(client) : 'AI',
            email: body.email,
            error,
          }),
        );
    if (!client || !client.redirect_uris.includes(p.ru)) {
      return again('등록되지 않은 연결이에요. AI 앱에서 다시 연결해 주세요.');
    }

    // 승인하지 않고 닫으면 AI 쪽에 거절로 알린다
    if (body.action === 'deny') {
      const u = new URL(p.ru);
      u.searchParams.set('error', 'access_denied');
      if (p.st) u.searchParams.set('state', p.st);
      res.redirect(302, u.href);
      return;
    }

    const email = (body.email ?? '').trim().toLowerCase();
    const key = `mcp:${email}`;
    try {
      await this.throttle.assertOpen(key);
    } catch (e) {
      return again((e as Error).message);
    }
    const user = email
      ? await this.prisma.user.findUnique({ where: { email } })
      : null;
    const ok =
      !!user &&
      user.active &&
      user.kind !== 'OWNER' &&
      (await verifySecret(body.password ?? '', user.password));
    if (!ok || !user) {
      await this.throttle.fail(key);
      return again('이메일 또는 비밀번호가 맞지 않아요.');
    }
    await this.throttle.reset(key);

    const code = randomToken();
    await this.prisma.mcpCode.create({
      data: {
        codeHash: sha256(code),
        clientId: p.cid,
        userId: user.id,
        challenge: p.cc,
        redirectUri: p.ru,
        resource: p.rs ?? null,
        scopes: p.sc,
        expiresAt: new Date(Date.now() + CODE_MS),
      },
    });
    await this.audit.log({
      actor: { id: user.id, kind: user.kind },
      action: 'mcp.connect',
      target: 'McpClient',
      targetId: p.cid,
      ip: req.ip,
      diff: { client: client.client_name ?? null },
    });
    const u = new URL(p.ru);
    u.searchParams.set('code', code);
    if (p.st) u.searchParams.set('state', p.st);
    res.redirect(302, u.href);
  }

  async challengeForAuthorizationCode(
    client: OAuthClientInformationFull,
    code: string,
  ) {
    const row = await this.prisma.mcpCode.findUnique({
      where: { codeHash: sha256(code) },
    });
    if (!row || row.clientId !== client.client_id) {
      throw new InvalidGrantError('invalid authorization code');
    }
    return row.challenge;
  }

  async exchangeAuthorizationCode(
    client: OAuthClientInformationFull,
    code: string,
    _verifier?: string,
    redirectUri?: string,
    resource?: URL,
  ): Promise<OAuthTokens> {
    const now = new Date();
    // 한 번만 쓴다: usedAt 이 비어 있을 때만 채운다
    const used = await this.prisma.mcpCode.updateMany({
      where: {
        codeHash: sha256(code),
        clientId: client.client_id,
        usedAt: null,
        expiresAt: { gt: now },
      },
      data: { usedAt: now },
    });
    if (used.count !== 1) {
      throw new InvalidGrantError('authorization code expired or already used');
    }
    const row = await this.prisma.mcpCode.findUniqueOrThrow({
      where: { codeHash: sha256(code) },
    });
    if (redirectUri && redirectUri !== row.redirectUri) {
      throw new InvalidGrantError('redirect_uri mismatch');
    }
    if (resource && row.resource && resource.href !== row.resource) {
      throw new InvalidGrantError('resource mismatch');
    }
    return this.issue(
      client.client_id,
      row.userId,
      row.scopes,
      row.resource ?? undefined,
    );
  }

  async exchangeRefreshToken(
    client: OAuthClientInformationFull,
    refreshToken: string,
    scopes?: string[],
  ): Promise<OAuthTokens> {
    const now = new Date();
    const row = await this.prisma.mcpGrant.findUnique({
      where: { tokenHash: sha256(refreshToken) },
    });
    if (
      !row ||
      row.clientId !== client.client_id ||
      row.revokedAt ||
      row.expiresAt < now
    ) {
      throw new InvalidGrantError('connection revoked or expired, reconnect');
    }
    const user = await this.prisma.user.findUnique({
      where: { id: row.userId },
    });
    if (!user?.active || user.kind === 'OWNER') {
      throw new InvalidGrantError('account disabled');
    }
    const keep = scopes?.length
      ? scopes.filter((s) => row.scopes.includes(s))
      : row.scopes;
    await this.prisma.mcpGrant.update({
      where: { id: row.id },
      data: { revokedAt: now },
    });
    return this.issue(
      client.client_id,
      row.userId,
      keep,
      row.resource ?? undefined,
    );
  }

  async verifyAccessToken(token: string): Promise<AuthInfo> {
    let p: AccessPayload & { exp: number };
    try {
      p = await this.jwt.verifyAsync(token, { secret: this.secret });
    } catch {
      throw new InvalidTokenError('token expired or invalid');
    }
    if (p.typ !== 'mcp') throw new InvalidTokenError('invalid token type');
    return {
      token,
      clientId: p.cid,
      scopes: p.sc,
      expiresAt: p.exp,
      resource: p.rs ? new URL(p.rs) : undefined,
      extra: { userId: p.sub },
    };
  }

  async revokeToken(
    client: OAuthClientInformationFull,
    request: OAuthTokenRevocationRequest,
  ) {
    await this.prisma.mcpGrant.updateMany({
      where: {
        tokenHash: sha256(request.token),
        clientId: client.client_id,
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  private async issue(
    clientId: string,
    userId: string,
    scopes: string[],
    resource?: string,
  ): Promise<OAuthTokens> {
    const payload: AccessPayload = {
      typ: 'mcp',
      sub: userId,
      cid: clientId,
      sc: scopes,
      ...(resource ? { rs: resource } : {}),
    };
    const access = await this.jwt.signAsync(payload, {
      secret: this.secret,
      expiresIn: ACCESS_SEC,
    });
    const refresh = randomToken();
    await this.prisma.mcpGrant.create({
      data: {
        clientId,
        userId,
        tokenHash: sha256(refresh),
        scopes,
        resource: resource ?? null,
        expiresAt: new Date(Date.now() + GRANT_DAYS * 86400_000),
      },
    });
    return {
      access_token: access,
      token_type: 'Bearer',
      expires_in: ACCESS_SEC,
      refresh_token: refresh,
      ...(scopes.length ? { scope: scopes.join(' ') } : {}),
    };
  }

  /** 도구를 쓸 때마다 연결의 마지막 사용 시각을 남긴다 (설정 화면 표시용, 실패해도 무시) */
  touch(clientId: string, userId: string) {
    this.prisma.mcpGrant
      .updateMany({
        where: { clientId, userId, revokedAt: null },
        data: { lastUsedAt: new Date() },
      })
      .catch((e: Error) =>
        this.logger.warn(`MCP 사용 기록 실패: ${e.message}`),
      );
  }
}

function clientLabel(c: OAuthClientInformationFull) {
  const n = c.client_name ?? '';
  if (/claude/i.test(n)) return 'Claude';
  if (/chatgpt|openai/i.test(n)) return 'ChatGPT';
  return n.slice(0, 40) || 'AI';
}
