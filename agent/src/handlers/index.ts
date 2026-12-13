import type { AgentJobKind } from '@the-besir/shared';
import { aiRunHandler } from './ai-run';
import type { JobHandler } from './types';

/**
 * 이 실행기가 처리할 수 있는 작업. 브라우저 수집기(pos.*, jette.*, naver.* …)는 4단계에서 여기에 더한다.
 * 목록에 있는 종류만 서버에 알리므로, 없는 종류의 작업은 가져오지 않는다.
 */
const handlers: JobHandler<any, any>[] = [aiRunHandler];

export const registry = new Map<AgentJobKind, JobHandler<any, any>>(
  handlers.map((h) => [h.kind, h]),
);
