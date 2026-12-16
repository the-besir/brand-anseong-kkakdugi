import { HQ_ROLE_SPLIT } from '@the-besir/shared';
import { createHash, randomBytes } from 'node:crypto';
import type { AddressInfo } from 'node:net';
import type { Server } from 'node:http';
import { JwtService } from '@nestjs/jwt';
import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { StreamableHTTPClientTransport } from '@modelcontextprotocol/sdk/client/streamableHttp.js';
import express from 'express';
import { hashSecret } from '../common/crypto';
import { McpAuthProvider } from './mcp-auth.provider';
import { McpHttp } from './mcp.http';
import { McpTools } from './mcp.tools';

/**
 * AI 커넥터 연결 전체 흐름을 실제 HTTP 로 돌려 본다 (DB 는 메모리 가짜).
 * 등록 → 로그인 화면 → 본사 계정 로그인 → 토큰 → MCP 도구 → 갱신.
 */

type Row = Record<string, unknown>;
const where = (rows: Row[], w: Row) =>
  rows.filter((r) =>
    Object.entries(w).every(([k, v]) => {
      if (v && typeof v === 'object' && !(v instanceof Date)) {
        const o = v as Record<string, unknown>;
        if ('gt' in o) return (r[k] as Date) > (o.gt as Date);
        if ('in' in o) return (o.in as unknown[]).includes(r[k]);
        return true;
      }
      return (r[k] ?? null) === v;
    }),
  );
const table = (key: string) => {
  const rows: Row[] = [];
  return {
    rows,
    findUnique: ({ where: w }: { where: Row }) =>
      Promise.resolve(where(rows, w)[0] ?? null),
    findUniqueOrThrow: ({ where: w }: { where: Row }) =>
      Promise.resolve(where(rows, w)[0]),
    findMany: ({ where: w = {} }: { where?: Row } = {}) =>
      Promise.resolve(where(rows, w)),
    create: ({ data }: { data: Row }) => {
      const r = {
        [key]: `id${rows.length + 1}`,
        createdAt: new Date(),
        ...data,
      };
      rows.push(r);
      return Promise.resolve(r);
    },
    update: ({ where: w, data }: { where: Row; data: Row }) => {
      const r = where(rows, w)[0];
      Object.assign(r, data);
      return Promise.resolve(r);
    },
    updateMany: ({ where: w, data }: { where: Row; data: Row }) => {
      const hit = where(rows, w);
      hit.forEach((r) => Object.assign(r, data));
      return Promise.resolve({ count: hit.length });
    },
  };
};

const REDIRECT = 'https://claude.ai/api/mcp/auth_callback';
const b64url = (b: Buffer) => b.toString('base64url');

describe('AI 커넥터 연결 (MCP · OAuth)', () => {
  let server: Server;
  let base: string;
  const users = table('id');
  const prisma = {
    user: {
      findUnique: ({ where: w }: { where: Row }) => {
        const u = where(users.rows, w)[0];
        return Promise.resolve(
          u ? { permissions: [], stores: [], ...u } : null,
        );
      },
    },
    mcpClient: table('id'),
    mcpCode: table('codeHash'),
    mcpGrant: table('id'),
  };

  beforeAll(async () => {
    process.env.JWT_SECRET = 'test-secret';
    users.rows.push(
      {
        id: 'u-staff',
        kind: 'HQ',
        hqRole: 'STAFF',
        name: '매출 담당',
        email: 'staff@kk.test',
        active: true,
        canApprove: false,
        password: await hashSecret('pw-staff'),
        permissions: [{ menu: 'sales', access: 'READ' }],
      },
      {
        id: 'u-owner',
        kind: 'OWNER',
        hqRole: null,
        name: '점주',
        email: 'owner@kk.test',
        active: true,
        canApprove: false,
        password: await hashSecret('pw-owner'),
      },
    );
    const throttle = {
      assertOpen: () => Promise.resolve(),
      fail: () => Promise.resolve(),
      reset: () => Promise.resolve(),
    };
    const audit = { log: () => Promise.resolve() };
    const auth = new McpAuthProvider(
      prisma as never,
      new JwtService({}),
      throttle as never,
      audit as never,
    );
    const sales = {
      live: () => Promise.resolve([{ storeId: 's1', total: 123000 }]),
    };
    const tools = new McpTools(
      prisma as never,
      sales as never,
      {} as never,
      {} as never,
      {} as never,
      {} as never,
    );
    const app = express();
    app.set('trust proxy', true);
    server = app.listen(0);
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
    process.env.MCP_URL = base;
    new McpHttp(auth, tools, prisma as never).mount(app as never);
  });
  afterAll(() => {
    server.close();
    delete process.env.MCP_URL;
  });

  const form = (o: Record<string, string>) => ({
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams(o).toString(),
    redirect: 'manual' as const,
  });

  /** 등록 → 로그인 → 코드. 로그인 화면의 hidden req 를 돌려준다 */
  async function connect(email: string, password: string) {
    const reg = await fetch(`${base}/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        client_name: 'Claude',
        redirect_uris: [REDIRECT],
        token_endpoint_auth_method: 'none',
        grant_types: ['authorization_code', 'refresh_token'],
        response_types: ['code'],
      }),
    });
    expect(reg.status).toBe(201);
    const client = (await reg.json()) as { client_id: string };
    const verifier = b64url(randomBytes(32));
    const challenge = b64url(createHash('sha256').update(verifier).digest());
    const q = new URLSearchParams({
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri: REDIRECT,
      code_challenge: challenge,
      code_challenge_method: 'S256',
      state: 'st-1',
      resource: `${base}/mcp`,
    });
    const page = await fetch(`${base}/authorize?${q}`, { redirect: 'manual' });
    expect(page.status).toBe(200);
    const html = await page.text();
    expect(html).toContain('<b>Claude</b>');
    const req = /name="req" value="([^"]+)"/.exec(html)![1];
    const res = await fetch(
      `${base}/oauth/login`,
      form({ req, email, password, action: 'allow' }),
    );
    return { client, verifier, req, res };
  }

  async function token(o: Record<string, string>) {
    const r = await fetch(`${base}/token`, form(o));
    return {
      status: r.status,
      body: (await r.json()) as Record<string, string>,
    };
  }

  it('메타데이터를 알려 준다', async () => {
    const r = await fetch(`${base}/.well-known/oauth-authorization-server`);
    const m = (await r.json()) as Record<string, string>;
    expect(m.authorization_endpoint).toBe(`${base}/authorize`);
    expect(m.registration_endpoint).toBe(`${base}/register`);
    const pr = await fetch(`${base}/.well-known/oauth-protected-resource/mcp`);
    expect(((await pr.json()) as { resource: string }).resource).toBe(
      `${base}/mcp`,
    );
  });

  it('토큰 없이 부르면 401 과 메타데이터 위치를 준다', async () => {
    const r = await fetch(`${base}/mcp`, { method: 'POST' });
    expect(r.status).toBe(401);
    expect(r.headers.get('www-authenticate')).toContain(
      'oauth-protected-resource/mcp',
    );
  });

  it('비밀번호가 틀리면 다시 로그인 화면, 점주 계정은 막는다', async () => {
    const bad = await connect('staff@kk.test', 'wrong');
    expect(bad.res.status).toBe(200);
    expect(await bad.res.text()).toContain(
      '이메일 또는 비밀번호가 맞지 않아요',
    );
    const owner = await connect('owner@kk.test', 'pw-owner');
    expect(owner.res.status).toBe(200);
  });

  it('연결 안 함을 누르면 access_denied 로 돌려보낸다', async () => {
    const { req } = await connect('staff@kk.test', 'wrong');
    const r = await fetch(`${base}/oauth/login`, form({ req, action: 'deny' }));
    expect(r.status).toBe(302);
    expect(r.headers.get('location')).toContain('error=access_denied');
  });

  it('로그인 → 토큰 → 권한대로 도구 → 갱신', async () => {
    const { client, verifier, res } = await connect(
      'staff@kk.test',
      'pw-staff',
    );
    expect(res.status).toBe(302);
    const loc = new URL(res.headers.get('location')!);
    expect(loc.origin + loc.pathname).toBe(REDIRECT);
    expect(loc.searchParams.get('state')).toBe('st-1');
    const code = loc.searchParams.get('code')!;

    const t = await token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: client.client_id,
      redirect_uri: REDIRECT,
    });
    expect(t.body).toMatchObject({ token_type: 'Bearer' });
    expect(t.status).toBe(200);
    expect(t.body.access_token).toBeTruthy();
    expect(t.body.refresh_token).toBeTruthy();

    // 같은 코드는 두 번 못 쓴다
    const again = await token({
      grant_type: 'authorization_code',
      code,
      code_verifier: verifier,
      client_id: client.client_id,
      redirect_uri: REDIRECT,
    });
    expect(again.status).toBe(400);

    // MCP 도구
    const mcp = new Client({ name: 'test', version: '1' });
    await mcp.connect(
      new StreamableHTTPClientTransport(new URL(`${base}/mcp`), {
        requestInit: {
          headers: { Authorization: `Bearer ${t.body.access_token}` },
        },
      }),
    );
    const { tools } = await mcp.listTools();
    expect(tools.map((x) => x.name)).toEqual(
      expect.arrayContaining(['sales_live', 'briefing_data', 'office_work']),
    );
    const live = await mcp.callTool({ name: 'sales_live', arguments: {} });
    expect(live.isError).toBeFalsy();
    expect(JSON.stringify(live.content)).toContain('123000');
    // 매출만 볼 수 있는 계정은 대시보드 도구가 막힌다 (본사 권한을 나눴을 때만. 지금은 직원도 대표와 같다)
    const dash = await mcp.callTool({
      name: 'dashboard_summary',
      arguments: {},
    });
    if (HQ_ROLE_SPLIT) {
      expect(dash.isError).toBe(true);
      expect(JSON.stringify(dash.content)).toContain('권한이 없어요');
    } else {
      expect(JSON.stringify(dash.content)).not.toContain('권한이 없어요');
    }
    await mcp.close();

    // 콘솔 API 용 토큰으로는 쓸 수 없다 (다른 키로 서명)
    const consoleToken = await new JwtService({}).signAsync(
      { sub: 'u-staff', kind: 'HQ' },
      { secret: 'test-secret' },
    );
    const r = await fetch(`${base}/mcp`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${consoleToken}` },
    });
    expect(await r.text()).toContain('invalid_token');
    expect(r.status).toBe(401);

    // 갱신: 새 토큰을 주고, 쓴 갱신 토큰은 다시 못 쓴다
    const rt = await token({
      grant_type: 'refresh_token',
      refresh_token: t.body.refresh_token,
      client_id: client.client_id,
    });
    expect(rt.status).toBe(200);
    expect(rt.body.refresh_token).not.toBe(t.body.refresh_token);
    const reuse = await token({
      grant_type: 'refresh_token',
      refresh_token: t.body.refresh_token,
      client_id: client.client_id,
    });
    expect(reuse.status).toBe(400);
  });
});
