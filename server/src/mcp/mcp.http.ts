import { Injectable, Logger } from '@nestjs/common';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { mcpAuthRouter } from '@modelcontextprotocol/sdk/server/auth/router.js';
import { requireBearerAuth } from '@modelcontextprotocol/sdk/server/auth/middleware/bearerAuth.js';
import { StreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/streamableHttp.js';
import express, { type Request, type Response } from 'express';
import type { AuthInfo } from '@modelcontextprotocol/sdk/server/auth/types.js';
import { loadAuthUser } from '../auth/load-user';
import { PrismaService } from '../prisma/prisma.service';
import { McpAuthProvider } from './mcp-auth.provider';
import { McpTools } from './mcp.tools';

/**
 * AI 연결 창구. MCP_URL(이 서버의 바깥 주소, 예: https://api.anseongkkakdugi.com)이 있을 때만 켠다.
 * - /.well-known/oauth-*  · /authorize · /token · /register · /revoke : OAuth (MCP SDK)
 * - /oauth/login : 본사 계정 로그인 폼 처리
 * - /mcp : MCP (Streamable HTTP, 상태 없음). 커넥터 주소는 `${MCP_URL}/mcp`
 * Nest 가드 밖(express)에서 돈다. 인증은 Bearer 토큰(McpAuthProvider)으로 한다.
 */
@Injectable()
export class McpHttp {
  private readonly logger = new Logger(McpHttp.name);

  constructor(
    private readonly auth: McpAuthProvider,
    private readonly tools: McpTools,
    private readonly prisma: PrismaService,
  ) {}

  mount(app: NestExpressApplication) {
    const base = process.env.MCP_URL?.replace(/\/+$/, '');
    if (!base) {
      this.logger.log('MCP_URL 이 없어 AI 연결(MCP)을 켜지 않았어요.');
      return;
    }
    const issuer = new URL(base);
    const resource = new URL(`${base}/mcp`);

    app.use(
      mcpAuthRouter({
        provider: this.auth,
        issuerUrl: issuer,
        resourceServerUrl: resource,
        resourceName: '안성깍두기 본사',
        scopesSupported: ['kk'],
        authorizationOptions: { rateLimit: RATE },
        tokenOptions: { rateLimit: RATE },
        clientRegistrationOptions: { rateLimit: RATE },
        revocationOptions: { rateLimit: RATE },
      }),
    );
    app.use(
      '/oauth/login',
      express.urlencoded({ extended: false, limit: '20kb' }),
      (req: Request, res: Response) => {
        if (req.method !== 'POST') return res.status(405).end();
        this.auth.login(req, res).catch((e: Error) => {
          this.logger.error(`MCP 로그인 실패: ${e.message}`);
          if (!res.headersSent) res.status(500).send('잠시 뒤 다시 해 주세요.');
        });
      },
    );

    const bearer = requireBearerAuth({
      verifier: this.auth,
      resourceMetadataUrl: `${base}/.well-known/oauth-protected-resource/mcp`,
    });
    app.use(
      '/mcp',
      bearer,
      express.json({ limit: '1mb' }),
      (req: Request & { auth?: AuthInfo }, res: Response) => {
        this.handle(req, res).catch((e: Error) => {
          this.logger.error(`MCP 처리 실패: ${e.message}`);
          if (!res.headersSent) {
            res.status(500).json({
              jsonrpc: '2.0',
              error: { code: -32603, message: '서버 오류' },
              id: null,
            });
          }
        });
      },
    );
    this.logger.log(`AI 연결(MCP) 켜짐: ${resource.href}`);
  }

  private async handle(req: Request & { auth?: AuthInfo }, res: Response) {
    if (req.method !== 'POST') {
      // 상태 없는 서버라 알림 스트림(GET) · 세션 종료(DELETE)는 없다
      res.status(405).set('Allow', 'POST').end();
      return;
    }
    const info = req.auth!;
    const userId =
      typeof info.extra?.userId === 'string' ? info.extra.userId : '';
    const user = await loadAuthUser(this.prisma, userId);
    if (!user || user.kind === 'OWNER') {
      res.status(401).json({
        jsonrpc: '2.0',
        error: { code: -32001, message: '사용할 수 없는 계정이에요.' },
        id: null,
      });
      return;
    }
    const client = await this.prisma.mcpClient.findUnique({
      where: { id: info.clientId },
      select: { name: true },
    });
    const worker = workerName(client?.name);
    this.auth.touch(info.clientId, user.id);

    const server = this.tools.build(user, worker);
    const transport = new StreamableHTTPServerTransport({
      sessionIdGenerator: undefined,
      enableJsonResponse: true,
    });
    res.on('close', () => {
      void transport.close();
      void server.close();
    });
    await server.connect(transport);
    await transport.handleRequest(req, res, req.body);
  }
}

/**
 * OAuth 창구 요청 제한의 기준 주소. 서버가 trust proxy 를 켜 두어 req.ip 는 요청이 보낸 X-Forwarded-For 맨 앞(바꿔 보낼 수 있음)이다.
 * 그래서 Cloudtype 앞단이 마지막에 붙인 주소(맨 뒤)를 쓴다.
 */
function lastHop(req: Request) {
  const xff = String(req.headers['x-forwarded-for'] ?? '')
    .split(',')
    .map((x) => x.trim())
    .filter(Boolean);
  return xff[xff.length - 1] ?? req.socket.remoteAddress ?? 'unknown';
}
const RATE = {
  windowMs: 15 * 60_000,
  limit: 100,
  keyGenerator: (req: Request) => lastHop(req),
  validate: false,
};

/** 결과 · 코멘트에 남기는 AI 이름 */
function workerName(n?: string | null) {
  if (!n) return 'AI';
  if (/claude/i.test(n)) return 'Claude';
  if (/chatgpt|openai/i.test(n)) return 'ChatGPT';
  return n.slice(0, 40);
}
