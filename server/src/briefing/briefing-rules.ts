/**
 * 아침 브리핑 · 마감 리포트 · 주간 리포트 푸시 문장 (AI 없이, 정해진 문장 틀).
 * 푸시는 200자에서 잘리므로 중요한 숫자를 앞에 둔다. 알림함에는 전문이 남는다.
 * 금액 단위는 원.
 */

export interface StoreAmount {
  store: string;
  total: number;
}

const DOW = ['일', '월', '화', '수', '목', '금', '토'];

export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** "12월 17일(수)" */
export function dayLabel(ymd: string) {
  const d = new Date(`${ymd}T12:00:00Z`);
  return `${d.getUTCMonth() + 1}월 ${d.getUTCDate()}일(${DOW[d.getUTCDay()]})`;
}

/** 원 → "1,644만 원" · "1억 2,300만 원" · "8천 원" */
export function won(v: number) {
  if (Math.abs(v) < 10_000) return `${Math.round(v / 1000)}천 원`;
  const man = Math.round(v / 10_000);
  const eok = Math.floor(man / 10_000);
  const rest = man % 10_000;
  if (!eok) return `${man.toLocaleString('ko-KR')}만 원`;
  return rest ? `${eok}억 ${rest.toLocaleString('ko-KR')}만 원` : `${eok}억 원`;
}

/** 앞보다 몇 % (예: "+12%", "-3%", 비슷하면 "비슷"). 비교할 값이 없으면 null */
export function pct(cur: number, prev: number | null | undefined) {
  if (!prev) return null;
  const v = (cur / prev - 1) * 100;
  if (Math.abs(v) < 0.5) return '비슷';
  return `${v > 0 ? '+' : ''}${Math.round(v)}%`;
}

const sum = (L: StoreAmount[]) => L.reduce((a, b) => a + b.total, 0);
const sorted = (L: StoreAmount[]) => [...L].sort((a, b) => b.total - a.total);

/** "1위 본점 300만 원 · 최하 오창점 120만 원" (매장이 2곳 이상일 때) */
function hiLo(L: StoreAmount[]) {
  const s = sorted(L);
  if (s.length < 2) return '';
  const lo = s[s.length - 1];
  return `1위 ${s[0].store} ${won(s[0].total)} · 최하 ${lo.store} ${won(lo.total)}`;
}

export interface ReviewCount {
  n: number;
  neg: number;
}

function reviewLine(label: string, r: ReviewCount, todo?: number) {
  const head = r.n
    ? `리뷰: ${label} ${r.n}건${r.neg ? `(부정 ${r.neg}건)` : ''}`
    : `리뷰: ${label} 새 리뷰 없음`;
  return todo ? `${head} · 답글 안 단 리뷰 ${todo}건` : head;
}

export interface Push {
  title: string;
  body: string;
}

// ───────── 아침 브리핑 (07:30): 어제 마감 숫자

export interface MorningIn {
  today: string;
  /** 어제 매장별 확정 매출 */
  sales: StoreAmount[];
  /** 지난주 같은 요일 매장별 매출 */
  lastWeek: StoreAmount[];
  reviews: ReviewCount;
  /** 최근 30일 답글 안 단 리뷰 */
  todo: number;
  approvals: number;
  /** 발주(2차 기능이 켜졌을 때만): 오늘 배송 받는 매장 */
  deliveries?: string[];
}

export function morning(d: MorningIn): Push {
  const out: string[] = [];
  if (d.sales.length) {
    const tot = sum(d.sales);
    // 지난주와 비교는 양쪽에 다 있는 매장끼리
    const both = d.sales.filter((s) =>
      d.lastWeek.some((w) => w.store === s.store),
    );
    const p = pct(
      sum(both),
      sum(d.lastWeek.filter((w) => both.some((s) => s.store === w.store))),
    );
    out.push(
      `매출: 어제 ${d.sales.length}개 매장 ${won(tot)}` +
        (p ? ` (지난주 같은 요일 ${p})` : ''),
    );
    const hl = hiLo(d.sales);
    if (hl) out.push(hl);
  } else out.push('매출: 어제 확정 매출이 아직 안 들어왔어요');
  out.push(reviewLine('어제', d.reviews, d.todo));
  if (d.approvals) out.push(`승인 대기 ${d.approvals}건`);
  if (d.deliveries?.length) out.push(`오늘 배송: ${d.deliveries.join(', ')}`);
  return {
    title: `오늘의 브리핑 · ${dayLabel(d.today)}`,
    body: out.join('\n'),
  };
}

// ───────── 마감 리포트 (21:00): 오늘 실시간 숫자

export interface EveningIn {
  today: string;
  /** 오늘 매장별 실시간 매출 (POS) */
  live: (StoreAmount & { orders: number })[];
  /** 실시간 매출을 읽은 가장 늦은 시각 'HH:mm' */
  asOf: string | null;
  /** 지난주 같은 요일 하루 매출 (같은 매장) */
  lastWeek: StoreAmount[];
  reviews: ReviewCount;
  approvals: number;
  /** 발주(2차): 오늘 들어온 발주 건수 */
  orders?: number;
}

export function evening(d: EveningIn): Push {
  const out: string[] = [];
  if (d.live.length) {
    const tot = sum(d.live);
    const n = d.live.reduce((a, b) => a + b.orders, 0);
    const lw = d.lastWeek.filter((w) =>
      d.live.some((s) => s.store === w.store),
    );
    const lwTot = sum(lw);
    out.push(
      `매출: 오늘${d.asOf ? ` ${d.asOf} 기준` : ''} ${d.live.length}개 매장 ${won(tot)}` +
        (n ? ` · 주문 ${n.toLocaleString('ko-KR')}건` : ''),
    );
    if (lwTot)
      out.push(
        `지난주 같은 요일 하루 ${won(lwTot)}의 ${Math.round((tot / lwTot) * 100)}%`,
      );
    const hl = hiLo(d.live);
    if (hl) out.push(hl);
  } else out.push('매출: 오늘 실시간 매출이 없어요 (POS 연동을 확인해 주세요)');
  out.push(reviewLine('오늘', d.reviews));
  if (d.orders != null) out.push(`오늘 발주 ${d.orders}건`);
  if (d.approvals) out.push(`승인 대기 ${d.approvals}건`);
  return {
    title: `오늘 마감 리포트 · ${dayLabel(d.today)}`,
    body: out.join('\n'),
  };
}

// ───────── 주간 리포트 (월 10:30): 지난주(월~일)

export interface WeeklyIn {
  from: string;
  to: string;
  /** 지난주 매장별 합계 */
  cur: StoreAmount[];
  /** 그 전 주 매장별 합계 */
  prev: StoreAmount[];
  /** 지난주 매출이 들어온 날 수 */
  days: number;
  reviews: ReviewCount;
  /** 발주(2차) */
  orders?: { n: number; total: number };
}

export function weekly(d: WeeklyIn): Push {
  const out: string[] = [];
  const md = (x: string) =>
    `${Number(x.slice(5, 7))}월 ${Number(x.slice(8))}일`;
  const range = `${md(d.from)}~${d.from.slice(5, 7) === d.to.slice(5, 7) ? `${Number(d.to.slice(8))}일` : md(d.to)}`;
  if (d.cur.length) {
    const tot = sum(d.cur);
    const both = d.cur.filter((s) => d.prev.some((p) => p.store === s.store));
    const p = pct(
      sum(both),
      sum(d.prev.filter((x) => both.some((s) => s.store === x.store))),
    );
    out.push(
      `매출: 지난주 ${won(tot)}` +
        (p ? ` (그 전 주 ${p})` : '') +
        (d.days ? ` · 하루 평균 ${won(tot / d.days)}` : ''),
    );
    const hl = hiLo(d.cur);
    if (hl) out.push(hl);
    // 그 전 주보다 10% 넘게 바뀐 매장
    const ch = both
      .map((s) => {
        const pv = d.prev.find((x) => x.store === s.store)!.total;
        return { store: s.store, r: pv ? s.total / pv - 1 : 0 };
      })
      .sort((a, b) => a.r - b.r);
    const dn = ch.filter((x) => x.r <= -0.1).slice(0, 2);
    const up = ch
      .filter((x) => x.r >= 0.1)
      .reverse()
      .slice(0, 2);
    const f = (x: { store: string; r: number }) =>
      `${x.store} ${x.r > 0 ? '+' : ''}${Math.round(x.r * 100)}%`;
    if (dn.length) out.push(`떨어진 매장: ${dn.map(f).join(', ')}`);
    if (up.length) out.push(`오른 매장: ${up.map(f).join(', ')}`);
  } else out.push('매출: 지난주 매출 자료가 없어요');
  out.push(reviewLine('지난주', d.reviews));
  if (d.orders)
    out.push(
      d.orders.n
        ? `발주 ${d.orders.n}건 · ${won(d.orders.total)}`
        : '발주 없음',
    );
  return { title: `주간 리포트 · ${range}`, body: out.join('\n') };
}
