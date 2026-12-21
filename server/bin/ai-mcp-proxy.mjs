/**
 * 서버 AI 작업자(src/ai/server-ai.runner.ts)가 Claude Code 에 붙이는 작은 MCP 서버 (stdio, 작업 하나에 하나).
 * the-besir-collector/src/ai/mcp-proxy.ts 와 같은 일을 한다. 다른 점은 도구 호출을 브랜드 서버 공개 주소가 아니라
 * 같은 컨테이너 안의 작업자 창구(127.0.0.1, 띄울 때마다 바뀌는 비밀값)로 넘긴다는 것.
 *
 * 환경 변수: AI_TOOL_URL(…/tool/<작업 id>), AI_TOOL_SECRET, AI_TOOLS(도구 목록 JSON 파일)
 */
import { readFileSync } from 'node:fs';
import { createInterface } from 'node:readline';

const need = (k) => {
  const v = process.env[k];
  if (!v) throw new Error(`${k} 가 없어요`);
  return v;
};
const url = need('AI_TOOL_URL');
const secret = need('AI_TOOL_SECRET');
const tools = JSON.parse(readFileSync(need('AI_TOOLS'), 'utf8'));

const send = (m) => process.stdout.write(JSON.stringify(m) + '\n');
const ok = (id, result) => send({ jsonrpc: '2.0', id, result });
const err = (id, code, message) => send({ jsonrpc: '2.0', id, error: { code, message } });

async function call(name, input) {
  try {
    const r = await fetch(url, {
      method: 'POST',
      headers: { authorization: `Bearer ${secret}`, 'content-type': 'application/json' },
      body: JSON.stringify({ name, input: input ?? {} }),
      signal: AbortSignal.timeout(120_000),
    });
    const text = await r.text();
    if (!r.ok) return { text: `서버 오류 ${r.status}: ${text.slice(0, 300)}`, error: true };
    return JSON.parse(text);
  } catch (e) {
    return { text: `서버에 닿지 못했어요: ${e.message}`, error: true };
  }
}

async function handle(m) {
  if (m.id === undefined) return; // 알림(notifications/*)은 답하지 않는다
  switch (m.method) {
    case 'initialize':
      return ok(m.id, {
        protocolVersion: m.params?.protocolVersion ?? '2025-06-18',
        capabilities: { tools: {} },
        serverInfo: { name: 'kk', version: '1.0.0' },
      });
    case 'ping':
      return ok(m.id, {});
    case 'tools/list':
      return ok(m.id, {
        tools: tools.map((t) => ({ name: t.name, description: t.description ?? '', inputSchema: t.input_schema })),
      });
    case 'tools/call': {
      const r = await call(String(m.params?.name ?? ''), m.params?.arguments);
      return ok(m.id, { content: [{ type: 'text', text: r.text }], isError: !!r.error });
    }
    default:
      return err(m.id, -32601, `모르는 요청: ${m.method}`);
  }
}

createInterface({ input: process.stdin }).on('line', (line) => {
  if (!line.trim()) return;
  let m;
  try {
    m = JSON.parse(line);
  } catch {
    return err(null, -32700, '읽을 수 없는 요청');
  }
  void handle(m).catch((e) => err(m.id, -32603, e.message));
});
