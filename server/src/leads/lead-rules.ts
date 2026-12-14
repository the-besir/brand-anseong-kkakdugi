import type { LeadStage } from '@prisma/client';
import { addDays } from '../orders/order-rules';

/** 기존 본사앱 LEAD_ST 순서 그대로 */
export const STAGES: { key: LeadStage; label: string }[] = [
  { key: 'INQUIRY', label: '문의' },
  { key: 'CONSULTING', label: '상담' },
  { key: 'SITE_REVIEW', label: '상권 검토' },
  { key: 'DISCLOSED', label: '정보공개서 제공' },
  { key: 'CONTRACTED', label: '계약' },
  { key: 'PREPARING', label: '공사 · 준비' },
  { key: 'TRAINING', label: '교육' },
  { key: 'OPENED', label: '오픈' },
  { key: 'ON_HOLD', label: '보류' },
];
export const STAGE_KO = Object.fromEntries(
  STAGES.map((s) => [s.key, s.label]),
) as Record<LeadStage, string>;
const ORDER = STAGES.map((s) => s.key);
/** 계약 이후 단계(계약 · 공사 · 교육 · 오픈) */
export const isLate = (s: LeadStage) =>
  s !== 'ON_HOLD' && ORDER.indexOf(s) >= ORDER.indexOf('CONTRACTED');
export const isActive = (s: LeadStage) => s !== 'OPENED' && s !== 'ON_HOLD';

/** 기존 본사앱 OPEN_CHK 그대로 */
export const OPEN_CHECKLIST = [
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

const DOW = ['일', '월', '화', '수', '목', '금', '토'];
/** 기존 본사앱 dLabel: 12/24(목) */
export const dLabel = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${DOW[d.getUTCDay()]})`;
};

const daysBetween = (a: string, b: string) =>
  Math.round(
    (new Date(`${b}T00:00:00Z`).getTime() -
      new Date(`${a}T00:00:00Z`).getTime()) /
      86_400_000,
  );

/**
 * 가맹사업법 숙려 기간: 정보공개서 제공일부터 14일(자문을 받았으면 7일)이 지나야
 * 계약 체결 · 가맹금 수령이 가능하다. okFrom 은 가능해지는 날, left 는 오늘부터 남은 날 수.
 */
export function coolingOff(
  disclosedAt: string | null,
  advised: boolean,
  today: string,
) {
  if (!disclosedAt) return null;
  const okFrom = addDays(disclosedAt, advised ? 7 : 14);
  return { okFrom, left: Math.max(0, daysBetween(today, okFrom)) };
}

/** 저장할 때 띄울 경고(막지는 않는다, 기존 본사앱과 같음) */
export function leadWarnings(
  l: {
    stage: LeadStage;
    disclosedAt: string | null;
    advised: boolean;
    contractedAt: string | null;
  },
  today: string,
) {
  if (!isLate(l.stage)) return [];
  if (!l.disclosedAt)
    return [
      '주의: 정보공개서 제공일이 없어요. 계약 전에 꼭 제공하고 날짜를 넣어 주세요',
    ];
  const w = coolingOff(l.disclosedAt, l.advised, today)!;
  if (l.contractedAt && l.contractedAt < w.okFrom)
    return [
      `경고: 계약일이 숙려 기간(${dLabel(w.okFrom)}) 전이에요. 가맹사업법 위반 소지가 있어요`,
    ];
  if (!l.contractedAt && w.left > 0)
    return [
      `주의: 아직 숙려 기간이에요. ${dLabel(w.okFrom)}부터 계약 · 가맹금 수령이 가능해요`,
    ];
  return [];
}

/** 다음 할 일 (기존 본사앱 leadNext) */
export function nextAction(
  stage: LeadStage,
  disclosedAt: string | null,
  advised: boolean,
  today: string,
) {
  if (stage === 'DISCLOSED') {
    const w = coolingOff(disclosedAt, advised, today);
    if (!w) return '정보공개서 제공일 기록';
    return w.left > 0
      ? `계약 · 가맹금 수령 가능까지 ${w.left}일`
      : `계약 가능 (${dLabel(w.okFrom)}부터)`;
  }
  return {
    INQUIRY: '첫 상담 일정 잡기',
    CONSULTING: '희망 지역 상권 검토',
    SITE_REVIEW: '정보공개서 · 인근 가맹점 현황 문서 제공',
    CONTRACTED: '점포 계약 · 인테리어 일정',
    PREPARING: '오픈 준비 체크리스트 진행',
    TRAINING: '본사 조리 교육 · 리허설',
    OPENED: '오픈 후 1개월 집중 관리',
    ON_HOLD: '재연락 시점 메모',
  }[stage];
}
