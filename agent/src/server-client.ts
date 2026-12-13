import type {
  AgentHeartbeat,
  AgentJobFailure,
  LeasedJob,
} from '@the-besir/shared';
import { config } from './config';

/** server /agent/v1 호출. 맥미니가 먼저 연결하므로 맥미니 쪽 포트는 열지 않는다. */
async function call(method: string, path: string, body?: unknown) {
  const res = await fetch(`${config.serverUrl}/agent/v1${path}`, {
    method,
    headers: {
      authorization: `Bearer ${config.token}`,
      'content-type': 'application/json',
    },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  if (!res.ok && res.status !== 204) {
    throw new Error(`${method} ${path} → ${res.status}`);
  }
  return res;
}

export const server = {
  heartbeat: (hb: AgentHeartbeat) => call('POST', '/heartbeat', hb),

  async next(waitSeconds = 25): Promise<LeasedJob | null> {
    const res = await call('GET', `/jobs/next?wait=${waitSeconds}`);
    return res.status === 204 ? null : ((await res.json()) as LeasedJob);
  },

  extend: (id: string) => call('POST', `/jobs/${id}/extend`),
  result: (id: string, result: unknown) => call('POST', `/jobs/${id}/result`, { result }),
  fail: (id: string, f: AgentJobFailure) => call('POST', `/jobs/${id}/fail`, f),
};
