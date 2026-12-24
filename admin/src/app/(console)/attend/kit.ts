/* 출/퇴근 관리 공용: 서버(api/v1/attend) 값 모양 · 시간 표기 */

export interface Site {
  id: string;
  name: string;
  short: string;
  type: 'DIRECT' | 'FRANCHISE' | 'PARTNER';
  address: string | null;
  lat: number | null;
  lng: number | null;
  radiusM: number;
  fivePlus: boolean;
  custom: boolean;
  staff: number;
}

export type Tax = 'none' | 'biz33' | 'ins4';
export const TAX_ITEMS = [
  ['none', '공제 없음'],
  ['biz33', '3.3%'],
  ['ins4', '4대보험'],
] as const;
export const taxLabel = (t: string) => TAX_ITEMS.find((x) => x[0] === t)?.[1] ?? t;

export interface Staff {
  id: string;
  name: string;
  phone: string | null;
  wage: number;
  tax: Tax;
  joinedOn: string | null;
  leftOn: string | null;
  active: boolean;
  memo: string | null;
  lastLoginAt: string | null;
  stores: { id: string; name: string }[];
  workingSince: string | null;
}

export interface PunchRow {
  id: string;
  day: string;
  staffId: string;
  staffName: string;
  storeId: string;
  storeName: string;
  inAt: string;
  outAt: string | null;
  breakMin: number | null;
  minutes: number;
  inDist: number | null;
  outDist: number | null;
  source: 'app' | 'hq';
  note: string | null;
  edited: boolean;
  status: 'done' | 'working' | 'missed';
}

export interface ReqRow {
  id: string;
  day: string;
  text: string;
  status: 'open' | 'done';
  createdAt: string;
  staffId: string;
  staffName: string;
  storeId: string;
  storeName: string;
}

const KST = 9 * 3600_000;
/** 한국 시간 'YYYY-MM-DD' */
export const kday = (d: Date | string = new Date()) => new Date(new Date(d).getTime() + KST).toISOString().slice(0, 10);
/** 한국 시간 'HH:mm' */
export const khm = (d: Date | string) => new Date(new Date(d).getTime() + KST).toISOString().slice(11, 16);
/** 한국 시간 'YYYY-MM-DDTHH:mm' (날짜 · 시간 칸 값) */
export const klocal = (d: Date | string) => new Date(new Date(d).getTime() + KST).toISOString().slice(0, 16);
/** 날짜 · 시간 칸 값(한국 시간) → ISO */
export const fromLocal = (v: string) => new Date(`${v}:00+09:00`).toISOString();
export const addDay = (ymd: string, n: number) => new Date(Date.parse(`${ymd}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
const DOW = ['일', '월', '화', '수', '목', '금', '토'];
export const dayL = (ymd: string) => {
  const d = new Date(`${ymd}T00:00:00Z`);
  return `${d.getUTCMonth() + 1}/${d.getUTCDate()}(${DOW[d.getUTCDay()]})`;
};
/** 분 → '7시간 30분' */
export const dur = (min: number) => {
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? (m ? `${h}시간 ${m}분` : `${h}시간`) : `${m}분`;
};
/** 분 → '7.5' 시간 (표) */
export const hours = (min: number) => (Math.round((min / 60) * 10) / 10).toLocaleString('ko-KR');
export const phoneL = (p: string | null) => {
  const d = (p ?? '').replace(/[^0-9]/g, '');
  return d.length === 11 ? `${d.slice(0, 3)}-${d.slice(3, 7)}-${d.slice(7)}` : d.length === 10 ? `${d.slice(0, 3)}-${d.slice(3, 6)}-${d.slice(6)}` : (p ?? '');
};
