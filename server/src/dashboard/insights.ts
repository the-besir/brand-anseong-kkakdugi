/** 대시보드 · 브리핑 인사이트 계산 (DB 없이 시험할 수 있게 순수 함수로 둔다) */

export interface MetricRow {
  accountId: string | null;
  storeId: string | null;
  /** 'YYYY-MM-DD' */
  date: string;
  metrics: Record<string, unknown>;
}

export interface Snap {
  /** 가장 최근 값 합계 */
  value: number;
  /** 7일 전과 비교한 증가 (비교할 값이 있는 곳만) */
  d7: number | null;
  /** 합친 매장 · 계정 수 */
  n: number;
}

const num = (v: unknown) => (typeof v === 'number' && isFinite(v) ? v : null);

/**
 * 매장 · 계정별 최신 값 합계와 7일 증가.
 * keyOf 가 null 을 주는 줄은 뺀다(다른 플랫폼 · 닫은 매장).
 */
export function snapshot(
  rows: MetricRow[],
  field: string,
  keyOf: (r: MetricRow) => string | null,
  today: string,
): Snap | null {
  const ago = addDays(today, -7);
  const by = new Map<string, MetricRow[]>();
  for (const r of rows) {
    const k = keyOf(r);
    if (k == null || num(r.metrics[field]) == null) continue;
    const L = by.get(k) ?? [];
    L.push(r);
    by.set(k, L);
  }
  if (!by.size) return null;
  let value = 0,
    d7 = 0,
    hasD7 = false;
  for (const L of by.values()) {
    L.sort((a, b) => a.date.localeCompare(b.date));
    const last = num(L[L.length - 1].metrics[field])!;
    value += last;
    const old = [...L].reverse().find((r) => r.date <= ago);
    if (old) {
      d7 += last - num(old.metrics[field])!;
      hasD7 = true;
    }
  }
  return { value, d7: hasD7 ? d7 : null, n: by.size };
}

export function addDays(ymd: string, n: number) {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 메뉴 판매 TOP: 배달료 · 0원 옵션 · 리뷰 이벤트처럼 메뉴가 아닌 것은 뺀다 */
export const NOT_MENU = ['배달료', '옵션(0원)', '리뷰이벤트', '기타'];

export function topMenus(
  rows: { menuId: string; qty: number; amount: number }[],
  items: { id: string; name: string; group: string }[],
  n = 5,
) {
  const meta = new Map(items.map((i) => [i.id, i]));
  const by = new Map<
    string,
    { name: string; group: string; qty: number; amount: number }
  >();
  for (const r of rows) {
    const m = meta.get(r.menuId);
    if (!m || NOT_MENU.includes(m.group)) continue;
    const o = by.get(m.id) ?? {
      name: m.name,
      group: m.group,
      qty: 0,
      amount: 0,
    };
    o.qty += r.qty;
    o.amount += r.amount;
    by.set(m.id, o);
  }
  const all = [...by.values()].filter((x) => x.qty > 0);
  const total = all.reduce((a, x) => a + x.amount, 0);
  return all
    .sort((a, b) => b.qty - a.qty || b.amount - a.amount)
    .slice(0, n)
    .map((x) => ({ ...x, share: total ? x.amount / total : null }));
}
