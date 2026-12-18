/**
 * 외부 계정 연동 종류. 본사가 admin 연동 화면에서 아이디·비밀번호를 넣으면 server 가 암호화해 두고,
 * 작업 처리기(JobWorker)가 로그인할 때만 풀어 쓴다(docs/DESIGN.md 7.4).
 * scope: hq = 본사 계정 하나, store = 매장마다 따로, any = 본사 계정도 매장 계정도 둘 수 있다(점주 외부 계정, 2026-12-15 동의 완료).
 */
export interface ConnField {
  key: string;
  label: string;
  options?: { value: string; label: string }[];
  /** 비워 둬도 된다 */
  optional?: boolean;
  /** 매장 계정일 때만 보이는 칸 */
  storeOnly?: boolean;
}

/** 키움포스 관리자 사이트 기본 주소 (연동 계정에 접속 사이트를 비워 두면 이것) */
export const KIWOOM_SITE = 'https://m.kiwoompaypos.co.kr';

export const CONN_KINDS = {
  kiwoom_pos: {
    label: '키움POS',
    scope: 'any',
    hint: '본사 회사 계정 하나로 여러 매장을 보거나(매장 정보의 POS 매장 ID 에 키움 매장코드), 매장마다 그 매장 계정을 넣는다. 매장 계정을 넣으면 그 매장은 키움으로 매출을 받는다',
    fields: [
      { key: 'site', label: '접속 사이트 주소 (비우면 https://m.kiwoompaypos.co.kr)', optional: true },
      { key: 'companyCode', label: '회사코드' },
      { key: 'storeCode', label: '매장코드 (키움 매장 번호, 예: 0002 · 모르면 비워 두기)', optional: true, storeOnly: true },
    ],
  },
  okpos: {
    label: '오케이포스',
    scope: 'store',
    hint: '매장마다 계정이 따로다. 접속 사이트도 매장마다 다르다',
    fields: [
      {
        key: 'site',
        label: '접속 사이트',
        options: [
          { value: 'kis', label: 'kis.okpos.co.kr' },
          { value: 'nice', label: 'nice.okpos.co.kr' },
        ],
      },
    ],
  },
  jette: { label: '제때 물류', scope: 'any', hint: '본사 발주 계정 · 매장 계정은 점주 앱 발주 자동 입력', fields: [] },
  naver_place: { label: '네이버 플레이스', scope: 'any', hint: '스마트플레이스 리뷰 답글 · 통계', fields: [] },
  naver_place_admin: { label: '네이버 플레이스 관리자', scope: 'hq', hint: '스마트플레이스 관리자 계정', fields: [] },
  naver: { label: '네이버', scope: 'hq', hint: '네이버 계정', fields: [] },
  naver_blog: { label: '네이버 블로그', scope: 'hq', hint: '블로그 게시', fields: [] },
  instagram: { label: '인스타그램', scope: 'any', hint: '게시 · 댓글 (올리기는 본사 페이스북 토큰)', fields: [] },
  threads: { label: '스레드', scope: 'any', hint: '게시 · 댓글 (계정마다 토큰)', fields: [] },
  kakao_channel: { label: '카카오톡 채널', scope: 'any', hint: '채널 친구 수 · 관리자센터', fields: [] },
  google: { label: '구글', scope: 'hq', hint: '캘린더 · 시트', fields: [] },
  littly: { label: '리틀리', scope: 'hq', hint: '링크 페이지', fields: [] },
  openub: {
    label: '오픈업',
    scope: 'hq',
    hint: '상권 분석 매출 조회 · 주변 경쟁점. 오픈업에 등록된 이름 · 휴대폰 번호로 로그인하고, 인증번호는 휴대폰으로 받아 화면에 넣는다 (비밀번호 없음)',
    fields: [{ key: 'name', label: '이름 (오픈업에 등록된)' }],
    userLabel: '휴대폰 번호',
    secretLabel: '비밀번호 (없음)',
  },
  pos_api: {
    label: '다른 POS API',
    scope: 'store',
    hint: '키움 · 오케이포스가 아닌 매장. POS 업체에서 받은 API 주소와 키를 넣는다 (매출 → POS 연동 화면에서도 넣을 수 있다)',
    fields: [{ key: 'url', label: 'API 주소' }],
    userLabel: 'POS 업체',
    secretLabel: 'API 키',
  },
} as const satisfies Record<
  string,
  {
    label: string;
    scope: 'hq' | 'store' | 'any';
    hint: string;
    fields: readonly ConnField[];
    /** 아이디 · 비밀번호 칸 대신 보일 이름 (API 키처럼 아이디 · 비밀번호가 아닌 연동) */
    userLabel?: string;
    secretLabel?: string;
  }
>;

/** 아이디 · 비밀번호 칸 이름 (종류마다 다를 수 있다) */
export function connLabels(kind: string): { user: string; secret: string } {
  const d = (CONN_KINDS as Record<string, { userLabel?: string; secretLabel?: string }>)[kind];
  return { user: d?.userLabel ?? '아이디', secret: d?.secretLabel ?? '비밀번호' };
}

export type ConnKind = keyof typeof CONN_KINDS;

/** unchecked: 저장만 하고 아직 로그인 확인 전 */
export type ConnStatus = 'unchecked' | 'connected' | 'login_failed' | 'expired' | 'revoked' | 'not_set';

export const CONN_STATUS_LABEL: Record<ConnStatus, string> = {
  unchecked: '확인 전',
  connected: '연결됨',
  login_failed: '로그인 실패',
  expired: '만료',
  revoked: '해제됨',
  not_set: '미설정',
};
