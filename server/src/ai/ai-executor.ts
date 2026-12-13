import type { AiRequest, AiResult } from '@the-besir/shared';

/** AI 를 실제로 부르는 곳. 맥미니(agent)와 이 서버(server) 두 구현이 있다. */
export interface AiExecutor {
  readonly name: 'agent' | 'server';
  run(req: AiRequest): Promise<AiResult>;
}
