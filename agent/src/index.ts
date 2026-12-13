import { config } from './config';
import { registry } from './handlers';
import { FatalJobError } from './handlers/types';
import { server } from './server-client';

const running = new Set<string>();

async function heartbeat() {
  await server
    .heartbeat({
      name: config.name,
      version: config.version,
      capabilities: [...registry.keys()],
      running: [...running],
    })
    .catch((e: Error) => console.warn(`[heartbeat] ${e.message}`));
}

async function runOne(): Promise<boolean> {
  const job = await server.next();
  if (!job) return false;
  const handler = registry.get(job.kind);
  running.add(job.id);
  // 오래 걸리는 작업도 리스가 끝나지 않게 1분마다 연장한다.
  const keepAlive = setInterval(() => void server.extend(job.id).catch(() => {}), 60_000);
  try {
    if (!handler) throw new FatalJobError(`처리기 없음: ${job.kind}`);
    const result = await handler.run(job);
    await server.result(job.id, result ?? {});
    console.log(`[done] ${job.kind} ${job.id}`);
  } catch (e) {
    const err = e as Error;
    console.error(`[fail] ${job.kind} ${job.id}: ${err.message}`);
    await server
      .fail(job.id, { error: err.message, retryable: !(err instanceof FatalJobError) })
      .catch(() => {});
  } finally {
    clearInterval(keepAlive);
    running.delete(job.id);
  }
  return true;
}

async function worker(n: number) {
  for (;;) {
    try {
      await runOne();
    } catch (e) {
      console.warn(`[worker ${n}] ${(e as Error).message}`);
      await new Promise((r) => setTimeout(r, 10_000));
    }
  }
}

async function main() {
  if (!config.token) {
    console.error('AGENT_TOKEN 이 없다. agent/.env.example 참고.');
    process.exit(1);
  }
  console.log(`실행기 ${config.name} 시작 → ${config.serverUrl} (작업 ${[...registry.keys()].join(', ')})`);
  await heartbeat();
  setInterval(() => void heartbeat(), 30_000);
  await Promise.all(Array.from({ length: config.concurrency }, (_, i) => worker(i + 1)));
}

void main();
