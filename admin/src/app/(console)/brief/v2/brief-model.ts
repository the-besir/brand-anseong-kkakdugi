/**
 * 오늘의 브리핑 2차: 화면에 그릴 값 계산.
 * 브리핑 문장(듣기 · AI 요약에 쓰는 글)은 옛 화면과 같은 build.ts 로 만들고, 여기서는 그 글을 기사 단위로 나누고
 * 기사마다 붙일 숫자 · 그림 값을 옛 화면과 같은 데이터(useKkData · 뉴스 · 일정)에서 계산한다.
 */
import { BRAND, storeShort } from '@/design/brand';
import { addDays, addYm, DOW, dimOf, greeting, kstHour, man, sum, today, ymNow } from '../../_dash/kk';
import { brandSales, dailySum, heroSales, okOrder, openStores, salesOf, type KkData, type OrderRow } from '../../_dash/data';
import { alertsList } from '../../_dash/dashboard';
import type { CalData, NewsData } from '../build';

export type Tab = 'd' | 'p' | 'm';
/** 옛 화면과 같은 탭 · 순서 (오늘 · 저번 달 · 이번 달) */
export const TABS = [
  ['d', '오늘'],
  ['p', '저번 달'],
  ['m', '이번 달'],
] as const satisfies readonly (readonly [Tab, string])[];
export const isTab = (v: string): v is Tab => v === 'd' || v === 'p' || v === 'm';

/** 탭마다 듣기 제목 (읽어주기 팝업 제목 · AI 요약 글 첫 줄. 옛 화면과 같은 이름) */
export const TITLE: Record<Tab, string> = { d: '오늘의 브랜드 브리핑', m: '이번 달 브리핑', p: '저번 달 브리핑' };
export const LISTEN: Record<Tab, string> = { d: '오늘 브리핑 듣기', m: '이번 달 브리핑 듣기', p: '저번 달 브리핑 듣기' };

/* ---------- 숫자 ---------- */
/** 만원 값 → "9억 3,230만 원" */
export const wonM = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : `${man(Math.round(v))} 원`);
/** 원 값 → "1,604만 원" */
export const wonW = (v: number | null | undefined) => (v == null || !isFinite(v) ? '—' : wonM(v / 1e4));
/** 짧게 (막대 위 글자): 만원 → "5,947만" · "9.3억" */
export const wonS = (v: number) => (v >= 10000 ? `${Math.round(v / 1000) / 10}억` : `${man(Math.round(v))}`);
export const ratio = (a: number | null | undefined, b: number | null | undefined) => (a == null || !b ? null : a / b - 1);
/** "지난주 같은 요일보다 12% 많았어요" · "지난달 같은 기간과 비슷해요" (받침 있는 말만 와서 '과') */
export function cmpText(r: number | null, vs: string, past = false) {
  if (r == null || !isFinite(r)) return '';
  if (Math.abs(r) < 0.005) return `${vs}과 비슷${past ? '했어요' : '해요'}`;
  const end = r > 0 ? (past ? '많았어요' : '많아요') : past ? '적었어요' : '적어요';
  return `${vs}보다 ${Math.round(Math.abs(r) * 100)}% ${end}`;
}
const md = (d: string) => `${Number(d.slice(5, 7))}/${Number(d.slice(8, 10))}`;
const dowOf = (d: string) => DOW[new Date(d + 'T12:00:00+09:00').getDay()];

/* ---------- 브리핑 글 → 기사 ---------- */
export type Kind = 'cal' | 'sales' | 'mix' | 'rev' | 'ord' | 'store' | 'news' | 'etc';
export interface Sec {
  /** 머리말 (매출 · 리뷰 …) */
  k: string;
  kind: Kind;
  /** 화면에 보일 문장 (매장 이름에서 브랜드 이름을 빼고, 긴 매장 나열은 줄였다) */
  lines: string[];
  /** 이 부분만 들을 때 읽는 글 (옛 브리핑 글 그대로) */
  speak: string;
  /** 문장 속 첫 금액 · 건수 (모르는 머리말일 때 큰 글자로) */
  big: string;
}
const KIND: [RegExp, Kind][] = [
  [/^일정$/, 'cal'],
  [/^매출 구성$/, 'mix'],
  [/^매출$/, 'sales'],
  [/^리뷰$/, 'rev'],
  [/^(물류|발주)$/, 'ord'],
  [/^매장$/, 'store'],
  [/소식$|^외식 트렌드$|^축제$/, 'news'],
];
const ENDING = /브리핑도 해드릴까요|브리핑입니다|말씀해 주세요|말해주세요/;

/** 옛 bfSections 와 같은 방법으로 "매출: …" 머리말 단위로 나눈다. 인사말 · 마무리 말은 뺀다 */
export function parseSecs(t: string, newsTopics: string[] = []): Sec[] {
  const sents = String(t || '')
    .replace(/([다요]\.|\?)\s+/g, '$1\n')
    .split('\n')
    .map((x) => x.trim())
    .filter(Boolean);
  const out: { k: string; raw: string[] }[] = [];
  let cur: { k: string; raw: string[] } | null = null;
  sents.forEach((s, i) => {
    const m = s.match(/^([가-힣A-Za-z ]{1,8}):\s*(.*)$/);
    if (m) {
      cur = { k: m[1].trim(), raw: [m[2]] };
      out.push(cur);
    } else if (i === 0 || ENDING.test(s)) {
      /* 인사말 · 마무리 */
    } else if (cur) cur.raw.push(s);
    else {
      cur = { k: '요약', raw: [s] };
      out.push(cur);
    }
  });
  return out.map(({ k, raw }) => {
    const kind = newsTopics.includes(k) ? 'news' : (KIND.find(([re]) => re.test(k))?.[1] ?? 'etc');
    const lines = raw.flatMap((l) => l.split(/(?<=[.?!])\s+(?=\S)/)).map(tidy).filter(Boolean);
    const m = raw.join(' ').match(/(\d[\d,.]*\s?억\s?\d[\d,]*\s?만\s?원|\d[\d,.]*\s?(억|만)?\s?원|\d+\s?건)/);
    return { k, kind, lines, speak: `${k}: ${raw.join(' ')}`, big: m ? m[1] : '' };
  });
}

const ITEM = '[가-힣A-Za-z0-9]+점(?: [\\d,]+(?:억 [\\d,]+만|억|만) 원)?';
const LIST = new RegExp(`${ITEM}(?:, ${ITEM}){4,}`, 'g');
const BRAND_SP = new RegExp(`${BRAND.name} (?=[가-힣A-Za-z0-9]+점)`, 'g');
/** 읽기 좋게: "안성깍두기 동탄호수점" → "동탄호수점", 매장 다섯 곳 넘게 늘어놓은 곳은 세 곳 + "외 N곳" (전체는 그림에) */
export function tidy(s: string) {
  return s
    .replace(BRAND_SP, '')
    .replace(LIST, (m) => {
      const it = m.split(', ');
      return `${it.slice(0, 3).join(', ')} 외 ${it.length - 3}곳`;
    })
    .trim();
}

/** 지금 읽는 부분(읽어주기 한 조각)이 어느 기사인지. 못 찾으면 -1 */
export function secOf(secs: Sec[], part: string) {
  const norm = (s: string) => s.replace(/[*#•\s]/g, '');
  const p = norm(part.replace(/^[가-힣A-Za-z ]{1,8}:\s*/, '')).slice(0, 24);
  if (!p) return -1;
  return secs.findIndex((s) => norm(s.speak).includes(p));
}

/* ---------- 한 달 합 (옛 build.ts bfMo 와 같은 기준) ---------- */
export function moAgg(k: KkData, ym: string, upto?: string) {
  const by: Record<string, number> = {};
  const byDay: Record<string, number> = {};
  for (const r of k.daily) {
    if (r.date.slice(0, 7) !== ym || (upto && r.date > upto)) continue;
    const v = Number(r.amount) || 0;
    by[r.store] = (by[r.store] || 0) + v;
    byDay[r.date] = (byDay[r.date] || 0) + v;
  }
  const dl = Object.keys(byDay).sort();
  return { by, byDay, tot: sum(Object.values(by)), n: dl.length, last: dl[dl.length - 1] || '' };
}

/* ---------- 머리 (윗부분) ---------- */
export interface Kv {
  dt: string;
  dd: string;
  /** 값 앞 회색 글자 */
  s?: string;
  /** 회색 글자 색: 내림 · 위험 */
  tone?: 'up' | 'down';
}
export interface Head {
  dateLine: string;
  greet: string;
  headline: string;
  sub: string;
  /** 큰 숫자 (B 시안) */
  big: { label: string; v: number | null; r: number | null; vs: string; note: string };
  kv: Kv[];
}

export function careStores(k: KkData) {
  return [...new Set(alertsList(k).map((a) => a.store).filter((x): x is string => !!x))];
}

/** 오늘 날짜 줄: '12월 19일 토요일' */
export function todayLine() {
  const d = new Date(today() + 'T12:00:00+09:00');
  return `${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일`;
}

export function headModel(k: KkData, tab: Tab, ceo: string): Head {
  const td = today();
  const dateLine = todayLine();
  const greet = `${greeting(kstHour())}, ${ceo} 대표님`;
  const R = k.ins?.reviews;

  if (tab === 'p') {
    const pm = addYm(ymNow(), -1),
      pp = addYm(pm, -1),
      ly = addYm(pm, -12);
    const M = Number(pm.slice(5));
    const stM = k.stores.map((s) => [s.name, salesOf(k, s.name, pm)] as const).filter((x): x is readonly [string, number] => x[1] != null);
    const agg = moAgg(k, pm);
    const by: Record<string, number> = stM.length ? Object.fromEntries(stM) : agg.by;
    const tot = stM.length ? (brandSales(k, pm) ?? sum(stM.map((x) => x[1]))) : agg.tot;
    const prevT = brandSales(k, pp) ?? moAgg(k, pp).tot;
    const lyT = brandSales(k, ly) ?? moAgg(k, ly).tot;
    const dim = dimOf(pm);
    const top = Object.entries(by).sort((a, b) => b[1] - a[1])[0];
    const os = (k.orders ?? []).filter((o) => o.orderDate.slice(0, 7) === pm && okOrder(o));
    const c = R?.prevMonth;
    const rP = ratio(tot, prevT),
      rY = ratio(tot, lyT);
    return {
      dateLine,
      greet,
      headline: tot ? `${M}월 매출 ${wonM(tot)}, ${cmpText(rP, `${Number(pp.slice(5))}월`, true) || '마감했어요'}` : `${M}월 매출 자료가 아직 없어요`,
      sub: tot ? `${rY != null ? `${cmpText(rY, `작년 ${M}월`)}. ` : ''}하루 평균 ${wonM(tot / dim)}이에요.` : '월매출은 다음 달 초에 마감돼요.',
      big: { label: `${M}월 매출`, v: tot || null, r: rP, vs: `${Number(pp.slice(5))}월보다`, note: `${M}월 1일 ~ ${dim}일` },
      kv: [
        { dt: `작년 ${M}월보다`, dd: rY == null ? '—' : `${rY >= 0 ? '+' : '−'}${Math.abs(rY * 100).toFixed(1)}%`, s: lyT ? wonM(lyT) : undefined },
        { dt: '하루 평균', dd: tot ? wonM(tot / dim) : '—' },
        { dt: '1위 매장', dd: top ? wonM(top[1]) : '—', s: top ? storeShort(top[0]) : undefined },
        { dt: `${M}월 발주`, dd: k.orders ? wonW(sum(os.map((o) => o.total))) : '—', s: k.orders ? `${os.length}건` : undefined },
        { dt: `${M}월 새 리뷰`, dd: c ? `${c.n}건` : '—', s: c?.neg ? `부정 ${c.neg}건` : undefined, tone: c?.neg ? 'down' : undefined },
      ],
    };
  }

  if (tab === 'm') {
    const mo = ymNow(),
      M = Number(mo.slice(5));
    const cur = moAgg(k, mo, td);
    const dN = cur.last ? Number(cur.last.slice(8)) : 0;
    const cut = (ym: string) => `${ym}-${String(Math.min(dN, dimOf(ym))).padStart(2, '0')}`;
    const p = moAgg(k, addYm(mo, -1), cut(addYm(mo, -1)));
    const y = moAgg(k, addYm(mo, -12), cut(addYm(mo, -12)));
    const both = Object.keys(cur.by).filter((x) => (y.by[x] || 0) > 0);
    const rY = ratio(sum(both.map((x) => cur.by[x])), sum(both.map((x) => y.by[x])));
    const rP = ratio(cur.tot, p.tot);
    const avg = dN ? cur.tot / dN : 0;
    const proj = avg * dimOf(mo);
    const top = Object.entries(cur.by).sort((a, b) => b[1] - a[1])[0];
    const os = (k.orders ?? []).filter((o) => o.orderDate.slice(0, 7) === mo && okOrder(o));
    const c = R?.month;
    return {
      dateLine,
      greet,
      headline: dN ? `${M}월 ${dN}일까지 매출 ${wonM(cur.tot)}, ${cmpText(rP, '지난달 같은 기간') || '집계 중이에요'}` : `${M}월 매출은 아직 들어온 게 없어요`,
      sub: dN ? `하루 평균 ${wonM(avg)}, 이 속도면 월말 약 ${wonM(proj)}이에요.` : '매일 오전 6시에 전날 매출이 들어와요.',
      big: { label: `${M}월 매출 (1~${dN || 0}일)`, v: dN ? cur.tot : null, r: rP, vs: '지난달 같은 기간보다', note: `이 속도면 월말 약 ${wonM(proj)}` },
      kv: [
        { dt: '하루 평균', dd: dN ? wonM(avg) : '—' },
        { dt: '월말 예상', dd: dN ? wonM(proj) : '—', s: '이 속도면' },
        { dt: '작년 같은 기간보다', dd: rY == null ? '—' : `${rY >= 0 ? '+' : '−'}${Math.abs(rY * 100).toFixed(1)}%`, s: both.length < Object.keys(cur.by).length ? `같은 매장 ${both.length}곳` : undefined },
        { dt: '1위 매장', dd: top ? wonM(top[1]) : '—', s: top ? storeShort(top[0]) : undefined },
        { dt: '이번 달 발주', dd: k.orders ? wonW(sum(os.map((o) => o.total))) : '—', s: k.orders ? `${os.length}건` : undefined },
        { dt: '이번 달 새 리뷰', dd: c ? `${c.n}건` : '—', s: c?.neg ? `부정 ${c.neg}건` : undefined, tone: c?.neg ? 'down' : undefined },
      ],
    };
  }

  // 오늘
  const HS = heroSales(k);
  const yd = addDays(td, -1);
  const ydS = HS ? dailySum(k, HS.lastD) : null;
  const live = k.ins?.live ?? null;
  const ordY = (k.orders ?? []).filter((o) => o.orderDate === yd && okOrder(o));
  const care = careStores(k);
  const neg7 = R ? sum(R.neg7.map((x) => x.n)) : 0;
  const rW = HS ? ratio(HS.yday, HS.lw) : null;
  return {
    dateLine,
    greet,
    headline: HS
      ? `${HS.ydLabel} ${ydS?.n ?? HS.nSt}곳 매출 ${wonM(HS.yday)}${rW != null ? `, ${cmpText(rW, '지난주 같은 요일', true)}` : ''}`
      : '어제 매출이 아직 들어오지 않았어요',
    sub: HS
      ? `${HS.M}월은 ${Number(HS.lastD.slice(8))}일까지 ${wonM(HS.mtd)}${HS.pm ? `, ${cmpText(ratio(HS.mtd, HS.pm), '지난달 같은 기간')}` : '이에요'}.${HS.proj ? ` 이 속도면 월말 약 ${wonM(Math.round(HS.proj / 100) * 100)}이에요.` : ''}`
      : '매일 오전 6시에 전날 매출이 들어와요. 들어오면 바로 다시 만들어요.',
    big: {
      label: `${HS?.ydLabel ?? '어제'} 매출`,
      v: HS ? HS.yday : null,
      r: rW,
      vs: '지난주 같은 요일보다',
      note: HS ? `${ydS?.n ?? HS.nSt}곳${HS.partial ? ' · POS 연동 전 매장 제외' : ''}` : '아직 안 들어왔어요',
    },
    kv: [
      live ? { dt: '오늘 실시간', dd: wonW(live.total), s: `${live.stores.length}곳` } : { dt: '오늘 실시간', dd: '10시부터 집계' },
      { dt: `${HS?.M ?? Number(ymNow().slice(5))}월 누적`, dd: HS ? wonM(HS.mtd) : '—', s: HS ? `1~${Number(HS.lastD.slice(8))}일` : undefined },
      { dt: '월말 예상', dd: HS?.proj ? wonM(Math.round(HS.proj / 100) * 100) : '—', s: '이 속도면' },
      { dt: '어제 발주', dd: k.orders ? wonW(sum(ordY.map((o) => o.total || 0))) : '—', s: `${ordY.length}건` },
      { dt: '어제 새 리뷰', dd: R ? `${R.yesterday}건` : '—', s: neg7 ? `7일 부정 ${neg7}건` : '네이버 플레이스', tone: neg7 ? 'down' : undefined },
      { dt: '챙길 매장', dd: `${care.length}곳`, s: care.length ? care.slice(0, 2).map(storeShort).join(' · ') + (care.length > 2 ? ' 외' : '') : '없어요' },
    ],
  };
}

/* ---------- 기사 그림 값 ---------- */

/** 어제까지 8일 (지난주 같은 요일 → 어제) 브랜드 합 */
export function dayBars(k: KkData) {
  const HS = heroSales(k);
  const end = HS?.lastD ?? addDays(today(), -1);
  return Array.from({ length: 8 }, (_, i) => {
    const d = addDays(end, i - 7);
    const s = dailySum(k, d);
    return { d, v: s?.tot ?? null, lab: `${Number(d.slice(8))}일`, dow: dowOf(d), last: i === 7, ref: i === 0 };
  });
}

/** 어제 매출 구성 (홀 · 배달 · 포장, 원). 어제 채널별 값이 없으면 null */
export function mixParts(k: KkData) {
  const L = k.dash?.latest;
  if (!L || L.date !== addDays(today(), -1)) return null;
  const S = L.stores.filter((s) => s.hall != null || s.delivery != null || s.takeout != null);
  if (!S.length) return null;
  const parts = [
    { n: '홀', v: sum(S.map((s) => (s.hall || 0) + (s.lunch || 0))) },
    { n: '배달', v: sum(S.map((s) => s.delivery || 0)) },
    { n: '포장', v: sum(S.map((s) => s.takeout || 0)) },
  ];
  return { parts, tot: sum(parts.map((p) => p.v)), n: S.length };
}

/** 이 달 하루 매출 막대 (1일 ~ 말일, 아직 안 온 날은 null) */
export function monthBars(k: KkData, tab: 'm' | 'p') {
  const ym = tab === 'm' ? ymNow() : addYm(ymNow(), -1);
  const agg = moAgg(k, ym, tab === 'm' ? today() : undefined);
  const dim = dimOf(ym);
  const days = Array.from({ length: dim }, (_, i) => {
    const d = `${ym}-${String(i + 1).padStart(2, '0')}`;
    return { d, v: agg.byDay[d] ?? null, dow: dowOf(d) };
  });
  const has = days.filter((x) => x.v != null);
  return { ym, days, avg: has.length ? sum(has.map((x) => x.v!)) / has.length : 0, last: agg.last };
}

/** 매장 순위 (만원). 저번 달은 월매출, 이번 달은 일매출 합 (옛 브리핑 글과 같은 기준) */
export function storeRank(k: KkData, tab: 'm' | 'p') {
  let by: Record<string, number>;
  if (tab === 'p') {
    const pm = addYm(ymNow(), -1);
    const st = k.stores.map((s) => [s.name, salesOf(k, s.name, pm)] as const).filter((x): x is readonly [string, number] => x[1] != null);
    by = st.length ? Object.fromEntries(st) : moAgg(k, pm).by;
  } else by = moAgg(k, ymNow(), today()).by;
  const rows = Object.entries(by)
    .filter((x) => x[1] > 0)
    .sort((a, b) => b[1] - a[1])
    .map(([n, v]) => ({ n: storeShort(n), v }));
  return { rows, max: rows[0]?.v ?? 0 };
}

/** 발주 상태 판: 매장마다 칸 하나 (어제 · 이번 달 · 저번 달) */
export type OrdCell = { id: string; n: string; v: number; c: number; lv: 'ok' | 'none' | 'gap' | 'prep'; note: string; arrive: boolean };
export function orderBoard(k: KkData, tab: Tab): OrdCell[] | null {
  if (!k.orders) return null;
  const O = k.orders.filter(okOrder);
  const td = today(),
    yd = addDays(td, -1);
  const ym = tab === 'm' ? ymNow() : tab === 'p' ? addYm(ymNow(), -1) : '';
  const inP = (o: OrderRow) => (tab === 'd' ? o.orderDate === yd : o.orderDate.slice(0, 7) === ym);
  return openStores(k)
    .map((s) => {
      const mine = O.filter((o) => o.storeId === s.id);
      const P = mine.filter(inP);
      const lastD = mine
        .map((o) => o.orderDate)
        .filter((d) => d < td)
        .sort()
        .pop();
      const gapDays = lastD ? Math.round((Date.parse(td) - Date.parse(lastD)) / 864e5) : null;
      const prep = s.status === 'PREPARING';
      const lv: OrdCell['lv'] = prep ? 'prep' : P.length ? 'ok' : tab === 'd' && lastD && lastD <= addDays(td, -8) ? 'gap' : tab !== 'd' ? 'gap' : 'none';
      const note = prep
        ? '오픈 준비'
        : P.length
          ? tab === 'd'
            ? wonS(sum(P.map((o) => o.total)) / 1e4)
            : `${P.length}건 · ${wonS(sum(P.map((o) => o.total)) / 1e4)}`
          : lv === 'gap'
            ? tab === 'd'
              ? `${gapDays}일째 없음`
              : '발주 없음'
            : lastD
              ? `마지막 ${md(lastD)}`
              : '발주 없음';
      return { id: s.id, n: storeShort(s.name), v: sum(P.map((o) => o.total)), c: P.length, lv, note, arrive: tab === 'd' && mine.some((o) => o.deliveryDate === td) };
    })
    .sort((a, b) => (a.lv === 'prep' ? 1 : 0) - (b.lv === 'prep' ? 1 : 0) || b.v - a.v);
}

/** 일정: 오늘 (시간순) + 이번 주 남은 것 3개 */
export function calRows(c: CalData | null) {
  if (!c) return null;
  const td = today();
  const on = (e: CalData['events'][number], d: string) => e.start.slice(0, 10) <= d && e.end.slice(0, 10) >= d;
  const ev = [...c.events].sort((a, b) => a.start.localeCompare(b.start));
  const todayEv = ev.filter((e) => on(e, td)).map((e) => ({ id: e.id, at: e.allDay ? '종일' : e.start.slice(0, 10) === td ? e.start.slice(11, 16) : '이어서', t: e.title, loc: e.location }));
  const later = ev
    .filter((e) => e.start.slice(0, 10) > td)
    .slice(0, 3)
    .map((e) => ({ id: e.id, at: `${md(e.start)}(${dowOf(e.start.slice(0, 10))})`, t: e.title, loc: e.location }));
  return { todayEv, later };
}

/** 뉴스: 주제별 기사 (옛 뉴스 카드와 같은 목록). 축제는 옛 화면처럼 문장만 있고 목록 카드는 꺼 두었다 */
export function newsGroups(n: NewsData | null) {
  if (!n) return null;
  const by = new Map<string, NewsData['news']['items']>();
  for (const i of n.news.items) by.set(i.topic, [...(by.get(i.topic) ?? []), i]);
  return { ok: n.news.ok, reason: n.news.reason, groups: [...by], fest: n.festivals.ok ? n.festivals.items : [] };
}

/** 기준 시각 "12/19 06:41" (한국 시간) */
export const atLabel = (ms: number) => {
  const d = new Date(ms + 9 * 3600e3).toISOString();
  return d.slice(5, 10).replace('-', '/') + ' ' + d.slice(11, 16);
};
