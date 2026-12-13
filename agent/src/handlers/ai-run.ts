import type { AiRequest, AiResult } from '@the-besir/shared';
import { FatalJobError, type JobHandler } from './types';

/**
 * 맥미니에서 AI 를 실행한다(2차). 어떤 방식으로 모델을 부를지는 AiProvider 구현으로 바꿔 끼운다.
 * 서버가 직접 부르도록 바꾸려면 server 의 AI_EXECUTOR=server 로 두면 되고, 이 처리기는 쓰이지 않는다.
 */
export interface AiProvider {
  generate(req: AiRequest): Promise<Omit<AiResult, 'executor'>>;
}

let provider: AiProvider | null = null;

export function setAiProvider(p: AiProvider) {
  provider = p;
}

export const aiRunHandler: JobHandler<AiRequest, Omit<AiResult, 'executor'>> = {
  kind: 'ai.run',
  run(job) {
    if (!provider) throw new FatalJobError('맥미니에 AI 연결이 아직 설정되지 않았다.');
    return provider.generate(job.params);
  },
};
