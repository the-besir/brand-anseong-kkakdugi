import { COMP_BR } from '../comp-data';

/* =====================================================================
 * 경쟁 · 배달 2차: 세 탭이 같이 쓰는 타입 · 숫자 표기 · 작은 계산.
 * 데이터 모양은 옛 화면(page.tsx)과 같다 (API: stores · comp/near · comp/dlv).
 * ===================================================================== */

export interface Store {
  id: string;
  name: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  status: 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
  /** 계약 시작일 (YYYY-MM-DD). 우리 브랜드의 개점 · 가맹 시작을 셀 때 쓴다 */
  contractStart?: string | null;
}

export interface NearPlace {
  id: string;
  name: string;
  category: string;
  distance: number;
  address: string;
  phone: string;
  url: string;
  direct: boolean;
  /** 오픈업 건물 이름 · 추정 월매출(만 원) · 매장 수 */
  building?: string;
  buildingSales?: number | null;
  buildingStores?: number;
}
export interface Scan {
  storeId: string;
  radius: number;
  at: string;
  places: NearPlace[];
}

export interface DlvRating {
  baemin: number | null;
  coupang: number | null;
  at: string;
}
export interface DlvRow {
  storeId: string;
  days: number;
  total: number;
  delivery: number;
  takeout: number;
  share: number | null;
  prevShare: number | null;
  rating: DlvRating | null;
}

export const fmt = (n: number, d = 0) => n.toLocaleString('ko-KR', { maximumFractionDigits: d });
/** 만 원 → '1억 180만' / '3,121만' */
export const manW = (v: number | null | undefined) => {
  if (v == null || !isFinite(v)) return '—';
  const a = Math.round(Math.abs(v));
  const sg = v < 0 ? '−' : '';
  if (a >= 10000) {
    const e = Math.floor(a / 10000);
    const r = a - e * 10000;
    return `${sg}${e}억${r ? ` ${fmt(r)}만` : ''}`;
  }
  return `${sg}${fmt(a)}만`;
};
/** 좁은 칸용: 1.8억 / 8,160만 */
export const manS = (v: number | null | undefined) => {
  if (v == null || !isFinite(v)) return '—';
  return Math.abs(v) >= 10000 ? `${(Math.round(v / 1000) / 10).toFixed(1).replace(/\.0$/, '')}억` : `${fmt(Math.round(v))}만`;
};
/** 원 → 만 원 표기 */
export const wonM = (v: number) => manW(v / 10000);
export const wonS = (v: number) => manS(v / 10000);
/** 부호 붙은 정수: +3 · −4 · 0 */
export const signed = (n: number, d = 0) => (n > 0 ? '+' : n < 0 ? '−' : '') + fmt(Math.abs(n), d);
export const md = (iso: string) => `${Number(iso.slice(5, 7))}/${Number(iso.slice(8, 10))}`;
export const dtShort = (iso: string) => {
  const d = new Date(iso);
  return `${d.getMonth() + 1}/${d.getDate()} ${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
};
export const distS = (m: number) => (m >= 1000 ? `${(m / 1000).toFixed(1)}km` : `${m}m`);
export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

const squash = (s: string) => s.replace(/[\s火]/g, '');
/** 경쟁 브랜드 표의 브랜드 이름이 들어간 가게면 그 브랜드 (옛 화면과 같은 규칙) */
export const brandOf = (name: string) => COMP_BR.slice(1).find((b) => squash(name).includes(squash(b[0])))?.[0];

/** 운영 매장 (폐업 · 거래처 제외) */
export const opStores = (stores: Store[]) => stores.filter((s) => s.status !== 'CLOSED' && s.type !== 'PARTNER');

/** 가운데 값 */
export function median(v: number[]) {
  if (!v.length) return null;
  const s = [...v].sort((a, b) => a - b);
  const m = Math.floor(s.length / 2);
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
}

/** 받침에 따라 조사를 고른다: josa('진돗가비불쭈꾸미', '은', '는') → '진돗가비불쭈꾸미는'. 숫자 · 기호로 끝나면 읽는 소리로 */
export function josa(word: string, withB: string, noB: string) {
  const ch = word.trim().slice(-1);
  const code = ch.charCodeAt(0);
  let has: boolean;
  if (code >= 0xac00 && code <= 0xd7a3) has = (code - 0xac00) % 28 !== 0;
  else has = '013678LMNRlmnr'.includes(ch); // 영 · 일 · 삼 · 육 · 칠 · 팔 (2 · 4 · 5 · 9 는 받침 없음)
  return word + (has ? withB : noB);
}
/** 만 원 단위 그대로: 10,663만 (표처럼 같은 단위로 견줄 때) */
export const manF = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : `${fmt(Math.round(v))}만`);
/** 원 → 10,663만 (같은 단위로 견줄 때) */
export const wonF = (v: number) => manF(v / 10000);
