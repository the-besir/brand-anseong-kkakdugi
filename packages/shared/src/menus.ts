/**
 * 본사 권한 나누기. false(지금)면 본사 계정은 직원도 대표와 같은 메뉴 · 기능을 쓴다
 * (메뉴 권한 · 승인 · 계정 관리 모두). 설정에 저장된 직원 권한은 지우지 않고 true 로 바꾸면 다시 쓰인다.
 */
export const HQ_ROLE_SPLIT = false;

/** 대표와 같은 전체 권한인지: 운영자, 대표, 또는 권한을 아직 나누지 않았을 때의 모든 본사 계정 */
export const isHqFull = (u: { kind: string; hqRole?: string | null }) =>
  u.kind === 'OPERATOR' || (u.kind === 'HQ' && (!HQ_ROLE_SPLIT || u.hqRole === 'ADMIN'));

/**
 * 본사 콘솔(admin) 메뉴. 이름과 설명은 기존 본사앱(app.anseongkkakdugi.com v12.27)을 따른다.
 * AI 비서(ai)는 2026-12-17 대화 · 승인 대기부터 열었다 (음성 설정은 빼고).
 */
export const HQ_MENUS = {
  dash: { label: '대시보드', title: '브랜드 대시보드', sub: '직영 · 가맹 현황, 매출, 물류 발주를 한눈에' },
  brief: { label: '오늘의 브리핑', title: '오늘의 브리핑', sub: '매출 · 리뷰 · 발주 · 뉴스를 한 번에 · 듣기' },
  ai: { label: 'AI 비서', title: 'AI 비서', sub: '무엇이든 물어보세요 · 적으면 바로 답해요' },
  cal: { label: '캘린더', title: '캘린더', sub: '구글 캘린더 + 계약 만료 · 로열티 납부일' },
  stores: { label: '매장', title: '매장', sub: '직영 · 가맹 매장 정보, 점주, 계약, 폐업 매장 · 거래처' },
  sales: { label: '매출', title: '매출', sub: '일매출 · 월매출 · 연매출 · 매출 순위 · 메뉴 판매 · 고객 분석 · POS 연동' },
  logi: { label: '발주', title: '물류 · 발주', sub: '오후 3시 마감 · 취소도 3시 전 점주가 직접' },
  mkt: { label: '마케팅', title: '마케팅', sub: '네이버 플레이스 리뷰 · 인스타 · 스레드 · 댓글 관리 · 카카오톡' },
  sv: { label: '매장 점검', title: '매장 점검', sub: 'QSC 점검표 · 사진 · 개선 요청' },
  notice: { label: '점주 소통', title: '점주 소통', sub: '공지 · 필수품목 협의 · 점주 요청' },
  open: { label: '가맹 개설', title: '가맹 개설', sub: '창업 문의부터 오픈까지 · 정보공개서 숙려 기간 · 오픈 준비' },
  contract: { label: '계약서', title: '계약서', sub: '본사 · 가맹점 계약서 작성, 전자서명 발송, 보관' },
  area: { label: '상권 분석', title: '상권 분석', sub: '주소 검색 · 주변 매출 · 상권(영업지역) 그리기' },
  comp: { label: '경쟁 · 배달', title: '경쟁 · 배달', sub: '쭈꾸미 경쟁 브랜드 · 매장 주변 경쟁점 · 배달 현황' },
  acct: { label: '회계', title: '회계', sub: '본사 손익 · 로열티 · 물류 수익 · 청구와 입금 관리' },
  attend: { label: '출/퇴근 관리', title: '출/퇴근 관리', sub: '매장 알바 출퇴근 기록 · 직원 계정 · 월급(주휴수당) 분석' },
  conn: { label: '연동', title: '연동', sub: 'POS · 물류 · 네이버 · 인스타 · 카카오 · 구글 계정 연결' },
  approvals: { label: '승인함', title: '승인함', sub: '게시 · 답글 · 발주 입력 · 문자 발송 전 확인' },
  routines: { label: '루틴', title: '루틴', sub: '자동 수집 · 발행 · 리포트 실행 현황' },
  // 키는 저장된 메뉴 권한 · 주소(/settings)와 맞물려 그대로 둔다. 화면 이름만 '계정'. 개인 설정은 프로필 > 설정(/me)
  settings: { label: '계정', title: '계정 관리', sub: '본사 · 점주 계정 · 메뉴 권한 · 점주 계정 요청' },
  aiuse: { label: 'AI 사용량', title: 'AI 사용량', sub: '맥미니 AI · 읽어주기 목소리 사용량과 API 로 치면 예상 비용 · 관리자(더비서)만' },
} as const;

export type HqMenuKey = keyof typeof HQ_MENUS;

/**
 * 관리자(더비서 운영자, OPERATOR) 계정만 보는 메뉴. 대표 · 본사 직원에게는 메뉴 권한과 상관없이 안 보이고
 * 계정 관리의 메뉴 권한 표에도 나오지 않는다 (서버 load-user 가 OPERATOR 외에는 NONE 으로 둔다).
 * 2026-12-30 AI 사용량을 여기로 옮겼다 (엘케이빌더 aiuse 와 같은 방식).
 */
export const HQ_OPERATOR_ONLY: readonly HqMenuKey[] = ['aiuse'];
export const isOperatorMenu = (k: string) => (HQ_OPERATOR_ONLY as readonly string[]).includes(k);

/**
 * 2차 기능: 만들어 두었지만 아직 쓰지 않는 본사 메뉴. 비어 있으면 모두 보인다.
 * 2026-12-15 전자계약 · 회계를 2차로 뺐다가, 발주 · 물류(logi)는 2026-12-16, 계약서(contract) · 회계(acct)는 2026-12-17 1차로 옮겼다.
 * 다시 숨기려면 여기에 넣는다 (켜는 것은 NEXT_PUBLIC_PHASE2=on).
 */
export const HQ_PHASE2: readonly HqMenuKey[] = [];

/** 사이드바 묶음. 기존 GROUPS 에 승인함·루틴·계정을 더했다. */
export const HQ_MENU_GROUPS: { label: string; keys: HqMenuKey[] }[] = [
  { label: '', keys: ['dash', 'brief', 'ai', 'cal'] },
  { label: '운영', keys: ['stores', 'sales', 'logi', 'mkt', 'sv', 'notice'] },
  { label: '성장', keys: ['open', 'contract', 'area', 'comp'] },
  { label: '관리', keys: ['acct', 'attend', 'approvals', 'routines', 'conn', 'settings', 'aiuse'] },
];

/** 점주 포털 탭. 기존 점주앱(owner.anseongkkakdugi.com)의 상단 탭 순서를 따른다. */
export const OWNER_TABS = {
  order: '발주',
  status: '현황',
  settle: '정산',
  notice: '공지',
  request: '요청',
} as const;

export type OwnerTabKey = keyof typeof OWNER_TABS;

/** 점주 포털의 2차 기능 탭: 정산. 발주 · 현황(발주 기록)은 2026-12-16 1차로 옮겼다 */
export const OWNER_PHASE2: readonly OwnerTabKey[] = ['settle'];
