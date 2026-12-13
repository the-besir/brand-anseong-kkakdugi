/**
 * 수집기(agent) 작업 계약. server 가 작업을 만들고, 실행기가 가져가 결과를 돌려준다.
 *
 * 실행기는 둘이다.
 * - agent  : 맥미니. 로그인이 필요한 사이트(브라우저)와 맥미니에서 연결한 AI 를 맡는다.
 * - server : server 프로세스 안. 공식 API 로 되는 일과, 나중에 server 에서 직접 부르는 AI 를 맡는다.
 * 같은 작업 종류를 어느 쪽에서 돌릴지는 server 설정으로 바꾼다(DESIGN.md 7.5).
 */
export const AGENT_JOB_KINDS = [
  'pos.live',
  'pos.daily',
  'jette.orders',
  'jette.submit',
  'naver.reviews',
  'naver.review-reply',
  'naver.place-stats',
  'kakao.channel-stats',
  'openub.area',
  'account.check',
  'vault.put',
  'vault.delete',
  'ai.run',
] as const;

export type AgentJobKind = (typeof AGENT_JOB_KINDS)[number];

export type Executor = 'agent' | 'server';

export type AgentJobStatus =
  | 'QUEUED'
  | 'LEASED'
  | 'RUNNING'
  | 'DONE'
  | 'FAILED'
  | 'CANCELED';

/** GET /agent/v1/jobs/next 응답 */
export interface LeasedJob<P = unknown> {
  id: string;
  kind: AgentJobKind;
  scope: string | null;
  params: P;
  leaseUntil: string;
  attempt: number;
}

/** POST /agent/v1/heartbeat 요청 */
export interface AgentHeartbeat {
  name: string;
  version: string;
  capabilities: AgentJobKind[];
  running: string[];
}

/** POST /agent/v1/jobs/:id/fail 요청 */
export interface AgentJobFailure {
  error: string;
  retryable: boolean;
  artifacts?: string[];
}
