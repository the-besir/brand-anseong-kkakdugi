/** 깍두기 호출(음성) 기록 요약 · 인식률 시험 (server/src/voice ↔ admin 음성 설정 탭) */

/** 실사용: 기기 · 받아쓰기 방식별 건수 */
export interface VoiceUseRow {
  engine: 'sr' | 'stt';
  device: string;
  /** 호출어로 부름 · 버튼으로 부름 */
  wake: number;
  tap: number;
  /** 명령 · 입력창 🎙 받아 적음 */
  cmd: number;
  dictate: number;
  /** 아무것도 못 들음 */
  empty: number;
  /** "잘못 불렀어" · "닫아" (잘못 켜짐 추정) */
  close: number;
  /** "다시 말해 줘" */
  again: number;
  /** 사람이 고친 말 (틀린 인식) · 그 평균 글자 오류율 */
  fix: number;
  fixCer: number | null;
}

/** 인식률 시험 한 번 (문장 묶음) */
export interface VoiceTestRun {
  runId: string;
  at: string;
  userName: string;
  engine: 'sr' | 'stt';
  device: string;
  place: string;
  /** 명령 문장 수 · 완전히 맞힌 수(보정 뒤) · 평균 글자 오류율(원문 · 보정 뒤) */
  n: number;
  ok: number;
  cer: number | null;
  cerFixed: number | null;
  /** 호출 문장("깍두기야") 수 · 알아들은 수 */
  wakeN: number;
  wakeOk: number;
  /** 평균 받아쓰기 시간(ms) */
  ms: number | null;
}

export interface VoiceSummary {
  days: number;
  /** 대표 · 운영자는 전체, 그 밖에는 내 기록만 */
  scope: 'all' | 'mine';
  use: VoiceUseRow[];
  tests: VoiceTestRun[];
}

/** 내보내기 한 줄 */
export interface VoiceLogRow {
  at: string;
  userName: string;
  kind: string;
  engine: string;
  device: string | null;
  raw: string | null;
  fixed: string | null;
  expected: string | null;
  ok: boolean | null;
  cer: number | null;
  cerFixed: number | null;
  ms: number | null;
  runId: string | null;
  place: string | null;
}
