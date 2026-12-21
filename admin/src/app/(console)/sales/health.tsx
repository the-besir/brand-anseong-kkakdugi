'use client';

import { addYm, costRows, fmt, salesOf, sum, today, ymNow, type SalesData } from './sales-data';
import { K } from './ui';
import { SkCards, SkKpis, SkWrap } from '@the-besir/ui';

/* ===== 매장 진단 (기존 salesHealth): 같은 매장 전년 대비 · 발주/매출(원가율) · 발주 간격 · 매출 규모로 위험 매장을 먼저 찾기 ===== */
/**
 * 매장 진단 계산 (1차 · 2차가 같이 쓴다). 불러오는 중이면 undefined.
 * 점수 100에서 깎는다: 3개월 전년 대비 · 발주/매출(원가율) · 지난달 매출 규모 · 마지막 발주
 */
export function healthModel(data: SalesData) {
  const now = ymNow();
  const yms = [3, 2, 1].map((i) => addYm(now, -i));
  const prevY = (ym: string) => Number(ym.slice(0, 4)) - 1 + ym.slice(4);
  const of = (name: string, ym: string) => salesOf(data.monthly(Number(ym.slice(0, 4))), name, Number(ym.slice(5)) - 1);
  const years = [...new Set(yms.flatMap((ym) => [Number(ym.slice(0, 4)), Number(prevY(ym).slice(0, 4))]))];
  const orders = data.orders();
  yms.forEach((ym) => data.days(ym));
  const loading = years.map((y) => data.monthly(y)).some((m) => m === undefined) || !data.stores || orders === undefined;
  const open = (data.stores || []).filter((s) => s.status !== 'CLOSED');
  if (loading) return undefined;
  const CR: Record<string, { sales: number; cost: number }> = {};
  yms.forEach((ym) => costRows(data, ym).rows.forEach((r) => { const x = (CR[r.s.id] = CR[r.s.id] || { sales: 0, cost: 0 }); x.sales += r.sales || 0; x.cost += r.cost || 0; }));
  const tot = Object.values(CR).filter((x) => x.sales > 0);
  const avgR: number | null = tot.length ? sum(tot.map((x) => x.cost)) / sum(tot.map((x) => x.sales)) : null;
  const td = today();
  const lastO: Record<string, string> = {};
  (orders || []).forEach((o) => { if (['CANCELED', 'REJECTED'].includes(o.status)) return; if (!lastO[o.storeId] || o.orderDate > lastO[o.storeId]) lastO[o.storeId] = o.orderDate; });
  const R = open
    .map((s) => {
      const cur = yms.map((ym) => of(s.name, ym)), prv = yms.map((ym) => of(s.name, prevY(ym)));
      const ok = cur.map((v, i) => v != null && prv[i] != null && prv[i]! > 0);
      const c3 = sum(cur.filter((_, i) => ok[i]) as number[]), p3 = sum(prv.filter((_, i) => ok[i]) as number[]);
      const yoy = p3 > 0 ? c3 / p3 - 1 : null;
      const lastM = cur[2];
      const lastYoy = cur[2] != null && prv[2] ? cur[2] / prv[2] - 1 : null;
      const cr = CR[s.id];
      const ratio = cr && cr.sales > 0 ? cr.cost / cr.sales : null;
      const gap = lastO[s.id] ? Math.round((Date.parse(td) - Date.parse(lastO[s.id])) / 864e5) : null;
      let score = 100;
      const why: string[] = [], todo: string[] = [];
      if (yoy != null && yoy > 0.6) why.push('전년보다 ' + Math.round(yoy * 100) + '% 높음 · POS 연동 전후 집계 기준이 다른지 확인');
      else if (yoy != null && yoy <= -0.2) { score -= 30; why.push('최근 3개월 매출 전년 대비 ' + Math.round(yoy * 100) + '%'); todo.push('점주 면담 · 상권 변화(경쟁점 · 공사) 확인'); }
      else if (yoy != null && yoy <= -0.1) { score -= 15; why.push('최근 3개월 매출 전년 대비 ' + Math.round(yoy * 100) + '%'); todo.push('지역 마케팅(리뷰 · 인스타) 점검'); }
      if (ratio != null && avgR != null) {
        const d = ratio - avgR;
        if (d >= 0.06) { score -= 20; why.push('발주/매출 ' + Math.round(ratio * 100) + '% (브랜드 평균 ' + Math.round(avgR * 100) + '%보다 높음)'); todo.push('재료 로스 · 1인분 정량 · 폐기 점검'); }
        else if (d <= -0.06) { score -= 15; why.push('발주/매출 ' + Math.round(ratio * 100) + '% (평균보다 낮음)'); todo.push('필수 재료 외부 구입(사입) 여부 확인'); }
      }
      if (lastM != null && lastM < 1200) { score -= 15; why.push('지난달 매출 ' + fmt(Math.round(lastM)) + '만 원' + ' (월 1,200만 원 미만)'); todo.push('손익분기 점검 · 폐점 위험 관리'); }
      if (gap != null && gap >= 10) { score -= 15; why.push('마지막 발주 ' + gap + '일 전'); todo.push('발주 안 하는 이유 확인'); }
      if (s.type === 'DIRECT' || /본점/.test(s.name)) todo.length = Math.min(todo.length, 1);
      return { s, yoy, lastYoy, lastM, ratio, gap, score: Math.max(0, score), why, todo, c3, p3 };
    })
    .sort((a, b) => a.score - b.score);
  const range = Number(yms[0].slice(5)) + '~' + Number(yms[2].slice(5)) + '월';
  return { R, avgR, yms, range };
}
export type HealthRow = NonNullable<ReturnType<typeof healthModel>>['R'][number];
/** 매장 진단 점수 (매출 › 매장 진단 · 매장 점검 배지에서 같이 쓴다). 받는 중이면 undefined */
export const healthOf = healthModel;
export const healthLv = (sc: number) => (sc >= 85 ? ['양호', 'grn'] : sc >= 65 ? ['주의', 'yel'] : ['위험', 'red']);

export function SalesHealth({ data }: { data: SalesData }) {
  const h = healthModel(data);
  if (!h)
    return (
      <SkWrap label="매장 진단을 불러오는 중" className="sk-page">
        <SkKpis n={4} />
        <SkCards n={4} cols={1} lines={2} />
      </SkWrap>
    );
  const { R, avgR, range } = h;
  if (!R.length) return <div className="empty">매장 데이터가 없어요</div>;
  const lv = healthLv;
  const P = (v: number | null) => (v == null ? '—' : (v >= 0 ? '+' : '') + Math.round(v * 100) + '%');
  const cnt: Record<string, number> = { 위험: 0, 주의: 0, 양호: 0 };
  R.forEach((r) => cnt[lv(r.score)[0]]++);
  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>매장 진단 <span className="r xs mut">{range} · 같은 매장 기준</span></h3>
        <div className="sm mut">매출이 작년보다 많이 빠졌거나, 발주가 매출에 비해 너무 많거나 적거나, 발주가 끊긴 매장을 먼저 보여드려요. 점수가 낮을수록 먼저 챙겨야 할 매장이에요.</div>
      </div>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <K l="위험" v={cnt['위험'] + '곳'} s="먼저 챙길 매장" />
        <K l="주의" v={cnt['주의'] + '곳'} s="지켜볼 매장" />
        <K l="양호" v={cnt['양호'] + '곳'} s="" />
        <K l="브랜드 평균 발주/매출" v={avgR == null ? '—' : Math.round(avgR * 100) + '%'} s={range + ' · 제때 발주 기준'} />
      </div>
      {R.map((r) => {
        const [l, c] = lv(r.score);
        return (
          <div key={r.s.id} className="card" style={{ marginBottom: 10 }}>
            <div className="row wrap" style={{ gap: '6px 10px', alignItems: 'center' }}>
              <b style={{ fontSize: 17, whiteSpace: 'nowrap' }}>{r.s.name}</b>
              <span className={'tag ' + c}>{l} {r.score}점</span>
              <span className="grow"></span>
              <span className="xs mut" style={{ whiteSpace: 'nowrap' }}>
                지난달 {r.lastM != null ? fmt(Math.round(r.lastM)) + '만 원' : '—'} · 전년 {P(r.lastYoy)}
              </span>
            </div>
            <div className="row wrap xs" style={{ gap: 14, marginTop: 8 }}>
              <span>3개월 전년 대비 <b className={r.yoy != null && r.yoy < -0.1 ? 'red' : r.yoy != null && r.yoy > 0 ? 'grn' : ''}>{P(r.yoy)}</b></span>
              <span>발주/매출 <b>{r.ratio == null ? '—' : Math.round(r.ratio * 100) + '%'}</b></span>
              <span>마지막 발주 <b>{r.gap == null ? '—' : r.gap === 0 ? '오늘' : r.gap + '일 전'}</b></span>
            </div>
            {r.why.length ? (
              <div className="sm" style={{ marginTop: 8 }}>
                {r.why.map((w, i) => <span key={i}>{i ? <br /> : null}· {w}</span>)}
              </div>
            ) : (
              <div className="sm mut" style={{ marginTop: 8 }}>특이사항 없음</div>
            )}
            {r.todo.length ? (
              <div className="row wrap" style={{ gap: 6, marginTop: 8 }}>
                {r.todo.map((t) => <span key={t} className="tag blu">{t}</span>)}
              </div>
            ) : null}
          </div>
        );
      })}
      <div className="xs mut">
        점수: 3개월 매출 전년 대비 -20% 이하 -30점 · -10% 이하 -15점 / 발주/매출이 브랜드 평균보다 6%p 이상 높으면 -20점(로스 의심), 6%p 이상 낮으면 -15점(외부 구입 의심) / 지난달 매출 1,200만 원 미만 -15점 / 발주 10일 이상 없음 -15점. 매출은 POS 실매출(청주지웰시티는 월매출 표), 발주는 제때 주문(부가세 포함) 기준이에요.
      </div>
    </>
  );
}
