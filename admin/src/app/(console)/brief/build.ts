/**
 * 브리핑 문장 만들기 (기존 buildDayBriefing · buildMonthBriefing · buildPrevMonthBriefing).
 * 일매출 · 월매출 · 물류 발주 · 리뷰(네이버 플레이스)는 실제 값. 일정은 서버 api/v1/calendar/events(오늘 ~ 6일 뒤). 뉴스(네이버 뉴스) · 축제(관광공사, 매장 근처)는 서버 api/v1/news 에서 받는다.
 */
import { addDays, addYm, DOW, kstHour, speakMan, sum, today, ymNow } from '../_dash/kk';
import { PHASE2 } from '@/lib/phase';
import { brandSales, dailySum, okOrder, openStores, salesOf, type KkData } from '../_dash/data';

/** 서버 api/v1/news 응답 */
export interface NewsData {
  news: { ok: boolean; reason?: string; items: { topic: string; title: string; link: string; summary: string; date: string }[] };
  festivals: { ok: boolean; reason?: string; items: { title: string; address: string; start: string; end: string; store: string; km: number; link: string }[] };
}

/** 뉴스 · 축제 브리핑 문장 ("쭈꾸미 소식: …" · "외식 트렌드: …" · "축제: …") */
export function newsLines(n: NewsData | null | undefined): string[] {
  if (!n) return [];
  const out: string[] = [];
  if (n.news.ok) {
    const by = new Map<string, string[]>();
    for (const i of n.news.items) by.set(i.topic, [...(by.get(i.topic) ?? []), i.title]);
    for (const [topic, L] of by) out.push(`${topic}: ${L.slice(0, 2).map((t) => `"${t}"`).join(', ')} 소식이 있어요.`);
    if (!by.size) out.push('외식 트렌드: 이번 주 새 소식은 없어요.');
  }
  if (n.festivals.ok && n.festivals.items.length) {
    const f = n.festivals.items.slice(0, 2);
    out.push(
      `축제: ${f.map((x) => `${x.store} 근처 ${x.title}(${md2(x.start)}~${md2(x.end)})`).join(', ')}이 있어요. 손님이 늘 수 있어요.`,
    );
  }
  return out;
}

/** 서버 api/v1/calendar/events 응답 (종일: start · end = 날짜, 끝 포함 / 시간: 'YYYY-MM-DDTHH:mm') */
export interface CalData {
  events: { id: string; title: string; allDay: boolean; start: string; end: string; location: string | null }[];
}

/** 브리핑 일정 문장: 오늘 일정 전부(시간순) + 이번 주 남은 일정 3개까지. 캘린더를 못 읽었으면(권한 없음 등) 문장을 뺀다 */
export function calLine(c: CalData | null | undefined, td: string): string | null {
  if (!c) return null;
  const on = (e: CalData['events'][number], d: string) => e.start.slice(0, 10) <= d && e.end.slice(0, 10) >= d;
  const at = (e: CalData['events'][number]) => (e.allDay ? '종일' : e.start.slice(0, 10) === td ? e.start.slice(11, 16) : '');
  const dl = (d: string) => `${Number(d.slice(5, 7))}월 ${Number(d.slice(8, 10))}일(${DOW[new Date(d + 'T12:00:00+09:00').getDay()]})`;
  const ev = [...c.events].sort((a, b) => a.start.localeCompare(b.start));
  const tdEv = ev.filter((e) => on(e, td));
  const later = ev.filter((e) => e.start.slice(0, 10) > td).slice(0, 3);
  const name = (e: CalData['events'][number]) => e.title + (e.location ? `(${e.location})` : '');
  const first = tdEv.length
    ? `오늘 ${tdEv.length}건 있어요. ` + tdEv.map((e) => `${at(e)} ${name(e)}`.trim()).join(', ') + '.'
    : '오늘 잡힌 일정은 없어요.';
  const next = later.length ? ` 이번 주 남은 일정: ${later.map((e) => `${dl(e.start.slice(0, 10))} ${name(e)}`).join(', ')}.` : '';
  return `일정: ${first}${next}`;
}

const md2 = (x: string) => Number(x.slice(5, 7)) + '월 ' + Number(x.slice(8, 10)) + '일';
/** 원 → "12만 원" 식 읽기 */
const wonS = (v: number) => speakMan(Math.round(v / 1000) / 10);

export function buildDayBriefing(k: KkData, ceo: string, news?: NewsData | null, cal?: CalData | null) {
  const td = today(),
    yd = addDays(td, -1);
  const d = new Date(td + 'T12:00:00+09:00');
  const h0 = kstHour();
  const out = [`${h0 < 12 ? '좋은 아침입니다' : '안녕하세요'}, ${ceo} 대표님. ${d.getMonth() + 1}월 ${d.getDate()}일 ${DOW[d.getDay()]}요일, 오늘의 브랜드 브리핑입니다.`];
  const cl = calLine(cal, td);
  if (cl) out.push(cl);

  // 매출
  const ys = dailySum(k, yd);
  const hiLo = (d0: string) => {
    const by: Record<string, number> = {};
    k.daily
      .filter((r) => r.date === d0)
      .forEach((r) => {
        by[r.store] = (by[r.store] || 0) + (Number(r.amount) || 0);
      });
    const e = Object.entries(by).sort((a, b) => b[1] - a[1]);
    if (e.length < 2) return '';
    const hi = e[0],
      lo = e[e.length - 1];
    return ` 가장 높은 매장은 ${hi[0]} ${speakMan(Math.round(hi[1] * 10) / 10)}, 가장 낮은 매장은 ${lo[0]} ${speakMan(Math.round(lo[1] * 10) / 10)}이에요.`;
  };
  if (ys) out.push(`매출: 어제 ${ys.n}개 매장 매출은 ${speakMan(ys.tot)}입니다.` + hiLo(yd));
  else
    out.push(
      h0 >= 7
        ? '매출: 어제 매출이 아직 앱에 들어오지 않았어요. 자동 연동을 확인하고 들어오면 바로 알려드릴게요.'
        : '매출: 어제 확정 매출은 아침 6시에 들어와요. 들어오면 바로 알려드릴게요.',
    );

  // 매출 구성 (어제 채널별 값이 있을 때)
  const L = k.dash?.latest;
  if (L && L.date === yd) {
    const S = L.stores.filter((s) => s.hall != null || s.delivery != null || s.takeout != null);
    if (S.length) {
      const hall = sum(S.map((s) => (s.hall || 0) + (s.lunch || 0))),
        dlv = sum(S.map((s) => s.delivery || 0)),
        pack = sum(S.map((s) => s.takeout || 0));
      out.push(`매출 구성: 어제 POS 연동 ${S.length}개 매장 전체 매출 ${wonS(sum(S.map((s) => s.total)))} 중 홀 매출 ${wonS(hall)}, 배달 매출 ${wonS(dlv)}, 포장 매출 ${wonS(pack)}이에요.`);
    }
  }

  out.push(reviewDay(k));

  // 물류: 어제 발주 기준
  if (k.orders) {
    const O = k.orders.filter(okOrder);
    const yo = O.filter((o) => o.orderDate === yd);
    let s = '';
    if (yo.length) {
      const by: Record<string, number> = {};
      yo.forEach((o) => {
        const n = o.storeName ?? '';
        by[n] = (by[n] || 0) + (o.total || 0);
      });
      s =
        `물류: 어제(${md2(yd)}) 발주는 ${yo.length}건, 총 ${wonS(sum(yo.map((o) => o.total)))}이에요. ` +
        Object.entries(by)
          .sort((a, b) => b[1] - a[1])
          .map(([n, v]) => `${n} ${wonS(v)}`)
          .join(', ') +
        '.';
    } else {
      const last = O.filter((o) => o.orderDate < td)
        .map((o) => o.orderDate)
        .sort()
        .pop();
      s =
        `물류: 어제(${md2(yd)})는 발주가 없었어요.` +
        (last ? ` 마지막 발주는 ${md2(last)} ${[...new Set(O.filter((o) => o.orderDate === last).map((o) => o.storeName))].join(', ')}이에요.` : '');
    }
    const dv = O.filter((o) => o.deliveryDate === td);
    if (dv.length) s += ` 오늘 배송 받는 매장은 ${[...new Set(dv.map((o) => o.storeName))].join(', ')}이에요.`;
    const gap = openStores(k)
      .map((st) => ({
        n: st.name,
        l: O.filter((o) => o.storeId === st.id)
          .map((o) => o.orderDate)
          .sort()
          .pop(),
      }))
      .filter((x) => x.l && x.l <= addDays(td, -8));
    if (gap.length) s += ` ${gap.map((x) => x.n).join(', ')}은 일주일 넘게 발주가 없어요.`;
    out.push(s);
  }

  if (PHASE2) out.push(contractLine(k, td));

  out.push(...newsLines(news));
  out.push('저번 달이나 이번 달 브리핑도 해드릴까요?');
  return out.join('\n');
}

/** 가맹 계약: 만료 지남 · 90일 안에 만료 · 만료일 미입력 (가맹점만, 폐점 제외) */
function contractLine(k: KkData, td: string) {
  const F = k.stores.filter((s) => s.type === 'FRANCHISE' && s.status !== 'CLOSED');
  if (!F.length) return '가맹 계약: 운영 중인 가맹점이 없어요.';
  const dd = (e: string) => Math.round((Date.parse(e) - Date.parse(td)) / 864e5);
  const set = F.filter((s) => s.contractEnd);
  const gone = set.filter((s) => dd(s.contractEnd!) < 0);
  const soon = set.filter((s) => dd(s.contractEnd!) >= 0 && dd(s.contractEnd!) <= 90).sort((a, b) => a.contractEnd!.localeCompare(b.contractEnd!));
  const none = F.length - set.length;
  const parts: string[] = [];
  if (gone.length) parts.push(`계약이 만료된 매장이 ${gone.length}곳 있어요(${gone.map((s) => s.name).join(', ')}). 재계약 여부를 확인해 주세요.`);
  if (soon.length) parts.push(`90일 안에 만료되는 매장은 ${soon.map((s) => `${s.name} ${md2(s.contractEnd!)}(${dd(s.contractEnd!)}일 남음)`).join(', ')}이에요.`);
  if (!gone.length && !soon.length && set.length) parts.push('90일 안에 만료되는 계약은 없어요.');
  if (none) parts.push(`가맹점 ${none}곳은 계약 만료일이 비어 있어요. 계약서 화면에서 넣어 두면 만료 전에 알려드릴게요.`);
  return '가맹 계약: ' + parts.join(' ');
}

/** 한 달 일매출 (매장별 합, 만원). upto 까지 */
function bfMo(k: KkData, ym: string, upto?: string) {
  const by: Record<string, number> = {};
  const days = new Set<string>();
  k.daily.forEach((r) => {
    if (r.date.slice(0, 7) !== ym || (upto && r.date > upto)) return;
    by[r.store] = (by[r.store] || 0) + (Number(r.amount) || 0);
    days.add(r.date);
  });
  const dl = [...days].sort();
  return { by, tot: sum(Object.values(by)), n: dl.length, last: dl[dl.length - 1] || '' };
}
function bfPct(a: number | null, b: number | null) {
  if (!b || a == null) return '';
  const v = (a / b - 1) * 100;
  return Math.abs(v) < 0.5 ? '비슷해요' : Math.abs(v).toFixed(0) + '퍼센트 ' + (v > 0 ? '많아요' : '적어요');
}
const bfMan = (v: number) => speakMan(Math.round(v * 10) / 10 >= 100 ? Math.round(v) : Math.round(v * 10) / 10);
function bfOrd(k: KkData, ym: string) {
  if (!k.orders) return '';
  const os = k.orders.filter((o) => o.orderDate.slice(0, 7) === ym && okOrder(o));
  if (!os.length) return '물류 발주는 아직 없어요.';
  const none = openStores(k)
    .filter((st) => !os.some((o) => o.storeId === st.id))
    .map((x) => x.name);
  return `물류 발주는 ${os.length}건, ${wonS(sum(os.map((o) => o.total)))}이에요.` + (none.length ? ` 발주가 없는 매장은 ${none.join(', ')}이에요.` : '');
}

export function buildMonthBriefing(k: KkData) {
  const td = today(),
    mo = ymNow(),
    m = Number(mo.slice(5));
  const pm = addYm(mo, -1),
    ly = addYm(mo, -12);
  const cur = bfMo(k, mo, td);
  const out = [`${m}월 이번 달 브리핑입니다.`];
  if (!cur.n) out.push(`매출: ${m}월 일매출은 아직 들어온 게 없어요. 매일 아침 6시에 전날 매출이 들어와요.`);
  else {
    const dN = Number(cur.last.slice(8));
    const cut = (ym: string) => ym + '-' + String(Math.min(dN, new Date(Number(ym.slice(0, 4)), Number(ym.slice(5)), 0).getDate())).padStart(2, '0');
    const p = bfMo(k, pm, cut(pm)),
      y = bfMo(k, ly, cut(ly));
    const dim = new Date(Number(mo.slice(0, 4)), m, 0).getDate();
    let t = `매출: ${m}월 1일부터 ${dN}일까지 누적 매출은 ${bfMan(cur.tot)}이에요.`;
    if (p.tot) t += ` 지난달 같은 기간보다 ${bfPct(cur.tot, p.tot)}.`;
    {
      const both = Object.keys(cur.by).filter((x) => (y.by[x] || 0) > 0);
      const yc = sum(both.map((x) => cur.by[x])),
        yp = sum(both.map((x) => y.by[x]));
      if (yp) t += ` 작년 같은 기간보다는 ${bfPct(yc, yp)}` + (both.length < Object.keys(cur.by).length ? ` (작년에도 있던 ${both.length}개 매장 기준)` : '') + '.';
    }
    t += ` 하루 평균 ${bfMan(cur.tot / dN)}이고, 이 속도면 월말 약 ${bfMan((cur.tot / dN) * dim)}이 예상돼요.`;
    out.push(t);
    const e = Object.entries(cur.by).sort((a, b) => b[1] - a[1]);
    if (e.length > 1) {
      let s2 =
        `매장: 이번 달 1위는 ${e[0][0]} ${bfMan(e[0][1])}` +
        (e[1] ? `, 2위 ${e[1][0]} ${bfMan(e[1][1])}` : '') +
        (e[2] ? `, 3위 ${e[2][0]} ${bfMan(e[2][1])}` : '') +
        `이고, 가장 낮은 매장은 ${e[e.length - 1][0]} ${bfMan(e[e.length - 1][1])}이에요.`;
      const ch = e
        .map(([x, v]) => [x, p.by[x] ? v / p.by[x] - 1 : null] as const)
        .filter((x): x is readonly [string, number] => x[1] != null)
        .sort((a, b) => a[1] - b[1]);
      if (ch.length > 1) {
        const dn = ch[0],
          up = ch[ch.length - 1];
        if (up[1] > 0.05) s2 += ` 지난달 같은 기간보다 가장 많이 오른 매장은 ${up[0]}(${Math.round(up[1] * 100)}퍼센트 증가)`;
        if (dn[1] < -0.05) s2 += `${up[1] > 0.05 ? ', ' : ' '}가장 많이 떨어진 매장은 ${dn[0]}(${Math.round(-dn[1] * 100)}퍼센트 감소)`;
        if (up[1] > 0.05 || dn[1] < -0.05) s2 += '이에요.';
      }
      out.push(s2);
    }
  }
  if (k.orders) out.push('물류: 이번 달 ' + bfOrd(k, mo));
  out.push(reviewMonth(k, 'month'));
  out.push('오늘 추가 업무가 있다면 음성으로 말해주세요.');
  return out.join('\n');
}

export function buildPrevMonthBriefing(k: KkData) {
  const pm = addYm(ymNow(), -1),
    m = Number(pm.slice(5));
  const pp = addYm(pm, -1),
    ly = addYm(pm, -12);
  const out = [`${m}월 지난달 결산 브리핑입니다.`];
  const d = bfMo(k, pm);
  const stM: Record<string, number> = {};
  k.stores.forEach((st) => {
    const v = salesOf(k, st.name, pm);
    if (v != null) stM[st.name] = v;
  });
  const useM = Object.keys(stM).length > 0;
  const by = useM ? stM : d.by;
  const tot = useM ? (brandSales(k, pm) ?? sum(Object.values(stM))) : d.tot;
  if (!tot) out.push(`매출: ${m}월 매출 자료가 아직 없어요.`);
  else {
    const prevT = brandSales(k, pp) ?? bfMo(k, pp).tot,
      lyT = brandSales(k, ly) ?? bfMo(k, ly).tot;
    const dim = new Date(Number(pm.slice(0, 4)), m, 0).getDate();
    let t = `매출: ${m}월 브랜드 전체 매출은 ${bfMan(tot)}이에요.`;
    if (prevT) t += ` 전달(${Number(pp.slice(5))}월)보다 ${bfPct(tot, prevT)}.`;
    if (lyT) t += ` 작년 ${m}월보다는 ${bfPct(tot, lyT)}.`;
    t += ` 하루 평균 ${bfMan(tot / dim)}이에요.`;
    out.push(t);
    const e = Object.entries(by)
      .filter((x) => x[1] > 0)
      .sort((a, b) => b[1] - a[1]);
    if (e.length > 1) {
      let s2 =
        `매장: 1위 ${e[0][0]} ${bfMan(e[0][1])}` +
        (e[1] ? `, 2위 ${e[1][0]} ${bfMan(e[1][1])}` : '') +
        (e[2] ? `, 3위 ${e[2][0]} ${bfMan(e[2][1])}` : '') +
        `이고, 가장 낮은 매장은 ${e[e.length - 1][0]} ${bfMan(e[e.length - 1][1])}이에요.`;
      const down = e
        .map(([x]) => [x, salesOf(k, x, ly)] as const)
        .filter(([x, pv]) => pv && by[x] / pv - 1 <= -0.2)
        .map(([x, pv]) => x + '(' + Math.round((1 - by[x] / pv!) * 100) + '퍼센트 감소)');
      if (down.length) s2 += ` 작년보다 20퍼센트 넘게 떨어진 매장은 ${down.join(', ')}이에요.`;
      const upP = e
        .map(([x]) => [x, salesOf(k, x, pp) || bfMo(k, pp).by[x]] as const)
        .filter(([, pv]) => pv)
        .map(([x, pv]) => [x, by[x] / pv! - 1] as const)
        .sort((a, b) => b[1] - a[1]);
      if (upP.length && upP[0][1] > 0.05) s2 += ` 전달보다 가장 많이 오른 매장은 ${upP[0][0]}(${Math.round(upP[0][1] * 100)}퍼센트 증가)이에요.`;
      out.push(s2);
    }
  }
  if (k.orders) out.push('물류: ' + m + '월 ' + bfOrd(k, pm));
  out.push(reviewMonth(k, 'prevMonth'));
  out.push('이번 달 브리핑도 이어서 들으시려면 말씀해 주세요.');
  return out.join('\n');
}


// ───────── 리뷰 (dashboard/insights, 네이버 플레이스)

const NO_REVIEWS = '리뷰: 리뷰를 불러오지 못했어요.';

/** 오늘 브리핑: 어제 새 리뷰 · 최근 7일 부정 · 답글 안 단 리뷰 */
export function reviewDay(k: KkData) {
  const R = k.ins?.reviews;
  if (!R) return NO_REVIEWS;
  let t = R.yesterday
    ? `리뷰: 어제 네이버 플레이스 새 리뷰는 ${R.yesterday}건이에요.` +
      (R.yesterdayBy.length > 1 ? ` ${R.yesterdayBy.slice(0, 3).map((x) => `${x.name} ${x.n}건`).join(', ')}이에요.` : '')
    : '리뷰: 어제는 새 리뷰가 없었어요.';
  t += ` 최근 7일은 ${R.d7.n}건이고`;
  t += R.neg7.length ? `, 부정 리뷰가 ${R.neg7.map((x) => `${x.name} ${x.n}건`).join(', ')} 있어요.` : ' 부정 리뷰는 없어요.';
  if (R.todo30) t += ` 답글을 안 단 리뷰가 ${R.todo30}건 있어요.`;
  return t;
}

/** 이번 달 · 저번 달 브리핑: 새 리뷰 수와 긍정 · 부정 */
export function reviewMonth(k: KkData, which: 'month' | 'prevMonth') {
  const R = k.ins?.reviews;
  if (!R) return NO_REVIEWS;
  const c = R[which];
  const label = which === 'month' ? '이번 달' : Number(addYm(ymNow(), -1).slice(5)) + '월';
  if (!c.n) return `리뷰: ${label} 새 리뷰는 아직 없어요.`;
  return `리뷰: ${label} 새 리뷰는 ${c.n}건이에요. 긍정 ${c.pos}건, 부정 ${c.neg}건이에요.`;
}
