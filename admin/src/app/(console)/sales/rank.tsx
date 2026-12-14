'use client';

import type { ReactNode } from 'react';
import {
  addDays, addYm, dayRows, lastDay, man, pctS, today, ymNow,
  type SalesData, type SetSub, type Sub,
} from './sales-data';
import { K, Seg, storeNames } from './ui';

type Amt = Record<string, number>;

/* ---------- 기존 rk* 도우미 ---------- */
function rkPeriod(unit: string, key: string): [string, string, string] {
  const td = today();
  if (unit === 'day') return [key, key, Number(key.slice(5, 7)) + '/' + Number(key.slice(8)) + ' (' + '일월화수목금토'[new Date(key + 'T12:00:00+09:00').getDay()] + ')'];
  if (unit === 'month') {
    const last = key + '-' + String(lastDay(key)).padStart(2, '0');
    return [key + '-01', last < td ? last : td, key.slice(0, 4) + '년 ' + Number(key.slice(5)) + '월'];
  }
  return [key + '-01-01', key + '-12-31' < td ? key + '-12-31' : td, key + '년'];
}
function rkShift(unit: string, from: string, to: string, n: number): [string, string] {
  if (unit === 'day') return [addDays(from, n * 7), addDays(to, n * 7)];
  if (unit === 'month') {
    const f = addYm(from.slice(0, 7), n) + from.slice(7);
    const t0 = Math.min(Number(to.slice(8)), lastDay(f.slice(0, 7)));
    return [f, f.slice(0, 8) + String(t0).padStart(2, '0')];
  }
  const y = Number(from.slice(0, 4)) + n;
  return [y + from.slice(4), y + to.slice(4)];
}
function rkNav(unit: string, key: string, dir: number) {
  if (unit === 'day') return addDays(key, dir);
  if (unit === 'month') return addYm(key, dir);
  return String(Number(key) + dir);
}
function RkChg({ a, b }: { a: number | null; b: number | null | undefined }) {
  if (a == null || !b) return <span className="mut">—</span>;
  const p = a / b - 1;
  return <span className={p > 0.005 ? 'grn' : p < -0.005 ? 'red' : 'mut'}>{pctS(p, 0)}</span>;
}
function RkMove({ r, pr }: { r: number; pr?: number }) {
  if (pr == null) return <span className="xs mut">새로</span>;
  const d = pr - r;
  return d > 0 ? <span className="grn b">▲{d}</span> : d < 0 ? <span className="red b">▼{-d}</span> : <span className="mut">–</span>;
}
function RkMedal({ i }: { i: number }) {
  return i < 3 ? (
    <span style={{ display: 'inline-grid', placeItems: 'center', width: 24, height: 24, borderRadius: '50%', fontWeight: 800, fontSize: 12.5, background: ['#f6d77a', '#dfe3e8', '#f0c3a0'][i] }}>{i + 1}</span>
  ) : (
    <span className="mut b" style={{ display: 'inline-block', width: 24, textAlign: 'center' }}>{i + 1}</span>
  );
}

/**
 * 기간 매장별 매출(만원). 다 끝난 달은 월매출 표, 걸친 달은 일매출 합계.
 * 아직 불러오는 중이면 undefined
 */
function rkAmt(data: SalesData, from: string, to: string): Amt | undefined {
  const o: Amt = {};
  let loading = false;
  const cur = ymNow();
  for (let ym = from.slice(0, 7); ym <= to.slice(0, 7); ym = addYm(ym, 1)) {
    const last = ym + '-' + String(lastDay(ym)).padStart(2, '0');
    if (from <= ym + '-01' && to >= last && ym < cur) {
      const M = data.monthly(Number(ym.slice(0, 4)));
      if (M === undefined) { loading = true; continue; }
      const mi = Number(ym.slice(5)) - 1;
      M?.rows.forEach((r) => { const v = r.months[mi]; if (v) o[r.name] = (o[r.name] || 0) + v / 10_000; });
    } else {
      const D = data.daily(ym);
      if (D === undefined) { loading = true; continue; }
      dayRows(D).forEach((r) => { if (r.date >= from && r.date <= to) o[r.store] = (o[r.store] || 0) + r.amount; });
    }
  }
  if (loading) return undefined;
  Object.keys(o).forEach((k) => { if (!(o[k] > 0)) delete o[k]; });
  return o;
}

const css = '.rkm{display:none;margin-top:5px}@media(max-width:700px){.rkx{display:none}.rkm{display:block}}';

/* ===== 매출 순위 (기존 salesRank) ===== */
export function SalesRank({ data, sub, set }: { data: SalesData; sub: Sub; set: SetSub }) {
  const what = (sub.rkWhat as string) || 'store';
  const unit = (sub.rkUnit as string) || 'day';
  const td = today();
  // 기록이 있는 마지막 날 (이번 달 · 지난달 일매출에서)
  const recent = [...dayRows(data.daily(addYm(ymNow(), -1))), ...dayRows(data.daily(ymNow()))].map((r) => r.date).filter((d) => d <= td).sort();
  const lastD = recent.pop() || td;
  const defKey = unit === 'day' ? lastD : unit === 'month' ? ymNow() : td.slice(0, 4);
  let key = (sub['rk_' + unit] as string) || defKey;
  if (key > defKey) key = defKey;
  const [from, to, label] = rkPeriod(unit, key);
  const partial = (unit === 'month' && key === ymNow()) || (unit === 'year' && key === td.slice(0, 4));
  const pName = unit === 'day' ? '지난주 같은 요일' : unit === 'month' ? (partial ? '지난달 같은 기간' : '지난달') : partial ? '작년 같은 기간' : '작년';
  return (
    <>
      <style>{css}</style>
      <div className="row wrap" style={{ gap: 10, marginBottom: 14 }}>
        <Seg k="rkWhat" opts={[['store', '매장 매출 순위'], ['menu', '메뉴 판매 순위']]} cur={what} set={set} />
        <Seg k="rkUnit" opts={[['day', '일'], ['month', '월'], ['year', '년']]} cur={unit} set={set} />
        <div className="seg">
          <button onClick={() => set({ ['rk_' + unit]: rkNav(unit, key, -1) })}>‹</button>
          <button className="on" style={{ minWidth: 120 }}>{label}{partial ? <> <span className="xs">진행 중</span></> : null}</button>
          <button
            disabled={key >= defKey}
            style={key >= defKey ? { opacity: 0.35 } : undefined}
            onClick={() => set({ ['rk_' + unit]: rkNav(unit, key, 1) })}
          >›</button>
        </div>
        {key !== defKey ? (
          <button className="btn sm ghost" onClick={() => set({ ['rk_' + unit]: '' })}>{unit === 'day' ? '최근' : unit === 'month' ? '이번 달' : '올해'}</button>
        ) : null}
      </div>
      {what === 'store' ? (
        <RkStores data={data} unit={unit} from={from} to={to} label={label} partial={partial} pName={pName} />
      ) : (
        <RkMenus data={data} sub={sub} set={set} unit={unit} label={label} />
      )}
    </>
  );
}

function RkStores({ data, unit, from, to, label, partial, pName }: { data: SalesData; unit: string; from: string; to: string; label: string; partial: boolean; pName: string }) {
  const cur = rkAmt(data, from, to);
  const [pf, pt] = rkShift(unit, from, to, -1);
  const prev = rkAmt(data, pf, pt);
  const yo = unit === 'year' ? null : unit === 'day' ? rkAmt(data, addDays(from, -364), addDays(to, -364)) : rkAmt(data, ...rkShift('year', from, to, -1));
  if (!cur || !prev || yo === undefined) return <div className="card"><div className="empty">불러오는 중…</div></div>;
  const rows = Object.entries(cur).sort((a, b) => b[1] - a[1]);
  if (!rows.length) return <div className="card"><div className="empty">{label}에 기록된 매출이 없어요</div></div>;
  const prk: Record<string, number> = {};
  Object.entries(prev).sort((a, b) => b[1] - a[1]).forEach(([n], i) => (prk[n] = i + 1));
  const tot = rows.reduce((a, r) => a + r[1], 0);
  const ptot = Object.entries(prev).filter(([n]) => cur[n] != null).reduce((a, r) => a + r[1], 0);
  const mx = rows[0][1];
  const m1 = (v: number) => man(Math.round(v * 10) / 10);
  const lastR = rows[rows.length - 1];
  const chgTxt = (): ReactNode => <RkChg a={tot} b={ptot} />;
  return (
    <>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <K l={label + ' 전체 매출' + (partial ? ' (진행 중)' : '')} v={m1(tot)} s={<>{pName} 대비 {chgTxt()}</>} />
        <K l="1위" v={rows[0][0]} s={m1(rows[0][1]) + ' · 비중 ' + Math.round((rows[0][1] / tot) * 100) + '%'} />
        <K l="매장 평균" v={m1(tot / rows.length)} s={rows.length + '곳 기준'} />
        <K l="1위와 꼴찌 차이" v={rows.length > 1 ? (rows[0][1] / Math.max(0.1, lastR[1])).toFixed(1) + '배' : '—'} s={rows.length > 1 ? lastR[0] + ' ' + m1(lastR[1]) : ''} />
      </div>
      <div className="card">
        <h3>{label} 매장 매출 순위 <span className="r xs mut rkx">순위 변동 = {pName} 순위와 비교</span></h3>
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th style={{ width: 44 }}>순위</th>
                <th>매장</th>
                <th className="rkx" style={{ minWidth: 150 }}></th>
                <th className="n">매출</th>
                <th className="n rkx">비중</th>
                <th className="n"><span className="rkx">{pName} 대비</span><span className="rkm" style={{ margin: 0 }}>대비</span></th>
                {yo ? <th className="n rkx">작년 대비</th> : null}
                <th className="n"><span className="rkx">순위 </span>변동</th>
              </tr>
              {rows.map(([n, v], i) => (
                <tr key={n}>
                  <td><RkMedal i={i} /></td>
                  <td className="b" style={{ whiteSpace: 'nowrap' }}>
                    {n}
                    <div className="hbar rkm"><i style={{ width: ((v / mx) * 100).toFixed(1) + '%' }}></i></div>
                  </td>
                  <td className="rkx"><div className="hbar"><i style={{ width: ((v / mx) * 100).toFixed(1) + '%' }}></i></div></td>
                  <td className="n b">{m1(v)}</td>
                  <td className="n mut rkx">{Math.round((v / tot) * 100)}%</td>
                  <td className="n"><RkChg a={v} b={prev[n]} /></td>
                  {yo ? <td className="n rkx"><RkChg a={v} b={yo[n]} /></td> : null}
                  <td className="n"><RkMove r={i + 1} pr={prk[n]} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          {unit === 'day'
            ? '하루 매출 기준. 작년 대비 = 52주 전 같은 요일. 오늘 · 어제는 실시간 수집 값(잠정)일 수 있어요.'
            : partial
              ? unit === 'month'
                ? '이번 달은 오늘까지, 비교는 지난달 · 작년 같은 날짜까지.'
                : '올해는 오늘까지, 비교는 작년 같은 날짜까지.'
              : '끝난 달은 월매출(시트) 값 기준.'}{' '}
          기록이 없는 매장은 빠져요.
        </div>
      </div>
    </>
  );
}

/* 메뉴 판매 순위: 메뉴 판매 API 가 아직 없어 조건 버튼 + 빈 상태 */
function RkMenus({ data, sub, set, unit, label }: { data: SalesData; sub: Sub; set: SetSub; unit: string; label: string }) {
  const st = (sub.rkSt as string) || '전체';
  const grp = (sub.rkG as string) || '';
  const by = (sub.rkBy as string) || 'a';
  const groups = ['메인(쭈꾸미)', '볶음밥', '사이드', '추가·사리', '주류', '음료'];
  return (
    <>
      <div className="row wrap" style={{ gap: 8, marginBottom: 12 }}>
        <Seg k="rkSt" opts={[['전체', '전체 매장'], ...storeNames(data.stores).map((s) => [s, s] as [string, string])]} cur={st} set={set} />
        <Seg k="rkG" opts={[['', '전체 메뉴'], ...groups.map((g) => [g, g.replace('(쭈꾸미)', '')] as [string, string])]} cur={grp} set={set} />
        <Seg k="rkBy" opts={[['a', '매출순'], ['q', '수량순']]} cur={by} set={set} />
      </div>
      <div className="card">
        <div className="empty">{label} 메뉴 판매 기록이 없어요{unit === 'day' ? ' (POS 연동 매장만 일별 메뉴가 있어요)' : ''}</div>
      </div>
    </>
  );
}
