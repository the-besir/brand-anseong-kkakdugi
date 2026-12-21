'use client';

import { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import './v2/sales-krea.css';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { addDays, salesOf, today, ymNow, type DayRec, type LiveRec, type MenuResp, type Monthly, type OrderLite, type StoreLite } from './sales-data';

/* ===== 엑셀(.xlsx) 다운로드 (기존 exportModal · xlsRows) · 서버 데이터를 그대로 내보냄 ===== */

type Cell = string | number;
type Rows = Cell[][];
interface XLSXLib {
  utils: {
    book_new(): unknown;
    aoa_to_sheet(rows: Rows): Record<string, unknown>;
    encode_range(r: { s: { r: number; c: number }; e: { r: number; c: number } }): string;
    book_append_sheet(wb: unknown, ws: unknown, name: string): void;
  };
  writeFile(wb: unknown, name: string): void;
}
declare global {
  interface Window { XLSX?: XLSXLib }
}

/** 기존 xlsxLib(): SheetJS 를 CDN 에서 그때 불러온다 */
async function xlsxLib(): Promise<XLSXLib> {
  if (window.XLSX) return window.XLSX;
  await new Promise((res, rej) => {
    const s = document.createElement('script');
    s.src = 'https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js';
    s.onload = res;
    s.onerror = () => rej(new Error('엑셀 도구를 불러오지 못했어요 (인터넷 연결 확인)'));
    document.head.appendChild(s);
  });
  return window.XLSX!;
}
async function xlsxSave(fname: string, sheets: [string, Rows][]) {
  const X = await xlsxLib();
  const wb = X.utils.book_new();
  let n = 0;
  sheets.forEach(([sn, rows]) => {
    if (!rows || rows.length < 2) return;
    const ws = X.utils.aoa_to_sheet(rows);
    ws['!cols'] = rows[0].map((_, i) => ({ wch: Math.min(48, Math.max(8, ...rows.slice(0, 300).map((r) => String(r[i] == null ? '' : r[i]).length * 1.7))) }));
    ws['!autofilter'] = { ref: X.utils.encode_range({ s: { r: 0, c: 0 }, e: { r: rows.length - 1, c: rows[0].length - 1 } }) };
    X.utils.book_append_sheet(wb, ws, sn.slice(0, 31));
    n++;
  });
  if (!n) { toast('내보낼 데이터가 없어요'); return false; }
  X.writeFile(wb, fname);
  toast('엑셀 파일을 만들었어요 · ' + fname, 3500);
  return true;
}

const ALL_SETS: Record<string, [string, string]> = {
  daily: ['일매출', '날짜별 · 매장별 매출 (전체 기간)'],
  monthly: ['월매출', '월 × 매장 표 (만원)'],
  dayx: ['채널별 일매출', '홀 · 배달 · 포장 · 점심 (POS 매장)'],
  menu: ['메뉴 판매', '월 · 매장 · 메뉴별 수량과 매출'],
  orders: ['물류 주문 (제때)', '최근 약 6개월 주문 + 품목'],
  reviews: ['네이버 리뷰', '리뷰 내용 · 별점 · 감성 · 답글 (최근 5,000건)'],
  comments: ['인스타 · 스레드 댓글', '댓글 내용 · 답글 상태 (최근 5,000건)'],
  live: ['오늘 실시간 매출', '지금 시점 매장별 매출'],
};
/** 발주 · 물류는 2차 기능이라 꺼져 있으면 목록에서 뺀다 */
export const XLS_SETS: Record<string, [string, string]> = ALL_SETS;

/** 마케팅 수신함 한 줄 (mkt/inbox) */
interface InboxRow {
  ch: 'nv' | 'ig' | 'th';
  storeId: string | null;
  at: string | null;
  author: string | null;
  rating?: number | null;
  body: string;
  sent: 'pos' | 'neg' | 'neu' | null;
  replyStatus: string;
  replyBody: string | null;
}
const REPLY: Record<string, string> = { none: '답글 없음', drafting: '작성 중', pending: '승인 대기', approved: '승인됨 · 등록 대기', posted: '게시됨', failed: '등록 실패' };
const SENT: Record<string, string> = { pos: '긍정', neg: '부정', neu: '중립' };

const DAYS_FROM = '2023-08-01';
/** 전체 기간 일매출 (400일씩 나눠 받기) */
async function allDays(): Promise<DayRec[]> {
  const out: DayRec[] = [];
  const td = today();
  for (let f = DAYS_FROM; f <= td; f = addDays(f, 400)) {
    const t = addDays(f, 399) < td ? addDays(f, 399) : td;
    out.push(...(await api<DayRec[]>(`sales/days?from=${f}&to=${t}`)));
  }
  return out;
}

const W = '일월화수목금토';
const wd = (d: string) => W[new Date(d + 'T12:00:00+09:00').getDay()];
const STATUS: Record<string, string> = { SUBMITTED: '접수', CONFIRMED: '확인', SHIPPED: '출고', DELIVERED: '배송완료', REJECTED: '반려', CANCELED: '취소', DRAFT: '임시' };

/** 기존 xlsRows(k) */
async function xlsRows(k: string, stores: Pick<StoreLite, 'id' | 'name'>[], cache: Record<string, unknown>): Promise<Rows> {
  const nm = new Map(stores.map((s) => [s.id, s.name]));
  const name = (id: string) => nm.get(id) ?? '';
  const once = async <T,>(key: string, f: () => Promise<T>): Promise<T> => (cache[key] ??= await f()) as T;
  const byDateStore = <T extends { date: string }>(a: T[], st: (x: T) => string) => a.slice().sort((x, y) => (x.date < y.date ? -1 : x.date > y.date ? 1 : st(x).localeCompare(st(y))));
  if (k === 'daily') {
    const R = byDateStore(await once('days', allDays), (r) => name(r.storeId));
    return [['날짜', '요일', '매장', '매출(만원)', '매출(원)', '비고'] as Cell[]].concat(R.map((r) => [r.date, wd(r.date), name(r.storeId), r.total / 10000, r.total, r.source === 'manual' ? '직접 입력' : '']));
  }
  if (k === 'monthly') {
    const first = await api<Monthly>(`sales/monthly?year=${ymNow().slice(0, 4)}`);
    const ys = first.years;
    if (!ys.length) return [];
    const M = new Map<number, Monthly>();
    for (const y of ys) M.set(y, y === first.year ? first : await api<Monthly>(`sales/monthly?year=${y}`));
    const names = stores.map((s) => s.name);
    const out: Rows = [['월', ...names, '합계']];
    ys.forEach((y) => {
      for (let m = 1; m <= 12; m++) {
        const ym = y + '-' + String(m).padStart(2, '0');
        if (ym > ymNow()) break;
        const v: Cell[] = names.map((n) => { const x = salesOf(M.get(y), n, m - 1); return x == null ? '' : x; });
        if (v.every((x) => x === '')) continue;
        out.push([ym, ...v, Math.round(v.reduce<number>((a, b) => a + (Number(b) || 0), 0) * 100) / 100]);
      }
    });
    return out;
  }
  if (k === 'dayx') {
    const R = byDateStore((await once('days', allDays)).filter((r) => r.hall != null || r.delivery != null || r.takeout != null || r.lunch != null), (r) => name(r.storeId));
    return [['날짜', '요일', '매장', '전체(원)', '홀(원)', '배달(원)', '포장(원)', '점심(원)'] as Cell[]].concat(
      R.map((r) => [r.date, wd(r.date), name(r.storeId), r.total, r.hall || 0, r.delivery || 0, r.takeout || 0, r.lunch || 0]),
    );
  }
  if (k === 'menu') {
    const m = await api<MenuResp>(`sales/menu?from=2020-01&to=${ymNow()}`);
    const it = new Map(m.items.map((i) => [i.id, i]));
    const CH: Record<string, string> = { hall: '홀', lunch: '점심', takeout: '포장', delivery: '배달' };
    return [['월', '매장', '메뉴그룹', '표준메뉴', '채널', '맛', '수량', '매출(원)'] as Cell[]].concat(
      m.rows.map((x) => [x.month, name(x.storeId), it.get(x.menuId)?.group || '', it.get(x.menuId)?.name || '', CH[x.channel] || x.channel, x.taste || '', x.qty, x.amount]),
    );
  }
  if (k === 'orders' || k === 'orderItems') {
    const O = (await once('orders', () => api<{ orders: OrderLite[] }>('orders'))).orders.slice().sort((a, b) => (a.orderDate < b.orderDate ? -1 : 1));
    if (k === 'orders')
      return [['주문일', '배송일', '매장', '주문번호', '주문유형', '상태', '주문수량', '출고수량', '공급가(원)', '부가세(원)', '합계(원)', '출처'] as Cell[]].concat(
        O.map((o) => [o.orderDate, o.deliveryDate || '', o.storeName || '', o.no || '', o.type === 'RETURN' ? '반품' : '일반', STATUS[o.status] || o.status, o.qty ?? '', o.outQty ?? '', o.supply, o.vat ?? '', o.total, o.source === 'JETTE' ? '제때' : '앱']),
      );
    const out: Rows = [['주문일', '배송일', '매장', '주문번호', '품목', '분류', '단위', '수량', '단가(원)', '금액(원)']];
    O.forEach((o) => o.items.forEach((i) => out.push([o.orderDate, o.deliveryDate || '', o.storeName || '', o.no || '', i.name, '', i.unit || '', i.qty, i.price ?? '', i.amount || i.qty * (i.price || 0)])));
    return out;
  }
  if (k === 'live') {
    const td = today();
    const S = (await api<LiveRec[]>('sales/live')).filter((s) => s.date === td);
    if (!S.length) return [];
    return [['날짜', '기준 시각', '매장', '결제 매출(원)', '건수', '손님', '홀(원)', '배달(원)', '포장(원)', '주문 중(원)', '주문 중 테이블'] as Cell[]].concat(
      S.map((s) => [td, new Date(Date.parse(s.at) + 9 * 3600e3).toISOString().slice(11, 16), s.name, s.total, s.orders, s.guests ?? '', (s.hall || 0) + (s.lunch || 0), s.delivery || 0, s.takeout || 0, s.openAmount || 0, s.openOrders || 0]),
    );
  }
  if (k === 'reviews' || k === 'comments') {
    const L = await api<InboxRow[]>(`mkt/inbox?ch=${k === 'reviews' ? 'nv' : 'all'}&f=all&limit=5000`);
    const R = k === 'reviews' ? L : L.filter((x) => x.ch !== 'nv');
    if (k === 'reviews')
      return [['작성일', '매장', '작성자', '별점', '본문', '감성', '답글 상태', '답글'] as Cell[]].concat(
        R.map((x) => [x.at?.slice(0, 10) ?? '', name(x.storeId ?? ''), x.author ?? '', x.rating ?? '', x.body, SENT[x.sent ?? ''] ?? '', REPLY[x.replyStatus] ?? x.replyStatus, x.replyBody ?? '']),
      );
    return [['작성일', '채널', '매장', '작성자', '본문', '감성', '답글 상태', '답글'] as Cell[]].concat(
      R.map((x) => [x.at?.slice(0, 10) ?? '', x.ch === 'ig' ? '인스타' : '스레드', name(x.storeId ?? ''), x.author ?? '', x.body, SENT[x.sent ?? ''] ?? '', REPLY[x.replyStatus] ?? x.replyStatus, x.replyBody ?? '']),
    );
  }
  return [];
}

async function exportXls(keys: string[], stores: Pick<StoreLite, 'id' | 'name'>[], label?: string) {
  try {
    if (keys.includes('menu')) toast('메뉴 데이터를 불러오는 중이에요…');
    const cache: Record<string, unknown> = {};
    const sheets: [string, Rows][] = [];
    for (const k of keys) {
      sheets.push([ALL_SETS[k] ? ALL_SETS[k][0] : k, await xlsRows(k, stores, cache)]);
      if (k === 'orders') sheets.push(['물류 품목', await xlsRows('orderItems', stores, cache)]);
    }
    await xlsxSave('안성깍두기_' + (label || keys.map((k) => ALL_SETS[k][0]).join('_')).replace(/[\\/:*?"<>|\s]+/g, '_') + '_' + today() + '.xlsx', sheets);
    return true;
  } catch (e) {
    toast('엑셀 만들기 실패: ' + (e as Error).message, 4000);
    return false;
  }
}

/** 기존 exportModal(def) */
export function ExportModal({ def, stores, onClose }: { def: string; stores: Pick<StoreLite, 'id' | 'name'>[]; onClose: () => void }) {
  const pre = ({ sales: ['daily', 'monthly', 'dayx', 'menu'], logi: ['orders'], mkt: ['reviews', 'comments'], dash: ['live', 'daily', 'monthly'] } as Record<string, string[]>)[def] || ['daily'];
  const [mounted, setMounted] = useState(false);
  const [busy, setBusy] = useState(false);
  const box = useRef<HTMLDivElement>(null);
  useEffect(() => setMounted(true), []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const run = async (keys: string[], label?: string) => {
    if (busy) return;
    setBusy(true);
    const ok = await exportXls(keys, stores, label);
    setBusy(false);
    if (ok) onClose();
  };
  if (!mounted) return null;
  return createPortal(
    <div id="modal" className="modal show tb-xls" onClick={(e) => e.target === e.currentTarget && onClose()}>
      {/* role · aria-modal: 좁은 화면(2차 틀)에서 아래 판으로 뜬다 (shell-v2-m.css, 겹침 순서는 sales-krea.css) */}
      <div className="box" ref={box} role="dialog" aria-modal="true" aria-labelledby="tb-xls-t">
        <h3 id="tb-xls-t" style={{ marginTop: 0 }}>엑셀 다운로드</h3>
        <div className="sm mut" style={{ marginBottom: 10 }}>고른 데이터를 시트별로 묶어 엑셀 파일(.xlsx) 하나로 받아요. 아이폰에서는 열린 화면에서 공유 버튼으로 저장하거나 보낼 수 있어요.</div>
        {Object.entries(XLS_SETS).map(([k, [n, d]]) => (
          <label key={k} className="row" style={{ padding: '7px 2px', gap: 10, cursor: 'pointer', borderBottom: '1px solid var(--line)' }}>
            <input type="checkbox" className="xls-k" value={k} defaultChecked={pre.includes(k)} style={{ width: 18, height: 18 }} />
            <b style={{ width: 120 }}>{n}</b>
            <span className="xs mut">{d}</span>
          </label>
        ))}
        <div className="row" style={{ marginTop: 14, gap: 8, justifyContent: 'flex-end' }}>
          <button className="btn ghost" onClick={onClose}>닫기</button>
          <button className="btn" disabled={busy} onClick={() => run(Object.keys(XLS_SETS), '전체데이터')}>전체 받기</button>
          <button
            className="btn pri"
            disabled={busy}
            onClick={() => {
              const k = [...(box.current?.querySelectorAll<HTMLInputElement>('.xls-k:checked') || [])].map((x) => x.value);
              if (!k.length) return toast('하나 이상 골라 주세요');
              run(k);
            }}
          >
            선택한 것 받기
          </button>
        </div>
      </div>
    </div>,
    document.body,
  );
}
