/* 매장 점검(QSC): 서버(api/v1/inspections) 응답 타입 · 점검표 기본값 · 날짜/사진 도우미 */

export type SvCat = 'Q' | 'S' | 'C' | 'B';
export interface TplGroup {
  cat: SvCat;
  name: string;
  items: { key: string; label: string }[];
}
export type CatScore = Record<SvCat, number | null>;

export interface SvAction {
  id: string;
  inspectionId: string;
  storeId: string;
  itemKey: string;
  text: string;
  dueAt: string;
  doneAt: string | null;
  overdue: boolean;
  storeName?: string;
}
export interface Inspection {
  id: string;
  storeId: string;
  visitedAt: string;
  inspector: string | null;
  score: number | null;
  cat: CatScore;
  scores: Record<string, number>;
  memos: Record<string, string>;
  summary: string | null;
  sharedAt: string | null;
  createdAt: string;
  actions: SvAction[];
  photos: { id: string; itemKey: string }[];
}
export interface Overview {
  kpi: { thisMonth: number; openActions: number; overdueActions: number; dueStores: number; avgScore: number | null };
  stores: {
    storeId: string;
    name: string;
    type: string;
    last: { id: string; visitedAt: string; daysAgo: number; score: number | null; cat: CatScore } | null;
    trend: (number | null)[];
    recent: { id: string; visitedAt: string }[];
    openActions: number;
    due: boolean;
  }[];
  actions: SvAction[];
}

/** 서버 점검표를 못 불러올 때 쓰는 기본값 (기존 본사앱 SV_ITEMS 그대로) */
const raw: [SvCat, string, [string, string][]][] = [
  ['Q', '맛 · 품질', [['q1', '쭈꾸미 해동 · 손질 상태'], ['q2', '양념 레시피 계량 준수'], ['q3', '1인분 정량 (쭈꾸미 · 사리)'], ['q4', '철판 조리 · 불 세기 안내'], ['q5', '깍두기볶음밥 마무리 품질'], ['q6', '반찬 · 깍두기 신선도']]],
  ['S', '서비스', [['s1', '인사 · 첫 응대'], ['s2', '주문 후 조리 시작까지 시간'], ['s3', '철판 조리 도움 · 메뉴 설명'], ['s4', '리뷰 이벤트 · 재방문 안내'], ['s5', '계산 · 포장 응대']]],
  ['C', '청결 · 위생', [['c1', '홀 테이블 · 의자'], ['c2', '철판 · 후드 · 덕트'], ['c3', '주방 바닥 · 배수구'], ['c4', '냉장 · 냉동 온도 · 유통기한 라벨'], ['c5', '화장실'], ['c6', '직원 복장 · 위생모 · 보건증']]],
  ['B', '브랜드 · 운영', [['b1', '간판 · 외관 조명'], ['b2', '메뉴판 · POP 최신'], ['b3', '본사 필수 재료 사용 (외부 구입 없음)'], ['b4', '네이버 · 배달앱 정보 최신'], ['b5', '소화기 · 안전 설비']]],
];
export const SV_FALLBACK: TplGroup[] = raw.map(([cat, name, it]) => ({ cat, name, items: it.map(([key, label]) => ({ key, label })) }));

/** 화면에서 바로 보여 줄 점수 (저장 전 미리보기용, 서버 계산과 같은 식) */
export function svScore(scores: Record<string, number>) {
  const v: number[] = Object.values(scores).filter((x) => x === 0 || x === 1 || x === 2);
  return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / (v.length * 2)) * 100) : null;
}
export const scoreTag = (sc: number) => (sc >= 85 ? 'grn' : sc >= 70 ? 'yel' : 'red');

/* 날짜 도우미 (KST, YYYY-MM-DD) */
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const kstToday = () => new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' }).format(new Date());
export const addDays = (ds: string, n: number) => {
  const d = new Date(`${ds}T12:00:00+09:00`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
};
export const dLabel = (ds: string) => {
  const [, m, d] = ds.split('-').map(Number);
  return `${m}/${d}(${DOW[new Date(`${ds}T12:00:00+09:00`).getUTCDay()]})`;
};

/** 사진 줄이기 (기존 imgShrink): 긴 변 max px, JPEG 품질 q → data URL */
export function imgShrink(file: File, max = 1100, q = 0.68) {
  return new Promise<string>((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => {
      const im = new Image();
      im.onload = () => {
        const k = Math.min(1, max / Math.max(im.width, im.height));
        const c = document.createElement('canvas');
        c.width = Math.round(im.width * k);
        c.height = Math.round(im.height * k);
        c.getContext('2d')?.drawImage(im, 0, 0, c.width, c.height);
        res(c.toDataURL('image/jpeg', q));
      };
      im.onerror = rej;
      im.src = fr.result as string;
    };
    fr.onerror = rej;
    fr.readAsDataURL(file);
  });
}
