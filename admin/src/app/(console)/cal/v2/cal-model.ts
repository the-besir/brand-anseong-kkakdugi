import { storeShort } from '@/design/brand';
import { DOW, GC_COL, addDays, addYm, appEvents, dDiff, dow, lawEvents, today, type CalEv, type CalStore } from '../cal-utils';

/* =====================================================================
 * 캘린더 2차: 화면에 그리는 일정 한 줄(Item)과 날짜 계산.
 * 데이터는 옛 화면과 같다: 본사 일정(calendar/events) + 앱 일정(cal-utils 의 appEvents · lawEvents).
 * ===================================================================== */

export type Mode = 'month' | 'week' | 'day' | 'list';
/** 옛 화면의 보기 네 개 (이름 · 순서 그대로). 주소 ?tab= 값 */
export const MODES: readonly (readonly [Mode, string])[] = [
  ['month', '월'],
  ['week', '주'],
  ['day', '일'],
  ['list', '일정'],
];
export const isMode = (v: string): v is Mode => MODES.some((m) => m[0] === v);

/** 범주: 옛 화면의 색 묶음 그대로 (노랑 = 계약 · 법정, 보라 = 세무 · 로열티) */
export type Cat = 'hq' | 'law' | 'tax';
export type Kind = 'hq' | 'contract' | 'law' | 'tax' | 'royalty';
export const CATS: readonly (readonly [Cat, string])[] = [
  ['hq', '본사 일정'],
  ['law', '계약 · 법정'],
  ['tax', '세무 · 로열티'],
];
export const KIND_NAME: Record<Kind, string> = { hq: '본사 일정', contract: '계약', law: '법정', tax: '세무', royalty: '로열티' };
const ORDER: Record<Kind, number> = { contract: 0, law: 1, tax: 2, royalty: 3, hq: 4 };

export interface Item {
  key: string;
  cat: Cat;
  kind: Kind;
  /** 다 적은 이름 (팝업 · 목록) */
  title: string;
  /** 달력 칸에 쓰는 짧은 이름 */
  short: string;
  /** 첫날 · 마지막 날 (끝 포함) */
  d0: string;
  d1: string;
  /** 시간 없이 날 전체를 차지하는 막대 (종일 · 여러 날 · 앱 일정) */
  bar: boolean;
  t0?: string;
  t1?: string;
  ev?: CalEv;
  /** 본사 일정의 구글 캘린더 색 */
  col?: string;
  loc?: string;
}

const hm = (s: string) => s.slice(11, 16);

/** 앱 일정 이름을 달력 칸에 들어가게 줄인다 (팝업에는 다 적은 이름).
 *  가맹점 일정은 '무엇'을 앞에 둔다: 칸이 좁아 뒤가 잘려도 어떤 마감인지 보이게 */
export function shortTitle(t: string) {
  return t
    .replace(/^(.+) 계약 갱신 · 조건 변경 통지 기간 시작 \(만료 180일 전\)$/, '갱신 통지 시작 · $1')
    .replace(/^(.+) 갱신 거절 · 조건 변경 서면 통지 마감 \(만료 90일 전\)$/, '거절 통지 마감 · $1')
    .replace(/^(.+) 가맹계약 만료$/, '계약 만료 · $1')
    .replace(/^광고 · 판촉비 집행 내역 가맹점 통보 마감.*$/, '광고 · 판촉비 내역 통보')
    .replace(/^정보공개서 정기 변경등록 마감.*$/, '정보공개서 변경등록')
    .replace(/^법인세 신고 · 납부 마감$/, '법인세 신고 · 납부');
}

const kindOf = (title: string, c: string): Kind =>
  title === '로열티 납부일' ? 'royalty' : c === 'blu' ? 'tax' : /가맹계약 만료$|통지/.test(title) ? 'contract' : 'law';
const catOf = (k: Kind): Cat => (k === 'hq' ? 'hq' : k === 'tax' || k === 'royalty' ? 'tax' : 'law');

/** 앱 일정 (계약 만료 · 로열티 납부일 · 법정/세무) — 옛 화면 appEvents 그대로, 달마다 만든다 */
export function appItems(from: string, to: string, stores: CalStore[], due: number | null): Item[] {
  const out: Item[] = [];
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = addYm(ym, 1))
    appEvents(ym, stores, due).forEach((e, i) => {
      if (e.date < from || e.date > to) return;
      const kind = kindOf(e.title, e.c);
      const title = storeShort(e.title);
      out.push({ key: `app-${e.date}-${i}`, cat: catOf(kind), kind, title, short: shortTitle(title), d0: e.date, d1: e.date, bar: true });
    });
  return out;
}

/** 본사 일정 (구글 캘린더와 맞춘 것) */
export function hqItems(evs: CalEv[]): Item[] {
  return evs.map((e) => {
    const d0 = e.start.slice(0, 10);
    let d1 = e.end.slice(0, 10);
    // 자정에 끝나는 시간 일정은 다음 날에 그리지 않는다 (옛 화면과 같음)
    if (!e.allDay && d1 > d0 && hm(e.end) === '00:00') d1 = addDays(d1, -1);
    if (d1 < d0) d1 = d0;
    return {
      key: e.id,
      cat: 'hq',
      kind: 'hq',
      title: e.title,
      short: e.title,
      d0,
      d1,
      bar: e.allDay || d1 > d0,
      t0: e.allDay ? undefined : hm(e.start),
      t1: e.allDay ? undefined : hm(e.end),
      ev: e,
      col: GC_COL[e.color ?? ''] ?? GC_COL[''],
      loc: e.location || undefined,
    } satisfies Item;
  });
}

export const onDay = (it: Item, ds: string) => it.d0 <= ds && it.d1 >= ds;
const byTime = (a: Item, b: Item) => (a.t0 ?? '').localeCompare(b.t0 ?? '');
/** 하루 목록 순서: 앱 일정 → 종일 본사 일정 → 시간 순 (옛 화면과 같음) */
export function dayItems(items: Item[], ds: string) {
  return items
    .filter((x) => onDay(x, ds))
    .sort((a, b) => Number(!a.bar) - Number(!b.bar) || ORDER[a.kind] - ORDER[b.kind] || byTime(a, b));
}

/* ---------- 다가오는 마감 (옛 화면 '법정 · 세무 일정 앞으로 75일' + 로열티 납부일) ---------- */
export interface Due {
  date: string;
  title: string;
  short: string;
  kind: Kind;
  cat: Cat;
  /** 오늘부터 며칠 */
  d: number;
}
export const DUE_DAYS = 75;
export function deadlines(stores: CalStore[], due: number | null): Due[] {
  const td = today();
  const to = addDays(td, DUE_DAYS);
  const L: Due[] = lawEvents(td, to, stores).map((e) => {
    const kind = e.k === 'tax' ? 'tax' : kindOf(e.title, 'yel');
    const title = storeShort(e.title);
    return { date: e.date, title, short: shortTitle(title), kind, cat: catOf(kind), d: dDiff(td, e.date) };
  });
  if (due != null)
    for (let ym = td.slice(0, 7); ym <= to.slice(0, 7); ym = addYm(ym, 1)) {
      const ds = `${ym}-${String(due || 10).padStart(2, '0')}`;
      if (ds >= td && ds <= to) L.push({ date: ds, title: '로열티 납부일', short: '로열티 납부일', kind: 'royalty', cat: 'tax', d: dDiff(td, ds) });
    }
  return L.sort((a, b) => a.date.localeCompare(b.date) || ORDER[a.kind] - ORDER[b.kind]);
}
/** D-day 이름표 색: 7일 안 위험 · 30일 안 주의 (옛 화면과 같은 기준) */
export const dueLv = (d: number) => (d <= 7 ? 'is-risk' : d <= 30 ? 'is-warn' : '');
export const dLabelD = (d: number) => (d === 0 ? '오늘' : d > 0 ? `D-${d}` : `${-d}일 지남`);

/* ---------- 날짜 글자 ---------- */
export const md = (ds: string) => `${Number(ds.slice(5, 7))}/${Number(ds.slice(8))}`;
/** 12월 19일 (토) */
export const mdw = (ds: string) => `${Number(ds.slice(5, 7))}월 ${Number(ds.slice(8))}일 (${DOW[dow(ds)]})`;
/** 12월 19일 토요일 */
export const mdwLong = (ds: string) => `${Number(ds.slice(5, 7))}월 ${Number(ds.slice(8))}일 ${DOW[dow(ds)]}요일`;
/** 언제: 12월 19일 (토) 14:00 – 15:30 · 12월 3일 (목) – 12월 5일 (토) 종일 */
export function whenText(it: Item) {
  if (!it.t0) return it.d1 > it.d0 ? `${mdw(it.d0)} – ${mdw(it.d1)} · 종일` : `${mdw(it.d0)} · 종일`;
  const e = it.ev!;
  const e1 = e.end.slice(0, 10);
  return e1 > it.d0 ? `${mdw(it.d0)} ${it.t0} – ${mdw(e1)} ${it.t1}` : `${mdw(it.d0)} ${it.t0} – ${it.t1}`;
}

/* ---------- 달 · 주 계산 ---------- */
/** 달력에 그리는 날 (일요일부터, 5주 또는 6주) */
export function monthDays(ym: string) {
  const f = `${ym}-01`;
  const s = addDays(f, -dow(f));
  const days = Array.from({ length: 42 }, (_, i) => addDays(s, i));
  const rows = days[35].slice(0, 7) !== ym ? 5 : 6;
  return Array.from({ length: rows }, (_, r) => days.slice(r * 7, r * 7 + 7));
}
export const weekOf = (ds: string) => Array.from({ length: 7 }, (_, i) => addDays(addDays(ds, -dow(ds)), i));

/* ---------- 월 보기 한 주: 여러 날 막대는 줄(lane)을 나눠 가로로 잇고, 넘치면 "+N" ---------- */
export interface Seg {
  it: Item;
  lane: number;
  c0: number;
  c1: number;
  /** 앞 · 뒤로 이어지는지 (모서리를 각지게) */
  from: boolean;
  to: boolean;
}
export function layoutWeek(days: string[], items: Item[], S: number) {
  const w0 = days[0];
  const w6 = days[6];
  const col = (ds: string) => dDiff(w0, ds);
  const grid: (Item | null)[][] = [];
  const free = (l: number, c0: number, c1: number) => {
    for (let c = c0; c <= c1; c++) if (grid[l]?.[c]) return false;
    return true;
  };
  const put = (it: Item, c0: number, c1: number) => {
    let l = 0;
    while (!free(l, c0, c1)) l++;
    grid[l] = grid[l] ?? Array<Item | null>(7).fill(null);
    for (let c = c0; c <= c1; c++) grid[l][c] = it;
    return l;
  };
  const placed: { it: Item; lane: number; c0: number; c1: number }[] = [];
  items
    .filter((x) => x.bar && x.d0 <= w6 && x.d1 >= w0)
    .map((it) => ({ it, c0: Math.max(0, col(it.d0)), c1: Math.min(6, col(it.d1)) }))
    .sort((a, b) => a.c0 - b.c0 || b.c1 - b.c0 - (a.c1 - a.c0) || ORDER[a.it.kind] - ORDER[b.it.kind])
    .forEach((b) => placed.push({ ...b, lane: put(b.it, b.c0, b.c1) }));
  days.forEach((ds, c) =>
    items
      .filter((x) => !x.bar && x.d0 === ds)
      .sort(byTime)
      .forEach((it) => placed.push({ it, c0: c, c1: c, lane: put(it, c, c) })),
  );
  const need = days.map((_, c) => grid.reduce((m, row, l) => (row[c] ? l + 1 : m), 0));
  const limit = need.map((n) => (n > S ? S - 1 : S));
  const more = days.map(() => 0);
  const segs: Seg[] = [];
  for (const p of placed) {
    let run = -1;
    for (let c = p.c0; c <= p.c1 + 1; c++) {
      const vis = c <= p.c1 && p.lane < limit[c];
      if (c <= p.c1 && !vis) more[c]++;
      if (vis && run < 0) run = c;
      if (!vis && run >= 0) {
        segs.push({ it: p.it, lane: p.lane, c0: run, c1: c - 1, from: p.it.d0 < days[run], to: p.it.d1 > days[c - 1] });
        run = -1;
      }
    }
  }
  return { segs, more };
}

/* ---------- 주 · 일 보기: 겹치는 시간 일정은 칸을 나눠 나란히 ---------- */
export const H0 = 7;
export const H1 = 24;
export const toMin = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));
export interface Blk {
  it: Item;
  top: number;
  bot: number;
  col: number;
  cols: number;
}
/** 그날 시간 일정 블록 (분 단위 top · bot, 겹치면 col / cols) */
export function dayBlocks(items: Item[], ds: string): Blk[] {
  const L = items
    .filter((x) => !x.bar && x.t0 && onDay(x, ds))
    .map((it) => {
      const e = it.ev!;
      const top = Math.max(H0 * 60, it.d0 < ds ? H0 * 60 : toMin(it.t0!));
      const endDay = e.end.slice(0, 10);
      const bot = endDay > ds ? H1 * 60 : Math.max(top + 30, toMin(it.t1!));
      return { it, top, bot, col: 0, cols: 1 };
    })
    .sort((a, b) => a.top - b.top || b.bot - a.bot);
  // 겹치는 묶음마다 칸을 나눈다
  let group: Blk[] = [];
  let end = -1;
  const flush = () => {
    const ends: number[] = [];
    for (const b of group) {
      let c = ends.findIndex((x) => x <= b.top);
      if (c < 0) c = ends.length;
      ends[c] = b.bot;
      b.col = c;
    }
    group.forEach((b) => (b.cols = ends.length));
    group = [];
  };
  for (const b of L) {
    if (b.top >= end && group.length) flush();
    group.push(b);
    end = Math.max(end, b.bot);
  }
  if (group.length) flush();
  return L;
}

/** 시간 글자: 9 → 오전 9시, 13 → 오후 1시 */
export const hourLabel = (h: number) => (h < 12 ? `오전 ${h}시` : h === 12 ? '오후 12시' : `오후 ${h - 12}시`);
export { today, addDays, addYm, dow, DOW, dDiff };
