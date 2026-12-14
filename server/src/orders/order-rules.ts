import { kstDate } from '../common/kst';

/** 기본 발주 마감: 한국 시간 오후 3시. 설정(order.cutoffHour)으로 바꿀 수 있다 */
export const DEFAULT_CUTOFF_HOUR = 15;

const kstHour = (now: Date) =>
  Number(
    new Intl.DateTimeFormat('en-US', {
      timeZone: 'Asia/Seoul',
      hour: '2-digit',
      hourCycle: 'h23',
    }).format(now),
  );

/** 'YYYY-MM-DD' 에 n일을 더한다 */
export function addDays(ymd: string, n: number): string {
  const d = new Date(`${ymd}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

/** 배송일: 발주 다음 날. 일요일은 배송이 없어 월요일로 미룬다(제때 기록 기준) */
export function deliveryDateFor(orderYmd: string): string {
  const next = addDays(orderYmd, 1);
  return new Date(`${next}T00:00:00Z`).getUTCDay() === 0
    ? addDays(next, 1)
    : next;
}

/** 지금 발주·취소가 열려 있는지와 마감까지 남은 시간 */
export function cutoffState(
  cutoffHour = DEFAULT_CUTOFF_HOUR,
  now = new Date(),
) {
  const today = kstDate(now);
  const closeAt = new Date(
    `${today}T${String(cutoffHour).padStart(2, '0')}:00:00+09:00`,
  );
  const open = kstHour(now) < cutoffHour;
  return {
    now: now.toISOString(),
    today,
    cutoffHour,
    open,
    closeAt: closeAt.toISOString(),
    deliveryDate: deliveryDateFor(today),
  };
}

export interface PricedProduct {
  price: number;
  vatIncluded: boolean;
  taxable: boolean;
}

/** 점주에게 보이는 단가(부가세 포함) */
export function grossUnit(p: PricedProduct): number {
  return p.taxable && !p.vatIncluded ? Math.round(p.price * 1.1) : p.price;
}

/** 한 줄 금액. 제때처럼 공급가 × 수량에 과세 품목만 부가세 10%를 더한다 */
export function linePrice(p: PricedProduct, qty: number) {
  if (!p.taxable) {
    const amount = p.price * qty;
    return { supply: amount, vat: 0, amount };
  }
  if (p.vatIncluded) {
    const amount = p.price * qty;
    const supply = Math.round(amount / 1.1);
    return { supply, vat: amount - supply, amount };
  }
  const supply = p.price * qty;
  const vat = Math.round(supply * 0.1);
  return { supply, vat, amount: supply + vat };
}

/** 제때 품목명을 점주가 읽기 쉽게 다듬는다(기존 점주앱 pClean 과 같은 규칙) */
export function cleanProductName(raw: string): string {
  return String(raw || '')
    .replace(/^\s*(\(신\)|\(과세\)|NEW)\s*/g, '')
    .replace(/■\s*/g, '')
    .replace(/^\(과세\)/, '')
    .replace(/_\s*(SET|BOX|Box|box|PK|EA|KG)\s*$/, '')
    .replace(/주꾸미/g, '쭈꾸미')
    .replace(/다대기/g, '양념')
    .replace(/_/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}
