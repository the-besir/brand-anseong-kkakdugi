import { storeShort } from '@/design/brand';
import type { CatScore, Overview, SvAction, SvCat, TplGroup } from '../sv-items';

/* =====================================================================
 * 매장 점검 2차 계산. 서버 응답(inspections/overview)을 화면에서 쓰는 모양으로 바꾼다.
 *  - 매장마다 "왜 챙겨야 하나"를 하나 정한다 (먼저 걸리는 것 하나):
 *      점수 낮음(최근 점수 70 미만) → 기한 지남(기한 지난 개선 요청) → 방문 늦음(45일 넘게 점검 없음)
 *      → 요청 진행 중(기한 전 요청만) → 괜찮음 → 기록 없음(점검 기록이 없고 방문 주기 대상도 아님)
 *  - 점수 단계는 옛 화면(scoreTag)과 같다: 85 이상 양호 · 70 이상 보통 · 그 아래 낮음
 *  - 방금 완료로 바꾼 요청(done)은 다시 불러오기 전까지 화면에서 뺀다
 * ===================================================================== */

export type Why = 'low' | 'late' | 'due' | 'open' | 'ok' | 'none';
/** 이름 · 색(tb-lv is-…) */
export const WHY: Record<Why, [string, '' | 'ok' | 'warn' | 'risk']> = {
  low: ['점수 낮음', 'risk'],
  late: ['기한 지남', 'warn'],
  due: ['방문 늦음', 'warn'],
  open: ['요청 진행 중', ''],
  ok: ['괜찮음', 'ok'],
  none: ['기록 없음', ''],
};
const ORDER: Why[] = ['low', 'late', 'due', 'open', 'ok', 'none'];
export const NEED: Why[] = ['low', 'late', 'due'];

export type Lv = 'ok' | 'warn' | 'risk';
export const lvOf = (sc: number): Lv => (sc >= 85 ? 'ok' : sc >= 70 ? 'warn' : 'risk');
export const LOW = 70;
export const DUE_DAYS = 45;

export const CATS: [SvCat, string, string][] = [
  ['Q', '맛 · 품질', '맛'],
  ['S', '서비스', '서비스'],
  ['C', '청결 · 위생', '청결'],
  ['B', '브랜드 · 운영', '브랜드'],
];

export type StoreRow = Overview['stores'][number] & {
  short: string;
  score: number | null;
  /** 바로 앞 점검과 견준 점수 차 */
  diff: number | null;
  acts: SvAction[];
  late: number;
  why: Why;
};

/** YYYY-MM-DD 두 날짜 사이 날 수 (b - a) */
export const dayGap = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86_400_000);

export function svModel(ov: Overview, today: string, done: ReadonlySet<string>) {
  const acts = ov.actions.filter((a) => !a.doneAt && !done.has(a.id));
  const rows: StoreRow[] = ov.stores.map((s) => {
    const mine = acts.filter((a) => a.storeId === s.storeId).sort((a, b) => (a.dueAt < b.dueAt ? -1 : 1));
    const late = mine.filter((a) => a.dueAt < today).length;
    const score = s.last?.score ?? null;
    const t = s.trend.filter((x): x is number => x != null);
    const diff = t.length > 1 ? t[t.length - 1] - t[t.length - 2] : null;
    const why: Why = !s.last
      ? s.due
        ? 'due'
        : 'none'
      : score != null && score < LOW
        ? 'low'
        : late
          ? 'late'
          : s.due
            ? 'due'
            : mine.length
              ? 'open'
              : 'ok';
    return { ...s, short: storeShort(s.name), score, diff, acts: mine, late, why };
  });
  const rank = (r: StoreRow) => ORDER.indexOf(r.why);
  rows.sort(
    (a, b) =>
      rank(a) - rank(b) ||
      (a.why === 'late' ? b.late - a.late : 0) ||
      (a.why === 'due' ? (b.last?.daysAgo ?? 999) - (a.last?.daysAgo ?? 999) : 0) ||
      (a.score ?? 101) - (b.score ?? 101),
  );
  const cnt = Object.fromEntries(ORDER.map((w) => [w, rows.filter((r) => r.why === w).length])) as Record<Why, number>;
  const need = NEED.reduce((n, w) => n + cnt[w], 0);
  const scored = rows.filter((r) => r.score != null);
  const late = acts.filter((a) => a.dueAt < today).length;
  // 영역별 평균 (매장마다 최근 점검)
  const cat = Object.fromEntries(
    CATS.map(([c]) => {
      const v = rows.map((r) => r.last?.cat[c]).filter((x): x is number => x != null);
      return [c, v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null];
    }),
  ) as CatScore;
  return {
    rows,
    acts,
    cnt,
    need,
    /** 점검 대상 (기록 없음 · 방문 주기 밖 매장 빼고) */
    live: rows.length - cnt.none,
    late,
    cat,
    low: scored.filter((r) => (r.score ?? 100) < LOW).length,
    kpi: ov.kpi,
  };
}
export type SvM = ReturnType<typeof svModel>;

/** 개선 요청의 점검표 항목 이름 · 영역 */
export function itemOf(tpl: TplGroup[], key: string) {
  for (const g of tpl) {
    const it = g.items.find((x) => x.key === key);
    if (it) return { label: it.label, cat: g.cat };
  }
  return { label: key, cat: (key[0]?.toUpperCase() ?? 'Q') as SvCat };
}
/** "항목 이름: 메모" → 메모만 (서버가 이름을 앞에 붙여 보낸다) */
export const memoOf = (text: string, label: string) => (text.startsWith(`${label}:`) ? text.slice(label.length + 1).trim() : text);

/** 기한 글: 3일 지남 · 오늘까지 · 2일 남음 */
export function dueText(due: string, today: string) {
  const d = dayGap(today, due);
  return d < 0 ? `${-d}일 지남` : d === 0 ? '오늘까지' : `${d}일 남음`;
}
export const mdLabel = (ds: string) => `${Number(ds.slice(5, 7))}/${Number(ds.slice(8, 10))}`;
