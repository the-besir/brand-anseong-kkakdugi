/* 가맹 개설: 서버(api/v1/leads) 응답 타입 · 단계 기본값 · 날짜 도우미 */

export type LeadStage = 'INQUIRY' | 'CONSULTING' | 'SITE_REVIEW' | 'DISCLOSED' | 'CONTRACTED' | 'PREPARING' | 'TRAINING' | 'OPENED' | 'ON_HOLD';
export interface Meta {
  stages: { key: LeadStage; label: string }[];
  checklist: string[];
}
export interface Summary {
  active: number;
  newThisMonth: number;
  waiting: number;
  opening: number;
  byStage: Partial<Record<LeadStage, number>>;
}
export interface Brief {
  id: string;
  name: string;
  region: string | null;
  budget: string | null;
  source: string | null;
  stage: LeadStage;
  stageName: string;
  stageIndex: number;
  next: string;
  coolingOff: { okFrom: string; left: number } | null;
  checklistDone: number | null;
  checklistTotal: number;
  openTarget: string | null;
  createdAt: string;
  updatedAt: string;
}
export interface Full extends Brief {
  phone: string | null;
  address: string | null;
  memo: string | null;
  storeId: string | null;
  disclosedAt: string | null;
  disclosedHow: string | null;
  advised: boolean;
  nearbyDoc: boolean;
  contractedAt: string | null;
  checklist: Record<string, boolean>;
  warnings: string[];
  activities: { id: string; kind: 'note' | 'stage'; body: string; at: string }[];
}

/** 서버 meta 를 못 불러올 때 쓰는 기본값 (기존 본사앱 LEAD_ST · OPEN_CHK 그대로) */
export const META_FALLBACK: Meta = {
  stages: [
    { key: 'INQUIRY', label: '문의' },
    { key: 'CONSULTING', label: '상담' },
    { key: 'SITE_REVIEW', label: '상권 검토' },
    { key: 'DISCLOSED', label: '정보공개서 제공' },
    { key: 'CONTRACTED', label: '계약' },
    { key: 'PREPARING', label: '공사 · 준비' },
    { key: 'TRAINING', label: '교육' },
    { key: 'OPENED', label: '오픈' },
    { key: 'ON_HOLD', label: '보류' },
  ],
  checklist: [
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
  ],
};

/** 계약 단계(계약 이후, 보류 제외) 인지 — 기존 LEAD_ST.indexOf(stage) >= 4 */
export const isLate = (i: number) => i >= 4 && i !== 8;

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
  const hm = new Intl.DateTimeFormat('en-GB', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit' }).format(new Date(iso));
  return `${kstYmd(iso).slice(5).replace('-', '/')} ${hm}`;
};
/** ISO 시각 → KST 날짜 라벨 (기존 kd) */
export const kd = (iso: string) => dLabel(kstYmd(iso));

/** 저장 전 화면에서 바로 보여 줄 숙려 기간 (기존 leadWait, 서버 coolingOff 와 같은 식) */
export function leadWait(discAt: string, advised: boolean) {
  if (!discAt) return null;
  const ok = addDays(discAt, advised ? 7 : 14);
  return { ok, left: dDiff(kstToday(), ok) };
}
