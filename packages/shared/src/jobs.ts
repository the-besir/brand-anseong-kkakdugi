/**
 * 서버 작업 대기열의 작업 종류. 시간이 걸리거나 밖과 주고받는 일은 server 가 작업으로 만들고,
 * 같은 server 코드의 작업 처리기(JobWorker)가 가져가 처리한다.
 * 브라우저 수집(Playwright)이 붙으면 처리기를 별도 서비스(worker)로 띄워 API 서버와 나눈다.
 */
export const JOB_KINDS = [
  'pos.live',
  'pos.daily',
  'pos.receipts',
  'jette.orders',
  'jette.submit',
  'naver.reviews',
  'naver.review-reply',
  'naver.login',
  'naver.session-check',
  'profile.delete',
  'naver.bizes',
  'instagram.login',
  'instagram.comments',
  'instagram.comment-reply',
  'naver.place-stats',
  'kakao.channel-stats',
  'openub.area',
  'openub.keepalive',
  'openub.login',
  'openub.comp',
  'account.check',
  // 맥미니 구독 AI(로컬 AI 작업자)가 가져가는 일. AI_VIA=local 일 때만 쌓인다
  'ai.chat',
  'ai.consult',
  'ai.office',
  'ai.text',
] as const;

export type JobKind = (typeof JOB_KINDS)[number];

export type JobStatus = 'QUEUED' | 'LEASED' | 'RUNNING' | 'DONE' | 'FAILED' | 'CANCELED';
