import { storeShort } from '@/design/brand';

/* =====================================================================
 * 매장 2차: 타입 · 이름표 · 계산 (옛 화면 page.tsx 와 같은 API · 같은 필드)
 * ===================================================================== */

export type StoreType = 'DIRECT' | 'FRANCHISE' | 'PARTNER';
export type StoreStatus = 'PREPARING' | 'OPEN' | 'CHECK' | 'CLOSED';
export type RoyaltyType = 'RATE' | 'FIXED' | 'NONE';

export interface Store {
  id: string;
  code: string;
  name: string;
  type: StoreType;
  status: StoreStatus;
  closeNote: string | null;
  address: string | null;
  phone: string | null;
  hours: string | null;
  /** 게시물 {지역} */
  region?: string | null;
  /** 예전 게시물 {동네} (2027-01-01 부터 안 씀, {동네} 도 지역으로 바뀐다) */
  hoods?: string | null;
  links: { place?: string; insta?: string; blog?: string; kakao?: string; threads?: string } | null;
  profile: { holiday?: string | null; delivery?: string | null; sido?: string | null; sigungu?: string | null } | null;
  ownerName: string | null;
  ownerPhone: string | null;
  ownerEmail: string | null;
  contractStart: string | null;
  contractEnd: string | null;
  royaltyType: RoyaltyType;
  royaltyValue: number | null;
  posVendor: string | null;
  posStoreId: string | null;
  note: string | null;
  aliases: string[];
  bizNo: string | null;
  bizName: string | null;
  bizOwner: string | null;
  bizType: string | null;
  bizItem: string | null;
  bizAddress: string | null;
  taxEmail: string | null;
  /** 매장 좌표 (상권 지도 · 출퇴근 · 경쟁사가 쓴다) */
  lat?: number | null;
  lng?: number | null;
}
/** geoPicked: 주소 검색 · 지도로 좌표를 골랐다 (저장할 때 그 좌표를 보낸다. 아니면 서버가 주소로 찾는다) */
export type Draft = Partial<Store> & { geoPicked?: boolean };

/* ---------- 탭 (옛 화면과 같은 키) ---------- */
export const TAB_KEYS = ['open', 'closed', 'partner'] as const;
export type Tab = (typeof TAB_KEYS)[number];
export const isTab = (v: string): v is Tab => (TAB_KEYS as readonly string[]).includes(v);
export const TAB_LABEL: Record<Tab, string> = { open: '운영', closed: '폐업', partner: '거래처' };
export const inTab = (t: Tab, s: Store) =>
  t === 'partner' ? s.type === 'PARTNER' : s.type !== 'PARTNER' && (t === 'closed' ? s.status === 'CLOSED' : s.status !== 'CLOSED');

/* ---------- 이름표 ---------- */
export const TYPE_LABEL: Record<StoreType, string> = { DIRECT: '직영', FRANCHISE: '가맹', PARTNER: '거래처' };
export const STATUS_LABEL: Record<StoreStatus, string> = { PREPARING: '오픈 준비', OPEN: '운영', CHECK: '확인 필요', CLOSED: '폐업' };
/** 상태 이름표 색: 운영은 조용히(이름표 없음), 확인 필요 = 주의, 오픈 준비 · 폐업 = 회색 */
export const STATUS_TONE: Record<StoreStatus, '' | 'ok' | 'warn' | 'risk'> = { PREPARING: '', OPEN: 'ok', CHECK: 'warn', CLOSED: '' };
export const ROYALTY_LABEL: Record<RoyaltyType, string> = { RATE: '정률 (%)', FIXED: '정액 (원)', NONE: '없음' };
/** POS: 화면은 대문자(KIWOOM · OKPOS)로 다루고, 서버가 소문자(kiwoom · okpos)로 저장한다 (POS 수집이 소문자로 찾는다) */
export const POS_LABEL: Record<string, string> = { '': '없음 · 미연동', KIWOOM: '키움포스', OKPOS: '오케이포스' };
export const posKey = (v: string | null | undefined) => {
  const k = (v ?? '').trim().toUpperCase();
  return k === 'KIWOOM' || k === 'OKPOS' ? k : '';
};
export const posName = (v: string | null | undefined) => {
  const k = posKey(v);
  return k ? POS_LABEL[k] : null;
};

export const short = (s: { name?: string | null }) => storeShort(s.name ?? '');

/* ---------- 날짜 (한국 시간 기준) ---------- */
export const kstToday = () => new Date(Date.now() + 9 * 3_600_000).toISOString().slice(0, 10);
const utc = (d: string) => Date.UTC(Number(d.slice(0, 4)), Number(d.slice(5, 7)) - 1, Number(d.slice(8, 10)));
/** a 에서 b 까지 며칠 (b 가 뒤면 +) */
export const daysBetween = (a: string, b: string) => Math.round((utc(b) - utc(a)) / 86_400_000);
export const dot = (d: string | null | undefined) => (d ? d.slice(0, 10).replace(/-/g, '.') : '—');
export const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
/** 1년 2개월 / 8개월 / 12일 */
export const span = (days: number) => {
  const d = Math.abs(days);
  if (d < 31) return `${d}일`;
  const m = Math.round(d / 30.44);
  const y = Math.floor(m / 12);
  const r = m % 12;
  return y ? `${y}년${r ? ` ${r}개월` : ''}` : `${m}개월`;
};

/* ---------- 지역 ---------- */
const SIDO: Record<string, string> = {
  서울특별시: '서울', 부산광역시: '부산', 대구광역시: '대구', 인천광역시: '인천', 광주광역시: '광주', 대전광역시: '대전', 울산광역시: '울산',
  세종특별자치시: '세종', 경기도: '경기', 강원도: '강원', 강원특별자치도: '강원', 충청북도: '충북', 충청남도: '충남', 전라북도: '전북',
  전북특별자치도: '전북', 전라남도: '전남', 경상북도: '경북', 경상남도: '경남', 제주특별자치도: '제주',
};
const SHORTS = new Set(Object.values(SIDO));
export const regionOf = (s: Store) => {
  const raw = (s.profile?.sido || s.address?.trim().split(/\s+/)[0] || '').trim();
  return SIDO[raw] ?? (SHORTS.has(raw) ? raw : raw ? raw.slice(0, 2) : '지역 없음');
};
export const cityOf = (s: Store) => (s.profile?.sigungu || s.address?.trim().split(/\s+/)[1] || '').trim();
export const placeOf = (s: Store) => [regionOf(s), cityOf(s)].filter(Boolean).join(' ');
/** 칸 지도: 시 · 도 자리 (열, 줄). 실제 모양이 아니라 대강의 위치 */
export const TILE: [string, number, number][] = [
  ['인천', 1, 1], ['서울', 2, 1], ['경기', 3, 1], ['강원', 4, 1],
  ['충남', 1, 2], ['세종', 2, 2], ['충북', 3, 2], ['경북', 4, 2],
  ['전북', 1, 3], ['대전', 2, 3], ['대구', 3, 3], ['울산', 4, 3],
  ['전남', 1, 4], ['광주', 2, 4], ['경남', 3, 4], ['부산', 4, 4],
  ['제주', 1, 5],
];

/* ---------- 계약: 가맹점만 만료를 챙긴다 (가맹사업법 통지 기간 만료 180~90일 전, 계약서 화면과 같은 기준) ---------- */
export type CLv = 'past' | 'd90' | 'd180' | 'ok' | 'none' | 'before';
export function contractOf(s: Store, td: string) {
  const watch = s.type === 'FRANCHISE' && s.status !== 'CLOSED';
  const end = s.contractEnd;
  const start = s.contractStart;
  const left = end ? daysBetween(td, end) : null;
  let lv: CLv = 'none';
  if (start && start > td) lv = 'before';
  else if (left == null || !watch) lv = 'none';
  else if (left < 0) lv = 'past';
  else if (left <= 90) lv = 'd90';
  else if (left <= 180) lv = 'd180';
  else lv = 'ok';
  const total = start && end ? daysBetween(start, end) : null;
  const gone = start ? daysBetween(start, td) : null;
  const pct = total && gone != null ? Math.max(0, Math.min(1, gone / total)) : null;
  return { watch, start, end, left, lv, total, pct };
}
export const leftText = (left: number | null) => (left == null ? '—' : left < 0 ? `${-left}일 지남` : left === 0 ? '오늘 만료' : `D-${left}`);

export const royaltyText = (s: Pick<Store, 'royaltyType' | 'royaltyValue'>) =>
  s.royaltyType === 'RATE'
    ? `정률 ${s.royaltyValue ?? '—'}%`
    : s.royaltyType === 'FIXED'
      ? `정액 ${s.royaltyValue == null ? '—' : `${Number(s.royaltyValue).toLocaleString('ko-KR')}원`}/월`
      : '없음';

/* ---------- 빠진 정보 (세금계산서 · 계약서 발송 · 매출 수집에 필요한 것) ---------- */
export function missingOf(s: Store): string[] {
  if (s.status === 'CLOSED') return [];
  const m: string[] = [];
  if (s.type !== 'PARTNER') {
    if (!s.bizNo) m.push('사업자등록번호');
    if (!s.ownerPhone) m.push('점주 연락처');
    if (s.type === 'FRANCHISE' && !s.ownerEmail) m.push('점주 이메일');
    if (s.type === 'FRANCHISE' && (!s.contractStart || !s.contractEnd)) m.push('계약 기간');
    if (s.type === 'FRANCHISE' && s.royaltyType === 'NONE') m.push('로열티 조건');
    if (s.status !== 'PREPARING' && !posKey(s.posVendor)) m.push('POS');
  } else {
    if (!s.bizNo) m.push('사업자등록번호');
    if (!s.taxEmail) m.push('세금계산서 이메일');
  }
  return m;
}

/* ---------- 챙길 일 (운영 탭 윗부분) ---------- */
export type TodoKind = 'check' | 'past' | 'd90' | 'd180' | 'prep' | 'miss';
export interface Todo {
  s: Store;
  kind: TodoKind;
  tag: string;
  tone: '' | 'warn' | 'risk';
  t: string;
  d: string;
}
const ORDER: Record<TodoKind, number> = { past: 0, check: 1, d90: 2, miss: 3, d180: 4, prep: 5 };
export function todosOf(list: Store[], td: string): Todo[] {
  const out: Todo[] = [];
  for (const s of list) {
    if (s.type === 'PARTNER' || s.status === 'CLOSED') continue;
    const n = short(s);
    const c = contractOf(s, td);
    if (s.status === 'CHECK')
      out.push({ s, kind: 'check', tag: '확인 필요', tone: 'warn', t: `${n} · 매장 정보 확인이 필요해요`, d: s.closeNote || '무엇을 확인할지 상태 메모가 없어요. 확인하고 상태를 바꿔 주세요' });
    if (c.lv === 'past')
      out.push({ s, kind: 'past', tag: '계약 만료', tone: 'risk', t: `${n} · 가맹계약이 ${-c.left!}일 전에 끝났어요`, d: `${dot(c.end)} 만료 · 갱신했다면 새 계약 기간을 넣어 주세요` });
    else if (c.lv === 'd90')
      out.push({ s, kind: 'd90', tag: `만료 D-${c.left}`, tone: 'risk', t: `${n} · 가맹계약이 ${c.left}일 뒤 끝나요`, d: `${dot(c.end)} 만료 · 갱신 통지 기한(만료 90일 전)이 지났어요` });
    else if (c.lv === 'd180')
      out.push({ s, kind: 'd180', tag: `만료 D-${c.left}`, tone: 'warn', t: `${n} · 가맹계약이 ${c.left}일 뒤 끝나요`, d: `${dot(c.end)} 만료 · 지금이 갱신 · 조건 변경 통지 기간(만료 180~90일 전)이에요` });
    if (s.status === 'PREPARING') {
      const st = s.contractStart;
      const dd = st ? daysBetween(td, st) : null;
      out.push({
        s,
        kind: 'prep',
        tag: '오픈 준비',
        tone: '',
        t: `${n} · ${st && dd != null && dd >= 0 ? `계약 시작까지 ${dd}일` : '오픈 준비 중이에요'}`,
        d: [st ? `${dot(st)} 계약 시작` : '계약 시작일 없음', s.ownerName ? `점주 ${s.ownerName}` : null, posName(s.posVendor) ? `${posName(s.posVendor)} 연결 예정` : null].filter(Boolean).join(' · '),
      });
    }
    const miss = missingOf(s);
    if (miss.length) out.push({ s, kind: 'miss', tag: '빠진 정보', tone: 'warn', t: `${n} · 정보 ${miss.length}가지가 비어 있어요`, d: `${miss.join(' · ')} — 세금계산서 · 계약서 발송 · 매출 수집에 써요` });
  }
  return out.sort((a, b) => ORDER[a.kind] - ORDER[b.kind] || (a.s.contractEnd ?? '').localeCompare(b.s.contractEnd ?? ''));
}
/** 챙길 매장 (오픈 준비만 있는 매장은 빼고) */
export const needIds = (todos: Todo[]) => new Set(todos.filter((t) => t.kind !== 'prep').map((t) => t.s.id));

/* ---------- 찾기 ---------- */
export const hit = (s: Store, q: string) => {
  const k = q.trim().replace(/\s+/g, '').toLowerCase();
  if (!k) return true;
  const digits = k.replace(/-/g, '');
  const hay = [s.name, s.code, s.ownerName, s.address, s.bizName, s.bizItem, ...(s.aliases ?? [])].filter(Boolean).join('|').replace(/\s+/g, '').toLowerCase();
  const tels = [s.phone, s.ownerPhone].filter(Boolean).join('|').replace(/-/g, '');
  return hay.includes(k) || (/^\d{3,}$/.test(digits) && tels.includes(digits));
};

/* ---------- 저장 몸통 (옛 StoreForm.save 와 같다. POS 값만 대문자로 맞춤) ---------- */
export function toBody(f: Draft) {
  return {
    name: f.name,
    type: f.type,
    status: f.status,
    closeNote: f.closeNote ?? undefined,
    address: f.address ?? undefined,
    ...(f.geoPicked ? { lat: f.lat ?? null, lng: f.lng ?? null } : {}),
    phone: f.phone ?? undefined,
    hours: f.hours ?? undefined,
    region: f.region ?? undefined,
    hoods: f.hoods ?? undefined,
    links: f.links ?? undefined,
    ownerName: f.ownerName ?? undefined,
    ownerPhone: f.ownerPhone ?? undefined,
    ownerEmail: f.ownerEmail ?? undefined,
    contractStart: f.contractStart || null,
    contractEnd: f.contractEnd || null,
    royaltyType: f.royaltyType,
    royaltyValue: f.royaltyValue === null || f.royaltyValue === undefined || String(f.royaltyValue) === '' ? null : Number(f.royaltyValue),
    posVendor: f.posVendor ?? undefined,
    posStoreId: f.posStoreId ?? undefined,
    note: f.note ?? undefined,
    bizNo: f.bizNo ?? undefined,
    bizName: f.bizName ?? undefined,
    bizOwner: f.bizOwner ?? undefined,
    bizType: f.bizType ?? undefined,
    bizItem: f.bizItem ?? undefined,
    bizAddress: f.bizAddress ?? undefined,
    taxEmail: f.taxEmail ?? undefined,
  };
}

/** 새 매장 · 새 거래처 기본값 (매장은 옛 화면과 같다) */
export const newDraft = (partner: boolean): Draft =>
  partner ? { type: 'PARTNER', status: 'OPEN', royaltyType: 'NONE', royaltyValue: null } : { type: 'FRANCHISE', status: 'PREPARING', royaltyType: 'RATE', royaltyValue: 2.2 };
