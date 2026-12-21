/**
 * 발주 2차가 같이 쓰는 타입 · 계산. 값은 옛 화면(logi/page.tsx)과 같은 API(orders · stores · products)에서 온다.
 * 옛 화면 타입을 그대로 옮겼다 (서버 모양이 바뀌면 두 곳을 같이 고친다).
 */
import { useEffect, useState } from 'react';
import { storeShort } from '@/design/brand';

export type Status = 'SUBMITTED' | 'CONFIRMED' | 'SHIPPED' | 'DELIVERED' | 'REJECTED' | 'CANCELED' | 'DRAFT';
export interface OrderItem {
  name: string;
  qty: number;
  unit: string | null;
  amount: number;
}
export interface Order {
  id: string;
  no: string | null;
  source: 'JETTE' | 'DIRECT';
  type: 'NORMAL' | 'RETURN';
  storeId: string;
  storeName?: string;
  orderDate: string;
  deliveryDate: string | null;
  status: Status;
  total: number;
  qty: number;
  outQty: number | null;
  memo: string | null;
  hqNote: string | null;
  by: string;
  createdAt: string;
  items: OrderItem[];
}
export interface Cutoff {
  today: string;
  open: boolean;
  cutoffHour: number;
  closeAt: string;
  deliveryDate: string;
}
export interface Product {
  id: string;
  name: string;
  unit: string;
  category: 'REQUIRED' | 'SUPPLY';
  group: string | null;
  price: number;
  vatIncluded: boolean;
  taxable: boolean;
  cost: number | null;
  costEstimated: boolean;
  supplier: string | null;
  active: boolean;
  note: string | null;
  jetteName: string | null;
}
export interface Store {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: string;
  ownerPhone: string | null;
  ownerName?: string | null;
}

/* ---------- 상태 ---------- */
export const ST_LABEL: Record<Status, string> = {
  DRAFT: '저장만',
  SUBMITTED: '접수',
  CONFIRMED: '확정',
  SHIPPED: '출고',
  DELIVERED: '배송 완료',
  REJECTED: '반려',
  CANCELED: '취소',
};
/** 상태 이름표 색: 확정 전(파랑) · 저장만(주황) · 반려(빨강) · 배송 완료(초록), 나머지 회색 */
export const ST_TONE: Record<Status, '' | 'ok' | 'warn' | 'risk' | 'new'> = {
  DRAFT: 'warn',
  SUBMITTED: 'new',
  CONFIRMED: '',
  SHIPPED: '',
  DELIVERED: 'ok',
  REJECTED: 'risk',
  CANCELED: '',
};
export const DEAD: Status[] = ['CANCELED', 'REJECTED'];
export const isDead = (o: Order) => DEAD.includes(o.status);
/** 들어온 발주: 취소 · 반려 · 저장만 한 것은 뺀다 */
export const isIn = (o: Order) => !isDead(o) && o.status !== 'DRAFT';

/** 목록 위 거르기 칩 (P3): 상태 묶음. 이름은 줄의 상태 이름표와 같게 (접수 = 확정 전). 개수가 0인 묶음은 칩을 숨긴다 */
export type StGroup = 'all' | 'wait' | 'draft' | 'run' | 'done' | 'dead';
export const ST_GROUP: [StGroup, string][] = [
  ['all', '전체'],
  ['wait', '접수'],
  ['draft', '저장만'],
  ['run', '진행 중'],
  ['done', '배송 완료'],
  ['dead', '반려 · 취소'],
];
export const inGroup = (o: Order, g: StGroup) =>
  g === 'all'
    ? true
    : g === 'wait'
      ? o.status === 'SUBMITTED'
      : g === 'draft'
        ? o.status === 'DRAFT'
        : g === 'run'
          ? o.status === 'CONFIRMED' || o.status === 'SHIPPED'
          : g === 'done'
            ? o.status === 'DELIVERED'
            : isDead(o);

/* ---------- 매장 ---------- */
/** 옛 화면 brandStores: 취급점(PARTNER) · 폐업 빼고 (오픈 준비 포함). 대리 발주 매장 목록 */
export const brandStores = (ss: Store[]) => ss.filter((s) => s.type !== 'PARTNER' && s.status !== 'CLOSED');
/** 문을 연 매장: 발주를 받아야 하는 곳 (오픈 준비는 뺀다) */
export const openStores = (ss: Store[]) => ss.filter((s) => s.type !== 'PARTNER' && (s.status === 'OPEN' || s.status === 'CHECK'));
export const prepStores = (ss: Store[]) => ss.filter((s) => s.type !== 'PARTNER' && s.status === 'PREPARING');
export const short = (o: { storeName?: string; name?: string }, stores?: Store[], id?: string) =>
  storeShort(o.storeName ?? o.name ?? stores?.find((x) => x.id === id)?.name ?? '');

/* ---------- 날짜 (한국 시간) ---------- */
const KST_FMT = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Seoul' });
export const kstToday = () => KST_FMT.format(new Date());
export const kstNowYm = () => kstToday().slice(0, 7);
export const addYm = (ym: string, n: number) => {
  const [y, m] = ym.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + n, 1)).toISOString().slice(0, 7);
};
export const addDays = (d: string, n: number) => {
  const t = new Date(`${d}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + n);
  return t.toISOString().slice(0, 10);
};
export const lastDay = (ym: string) => new Date(Date.UTC(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0)).getUTCDate();
export const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const dow = (d: string) => new Date(`${d}T00:00:00Z`).getUTCDay();
/** 12/19(토) */
export const dayL = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}(${DOW[dow(d)]})`;
/** 12/19 */
export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/** 한국 시간 시:분 (10:25) */
export const hhmm = (iso: string) =>
  new Intl.DateTimeFormat('ko-KR', { timeZone: 'Asia/Seoul', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(new Date(iso));
export const monthRange = (ym: string) => `orders?from=${ym}-01&to=${ym}-${String(lastDay(ym)).padStart(2, '0')}`;

/** 마감까지 남은 시간 (분 단위로 자른다). 지났으면 null */
export function remainOf(closeAt: string | undefined, now = Date.now()) {
  if (!closeAt) return null;
  const ms = new Date(closeAt).getTime() - now;
  if (ms <= 0) return null;
  const h = Math.floor(ms / 3_600_000);
  const m = Math.floor((ms % 3_600_000) / 60_000);
  return { h, m, ms };
}
/** ms 마다 다시 그려 남은 시간을 맞춘다 (옛 화면은 30초) */
export function useTick(ms: number) {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = setInterval(() => setNow(Date.now()), ms);
    return () => clearInterval(t);
  }, [ms]);
  return now;
}
export const remainText = (r: { h: number; m: number } | null) => (r ? `${r.h ? `${r.h}시간 ` : ''}${r.m}분` : '');
/** 오후 3시 */
export const hourL = (h: number) => (h < 12 ? `오전 ${h}시` : h === 12 ? '낮 12시' : `오후 ${h - 12}시`);

/* ---------- 숫자 ---------- */
export const sum = (xs: number[]) => xs.reduce((a, b) => a + b, 0);
export const fmt = (n: number) => n.toLocaleString('ko-KR');
export const won = (v: number) => `${fmt(v)}원`;
/** 만 · 억 단위 글자: 1,108만 · 2억 2,372만 · 9,800원 */
export function manW(v: number) {
  const a = Math.abs(v);
  const sg = v < 0 ? '-' : '';
  if (a < 10_000) return `${sg}${fmt(a)}원`;
  const m = Math.round(a / 10_000);
  if (m < 10_000) return `${sg}${fmt(m)}만`;
  const e = Math.floor(m / 10_000);
  const r = m - e * 10_000;
  return `${sg}${e}억${r ? ` ${fmt(r)}만` : ''}`;
}
/** 공급가 → 점주가 내는 값 (부가세 포함) */
export const gross = (p: Pick<Product, 'price' | 'vatIncluded' | 'taxable'>) => (p.taxable && !p.vatIncluded ? Math.round(p.price * 1.1) : p.price);
/** 변화율(%) */
export const pct = (now: number, before: number) => (before ? (now / before - 1) * 100 : null);

/** 품목 요약: "쭈꾸미 원팩 (양념) 1kg 14팩 · 삼겹 슬라이스 2kg 8팩 외 5개" */
export function itemsLine(o: Order, n = 2) {
  if (!o.items.length) return '품목 기록 없음 (2026-05-11 이전 제때 발주)';
  const head = o.items.slice(0, n).map((i) => `${i.name} ${fmt(i.qty)}${i.unit ?? '개'}`);
  return head.join(' · ') + (o.items.length > n ? ` 외 ${o.items.length - n}개` : '');
}
