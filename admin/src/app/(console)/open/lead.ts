/* 가맹 개설: 창업 문의 단계 · 오픈 준비 체크리스트 · 숙려 기간 계산 — 기존 본사앱 LEAD_ST · OPEN_CHK · leadWait · leadNext */

export const LEAD_ST = ['문의', '상담', '상권 검토', '정보공개서 제공', '계약', '공사 · 준비', '교육', '오픈', '보류'] as const;
export type LeadStage = (typeof LEAD_ST)[number];
export const OPEN_CHK = [
  '가맹계약 체결 · 가맹금 예치(또는 보증보험)',
  '점포 임대차 계약',
  '인테리어 · 간판 시공',
  '주방 설비 · 철판 테이블 설치',
  '사업자등록 · 영업신고',
  '위생교육 · 보건증 (직원 포함)',
  '본사 조리 교육 (점주 · 주방)',
  'POS · 카드단말기 · 배달앱 등록',
  '제때 물류 계정 · 초도 발주',
  '네이버 플레이스 · 카카오 채널 등록',
  '오픈 전 시식 · 리허설',
  '오픈 행사 · SNS 홍보',
];

export interface Lead {
  id: string;
  name?: string;
  phone?: string;
  region?: string;
  budget?: string;
  source?: string;
  addr?: string;
  openTarget?: string;
  stage: LeadStage;
  discAt?: string;
  discWay?: string;
  advised?: boolean;
  nearDoc?: boolean;
  contractAt?: string;
  check: Record<number, boolean>;
  log: { at: string; text: string }[];
  createdAt?: string;
  updatedAt?: string;
}

/* 날짜 도우미 (KST, YYYY-MM-DD) */
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
export const kstYmd = (iso: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date(iso));
export const dDiff = (a: string, b: string) => Math.round((Date.parse(`${b}T12:00:00+09:00`) - Date.parse(`${a}T12:00:00+09:00`)) / 864e5);
export const addDays = (ds: string, n: number) => {
  const d = new Date(`${ds}T12:00:00+09:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dLabel = (ds: string) => {
  const [, m, d] = ds.split('-').map(Number);
  return `${m}/${d}(${DOW[new Date(`${ds}T12:00:00+09:00`).getUTCDay()]})`;
};
export const dtLabel = (iso: string) => {
  const d = new Date(iso);
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }).format(d);
  return `${kstYmd(iso).slice(5).replace('-', '/')} ${hm}`;
};

/** 정보공개서 제공일부터 14일(자문 받으면 7일) 지나야 계약 · 가맹금 수령 가능 */
export function leadWait(l: Pick<Lead, 'discAt' | 'advised'>) {
  if (!l.discAt) return null;
  const ok = addDays(l.discAt, l.advised ? 7 : 14);
  return { ok, left: dDiff(kstToday(), ok) };
}

export function leadNext(l: Lead) {
  const w = leadWait(l);
  const m: Record<LeadStage, string> = {
    문의: '첫 상담 일정 잡기',
    상담: '희망 지역 상권 검토',
    '상권 검토': '정보공개서 · 인근 가맹점 현황 문서 제공',
    '정보공개서 제공': w ? (w.left > 0 ? `계약 · 가맹금 수령 가능까지 ${w.left}일` : `계약 가능 (${dLabel(w.ok)}부터)`) : '정보공개서 제공일 기록',
    계약: '점포 계약 · 인테리어 일정',
    '공사 · 준비': '오픈 준비 체크리스트 진행',
    교육: '본사 조리 교육 · 리허설',
    오픈: '오픈 후 1개월 집중 관리',
    보류: '재연락 시점 메모',
  };
  return m[l.stage] ?? '';
}
/** ISO 시각 → KST 날짜 라벨 (기존 kd) */
export const kd = (iso: string) => dLabel(kstYmd(iso));
