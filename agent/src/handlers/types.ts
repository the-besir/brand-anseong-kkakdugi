import type { AgentJobKind, LeasedJob } from '@the-besir/shared';

/** 작업 종류 하나를 처리한다. 돌려준 값이 서버에 결과로 올라간다. */
export interface JobHandler<P = unknown, R = unknown> {
  kind: AgentJobKind;
  run(job: LeasedJob<P>): Promise<R>;
}

/** 다시 해도 소용없는 실패(설정 누락, 동의 없음 등). 서버가 재시도하지 않는다. */
export class FatalJobError extends Error {}
