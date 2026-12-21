import {
  Injectable,
  Logger,
  OnApplicationBootstrap,
  OnApplicationShutdown,
} from '@nestjs/common';
import { spawn } from 'node:child_process';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync,
} from 'node:fs';
import { createServer, type Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import { hostname, tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { isLimitError } from './ai-usage';
import {
  aiViaLocal,
  LocalAiService,
  type LocalAiOut,
} from './local-ai.service';

/**
 * 서버 AI 작업자 (AI_VIA=local 이고 CLAUDE_CODE_OAUTH_TOKEN 이 있으면 돈다. 토큰이 없으면 맥미니만 처리).
 *
 * 맥미니 로컬 AI 작업자(the-besir-collector `pnpm ai`)와 같은 일을 이 서버 안에서 한다.
 * 같은 대기열(ai.*)에서 일을 빌려 가 컨테이너에 깔린 Claude Code(`claude -p`)로 처리한다.
 * 구독 로그인은 환경 변수 CLAUDE_CODE_OAUTH_TOKEN (맥에서 `claude setup-token` 으로 받은 것).
 * 맥미니 작업자와 같이 켜져 있어도 대기열이 일을 하나씩 빌려 주므로 겹치지 않는다.
 *
 * 본사 데이터 도구: 작업마다 띄우는 MCP 서버(bin/ai-mcp-proxy.mjs)가
 * 이 작업자의 창구(127.0.0.1, 띄울 때마다 바뀌는 비밀값)로 넘기고, 창구는 LocalAiService.tool 을 부른다.
 *
 * 환경 변수: AI_SERVER_MODEL(opus · sonnet · 모델 id, 비우면 AI_MODEL), AI_SERVER_CONCURRENCY(기본 2),
 * AI_SERVER_TIMEOUT_MS(기본 8분), CLAUDE_BIN(기본 claude)
 */
export const serverRunnerOn = () =>
  aiViaLocal() && !!process.env.CLAUDE_CODE_OAUTH_TOKEN?.trim();

const POLL_MS = 2_000;
/** 구독 한도에 걸리면 이만큼 쉬었다가 다시 받는다 */
const LIMIT_PAUSE_MS = 10 * 60_000;
const PROXY = join(__dirname, '../../bin/ai-mcp-proxy.mjs');

export class AiRunError extends Error {
  constructor(
    message: string,
    readonly limited = false,
  ) {
    super(message);
  }
}

type Lease = Awaited<ReturnType<LocalAiService['lease']>>[number];

@Injectable()
export class ServerAiRunner
  implements OnApplicationBootstrap, OnApplicationShutdown
{
  private readonly logger = new Logger(ServerAiRunner.name);
  readonly worker = `server-${hostname().slice(0, 40)}-ai`;
  private readonly secret = randomBytes(32).toString('hex');
  private readonly bin = process.env.CLAUDE_BIN || 'claude';
  private readonly model =
    process.env.AI_SERVER_MODEL || process.env.AI_MODEL || '';
  private readonly timeoutMs =
    Number(process.env.AI_SERVER_TIMEOUT_MS) || 8 * 60_000;
  private server?: Server;
  private toolUrl = '';
  private stopped = false;
  private pausedUntil = 0;

  constructor(private readonly svc: LocalAiService) {}

  async onApplicationBootstrap() {
    if (!serverRunnerOn()) return;
    await this.listen();
    const n = Number(process.env.AI_SERVER_CONCURRENCY) || 2;
    for (let i = 0; i < n; i++) void this.loop();
    this.logger.log(`서버 AI 작업자 시작 (${this.worker}, 동시 ${n}개)`);
  }

  onApplicationShutdown() {
    this.stopped = true;
    this.server?.close();
  }

  // ───────── 도구 창구 (같은 컨테이너 안 MCP 중계만 쓴다)

  private listen() {
    const want = Buffer.from(`Bearer ${this.secret}`);
    this.server = createServer((req, res) => {
      const reply = (code: number, body: unknown) => {
        res.writeHead(code, { 'content-type': 'application/json' });
        res.end(JSON.stringify(body));
      };
      const auth = Buffer.from(req.headers.authorization ?? '');
      const m = /^\/tool\/([\w-]+)$/.exec(req.url ?? '');
      if (
        req.method !== 'POST' ||
        !m ||
        auth.length !== want.length ||
        !timingSafeEqual(auth, want)
      )
        return reply(404, { error: 'not found' });
      let raw = '';
      req.on('data', (d: Buffer) => {
        raw += d.toString();
        if (raw.length > 1_000_000) req.destroy();
      });
      req.on('end', () => {
        void (async () => {
          try {
            const b = JSON.parse(raw || '{}') as {
              name?: string;
              input?: unknown;
            };
            reply(
              200,
              await this.svc.tool(
                this.worker,
                m[1],
                String(b.name ?? ''),
                b.input,
              ),
            );
          } catch (e) {
            reply(200, { text: (e as Error).message, error: true });
          }
        })();
      });
    });
    return new Promise<void>((resolve) =>
      this.server!.listen(0, '127.0.0.1', () => {
        const { port } = this.server!.address() as AddressInfo;
        this.toolUrl = `http://127.0.0.1:${port}/tool`;
        resolve();
      }),
    );
  }

  // ───────── 대기열

  private async loop() {
    while (!this.stopped) {
      try {
        if (Date.now() < this.pausedUntil) {
          await sleep(30_000);
          continue;
        }
        const [j] = await this.svc.lease(this.worker, 1);
        if (!j) {
          await sleep(POLL_MS);
          continue;
        }
        await this.handle(j);
      } catch (e) {
        this.logger.warn(`서버 AI 작업자 오류: ${(e as Error).message}`);
        await sleep(10_000);
      }
    }
  }

  private async handle(j: Lease) {
    const t0 = Date.now();
    try {
      const out = await this.run(j);
      await this.svc.done(this.worker, j.id, out);
      this.logger.log(
        `${j.kind} ok ${Math.round((Date.now() - t0) / 1000)}초 ${out.model ?? ''}`,
      );
    } catch (e) {
      const limited = e instanceof AiRunError && e.limited;
      if (limited) this.pausedUntil = Date.now() + LIMIT_PAUSE_MS;
      const msg = limited
        ? `구독 사용 한도에 걸렸어요. 조금 뒤에 다시 해 주세요. (${(e as Error).message})`
        : (e as Error).message;
      await this.svc
        .fail(this.worker, j.id, msg, limited)
        .catch((x: Error) => this.logger.warn(`fail 기록 실패: ${x.message}`));
      this.logger.warn(`${j.kind} fail ${msg}`);
    }
  }

  /** 작업 하나를 Claude Code 로 (the-besir-collector src/ai/claude.ts 와 같은 인자) */
  private async run(j: Lease): Promise<LocalAiOut> {
    const dir = mkdtempSync(join(tmpdir(), 'kk-ai-'));
    try {
      const files = await this.saveFiles(j, join(dir, 'files'));
      const builtin = [
        ...(j.webSearch ? ['WebSearch'] : []),
        ...(files.length ? ['Read'] : []),
      ];
      const allowed = [...builtin];
      const args = [
        '-p',
        '--output-format',
        'json',
        '--no-session-persistence',
        '--permission-prompts',
        'none',
        '--tools',
        builtin.join(','),
        '--strict-mcp-config',
      ];
      const tools = j.tools ?? [];
      if (tools.length) {
        const toolsFile = join(dir, 'tools.json');
        writeFileSync(toolsFile, JSON.stringify(tools));
        const cfg = join(dir, 'mcp.json');
        writeFileSync(
          cfg,
          JSON.stringify({
            mcpServers: {
              kk: {
                type: 'stdio',
                command: process.execPath,
                args: [PROXY],
                env: {
                  AI_TOOL_URL: `${this.toolUrl}/${j.id}`,
                  AI_TOOL_SECRET: this.secret,
                  AI_TOOLS: toolsFile,
                },
              },
            },
          }),
        );
        chmodSync(cfg, 0o600);
        args.push('--mcp-config', cfg);
        allowed.push('mcp__kk');
      }
      if (allowed.length) args.push('--allowedTools', allowed.join(','));
      if (files.length) args.push('--add-dir', join(dir, 'files'));
      if (j.effort) args.push('--effort', j.effort);
      if (this.model) args.push('--model', this.model);
      args.push('--system-prompt', j.system);

      const prompt = files.length
        ? `${j.prompt}\n\n첨부 파일 (Read 도구로 직접 열어 읽는다):\n${files.map((f) => `- ${f}`).join('\n')}`
        : j.prompt;
      // 오래 걸려도 맡은 시간(5분)이 끝나 다른 작업자에게 넘어가지 않게
      const keep = setInterval(
        () =>
          void this.svc.extendLease(this.worker, j.id).catch(() => undefined),
        60_000,
      );
      try {
        return parseCli(await this.exec(args, prompt, dir));
      } finally {
        clearInterval(keep);
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  private async saveFiles(j: Lease, dir: string) {
    if (!j.files.length) return [];
    mkdirSync(dir, { recursive: true });
    const out: string[] = [];
    for (let i = 0; i < j.files.length; i++) {
      const f = await this.svc.file(this.worker, j.id, i);
      const name = `${i + 1}-${basename(f.name).replace(/[^\p{L}\p{N}._ -]/gu, '_')}`;
      const p = join(dir, name);
      writeFileSync(p, Buffer.from(f.data, 'base64'));
      out.push(p);
    }
    return out;
  }

  private exec(args: string[], input: string, cwd: string) {
    // 서버 비밀값은 Claude Code 에 넘기지 않는다: 필요한 것만
    const env: NodeJS.ProcessEnv = {};
    for (const k of [
      'PATH',
      'HOME',
      'USER',
      'LOGNAME',
      'LANG',
      'TZ',
      'TMPDIR',
      'CLAUDE_CODE_OAUTH_TOKEN',
    ])
      if (process.env[k]) env[k] = process.env[k];
    env.DISABLE_AUTOUPDATER = '1';
    env.DISABLE_TELEMETRY = '1';
    return new Promise<string>((resolve, reject) => {
      const p = spawn(this.bin, args, {
        cwd,
        stdio: ['pipe', 'pipe', 'pipe'],
        env,
      });
      let out = '';
      let errOut = '';
      const timer = setTimeout(() => {
        p.kill('SIGTERM');
        reject(
          new AiRunError(
            `${Math.round(this.timeoutMs / 60_000)}분 안에 끝나지 않았어요`,
          ),
        );
      }, this.timeoutMs);
      p.stdout.on('data', (d: Buffer) => (out += d.toString()));
      p.stderr.on('data', (d: Buffer) => (errOut += d.toString()));
      p.on('error', (e) => {
        clearTimeout(timer);
        reject(
          new AiRunError(
            `Claude Code 를 실행하지 못했어요 (${this.bin}): ${e.message}`,
          ),
        );
      });
      p.on('close', (code) => {
        clearTimeout(timer);
        if (out.trim()) return resolve(out);
        const msg = (errOut || `끝남 코드 ${code}`).trim().slice(-500);
        reject(new AiRunError(msg, isLimitError(msg)));
      });
      p.stdin.end(input);
    });
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface CliResult {
  subtype?: string;
  is_error?: boolean;
  result?: string;
  usage?: {
    input_tokens?: number;
    output_tokens?: number;
    cache_read_input_tokens?: number;
    cache_creation_input_tokens?: number;
  };
  total_cost_usd?: number;
  duration_ms?: number;
  modelUsage?: Record<string, { outputTokens?: number }>;
}

/** claude -p --output-format json 결과 */
export function parseCli(raw: string): LocalAiOut {
  let r: CliResult;
  try {
    r = JSON.parse(raw.trim().split('\n').pop()!) as CliResult;
  } catch {
    throw new AiRunError(
      `Claude Code 결과를 읽지 못했어요: ${raw.slice(0, 300)}`,
    );
  }
  const text = (r.result ?? '').trim();
  if (r.is_error || (r.subtype && r.subtype !== 'success')) {
    const msg = text || r.subtype || '알 수 없는 오류';
    throw new AiRunError(msg.slice(0, 500), isLimitError(msg));
  }
  return {
    text,
    // 보조 일에 작은 모델도 쓴다: 가장 많이 쓴 모델이 답한 모델
    model: Object.entries(r.modelUsage ?? {}).sort(
      (a, b) => (b[1].outputTokens ?? 0) - (a[1].outputTokens ?? 0),
    )[0]?.[0],
    usage: {
      input: r.usage?.input_tokens ?? 0,
      output: r.usage?.output_tokens ?? 0,
      cache: r.usage?.cache_read_input_tokens ?? 0,
      cacheWrite: r.usage?.cache_creation_input_tokens ?? 0,
      ...(typeof r.total_cost_usd === 'number'
        ? { costUsd: r.total_cost_usd }
        : {}),
      ...(typeof r.duration_ms === 'number' ? { ms: r.duration_ms } : {}),
    },
  };
}
