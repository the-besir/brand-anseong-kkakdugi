'use client';

import { useRef, useState, type ReactNode } from 'react';
import { toast, SkBlock, SkChart } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import {
  DOW, HR_FROM, addDays, addYm, dLabel, dailyOf, dayxOf, dow, fmt, hrsOf, kstHour, liveAgo, liveToday, man, storeOrder, sum, today, ymNow,
  type Hrs, type SalesData, type SetSub, type Sub,
} from './sales-data';
import { K, SalesSk } from './ui';

/* ===== 오늘 실시간 매출 (기존 liveCard) ===== */
export function LiveCard({ data }: { data: SalesData }) {
  const x = liveToday(data);
  const wan = (v: number) => fmt(Math.round(v / 1000) / 10, 1) + '만';
  const refresh = (
    <button className="btn sm ghost" onClick={() => data.reload('live')}>새로고침</button>
  );
  const yd = addDays(today(), -1);
  const yRows = dailyOf(data, yd.slice(0, 7)).filter((r) => r.date === yd && !r.live);
  if (data.live() === undefined)
    return (
      <div className="card live-c" style={{ marginBottom: 16 }}>
        <SkBlock lines={3} label="실시간 매출을 불러오는 중" />
      </div>
    );
  if (!x) {
    const yb: Record<string, number> = {};
    yRows.forEach((r) => { yb[r.store] = (yb[r.store] || 0) + r.amount; });
    const ye = Object.entries(yb).sort((a, b) => b[1] - a[1]);
    const yt = ye.reduce((a, b) => a + b[1], 0);
    return (
      <div className="card live-c" style={{ marginBottom: 16 }}>
        <div className="row wrap" style={{ gap: 6 }}>
          <span className="live-dot"></span>
          <b>오늘 실시간 매출</b>
          <span className="xs mut">{kstHour() < 10 ? '10시부터 10분마다 POS에서 가져와요' : '데이터를 기다리는 중이에요'}</span>
          <span className="grow"></span>
          {refresh}
        </div>
        {yt ? (
          <div className="sm" style={{ marginTop: 8 }}>
            어제 최종 <b>{fmt(Math.round(yt * 10) / 10, 1)}만</b>{' '}
            <span className="xs mut">
              · {ye.slice(0, 3).map(([n, v]) => n.replace(/점$/, '') + ' ' + fmt(Math.round(v * 10) / 10, 1) + '만').join(' · ')}
              {ye.length > 3 ? ' 외 ' + (ye.length - 3) + '곳' : ''}
            </span>
          </div>
        ) : null}
      </div>
    );
  }
  const T = x.amt || 1;
  const mx = Math.max(1, ...x.S.map((s) => s.total + (s.openAmount || 0)));
  const ydBy: Record<string, number> = {};
  yRows.forEach((r) => { ydBy[r.store] = (ydBy[r.store] || 0) + r.amount * 10000; });
  const top: Record<string, number> = {};
  x.S.forEach((s) => (s.topMenus || []).forEach(([m, q]) => { top[m] = (top[m] || 0) + Number(q); }));
  const tops = Object.entries(top).sort((a, b) => b[1] - a[1]).slice(0, 5);
  const ch: [string, number, number][] = [['홀', x.hall, 0], ['배달', x.dlv, 1], ['포장', x.pack, 2]];
  return (
    <div className="card live-c" style={{ marginBottom: 16 }}>
      <div className="row" style={{ marginBottom: 10 }}>
        <span className="live-dot on"></span>
        <b>오늘 실시간 매출</b>
        <span className="xs mut" style={{ marginLeft: 6 }}>POS {x.S.length}곳 · {liveAgo(x.at)} 업데이트</span>
        <span className="grow"></span>
        {refresh}
      </div>
      <div className="lv-top">
        <div>
          <div className="xs mut">결제 완료</div>
          <div className="lv-big">{wan(x.amt)}</div>
          <div className="xs mut">
            {x.cnt}건 · 손님 {x.persons}명{x.cnt ? ' · 객단가 ' + fmt(Math.round(x.amt / Math.max(1, x.persons) / 100) * 100) + '원' : ''}
          </div>
        </div>
        <div>
          <div className="xs mut">지금 주문 중 (미결제)</div>
          <div className="lv-big op">{wan(x.openAmt)}</div>
          <div className="xs mut">{x.openCnt} / {x.tableCnt} 테이블 사용 중</div>
        </div>
        <div>
          <div className="xs mut">매출 구성</div>
          <div className="chbar" style={{ margin: '8px 0 6px' }}>
            {ch.map(([n, v, i]) => (v ? <i key={n} className={'c' + i} style={{ width: ((v / T) * 100).toFixed(1) + '%' }}></i> : null))}
          </div>
          <div className="row xs" style={{ gap: 10, flexWrap: 'wrap' }}>
            {ch.map(([n, v, i]) => (
              <span key={n}><i className={'dot c' + i}></i>{n} <b>{wan(v)}</b></span>
            ))}
          </div>
        </div>
        <div>
          <div className="xs mut">지금까지 많이 팔린 메뉴</div>
          <div className="lv-menu">
            {tops.length ? tops.map(([m, q], i) => <span key={m}><em>{i + 1}</em>{m} <b>{q}</b></span>) : <span className="mut">아직 없어요</span>}
          </div>
        </div>
      </div>
      <div className="lv-rows">
        {x.S.slice()
          .sort((a, b) => b.total + (b.openAmount || 0) - (a.total + (a.openAmount || 0)))
          .map((s) => (
            <div key={s.storeId} className="lv-row">
              <span className="lv-n">{s.name}</span>
              <div className="lv-bar">
                <i style={{ width: ((s.total / mx) * 100).toFixed(1) + '%' }}></i>
                <i className="op" style={{ width: (((s.openAmount || 0) / mx) * 100).toFixed(1) + '%' }}></i>
              </div>
              <b className="lv-v">{wan(s.total)}</b>
              <span className="lv-s">
                {s.openOrders ? '주문중 ' + s.openOrders + '/' + s.tables + '석 ' + wan(s.openAmount || 0) : s.tables ? '빈 테이블 ' + s.tables + '석' : ''}
                {ydBy[s.name] ? ' · 어제 ' + wan(ydBy[s.name]) : ''}
              </span>
            </div>
          ))}
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>진한 막대 = 결제 완료 · 연한 막대 = 지금 테이블에서 주문 중인 금액 · POS 연동 매장 기준 (청주지웰시티점은 연동 전)</div>
    </div>
  );
}

const KK_NONFOOD = /^(소주|맥주|막걸리|청하|무알콜맥주|음료|공기밥|날치알|우동사리|치즈사리|떡사리|쌈·야채·소스 추가|.*추가)$/;

/* ===== 일매출 달력 (기존 salesDayView) ===== */
export function SalesDayView({ data, sub, set }: { data: SalesData; sub: Sub; set: SetSub }) {
  const cur = (sub.dsYm as string) || ymNow();
  const [cy, cm] = cur.split('-').map(Number);
  const stf = (sub.dsSt as string) || '';
  const pym = addYm(cur, -1);
  const all = [...dailyOf(data, pym), ...dailyOf(data, cur)];
  const D0 = all.filter((r) => !stf || r.store === stf);
  const dayTot: Record<string, number> = {};
  const dayBy: Record<string, Record<string, number>> = {};
  D0.forEach((r) => {
    dayTot[r.date] = (dayTot[r.date] || 0) + r.amount;
    (dayBy[r.date] = dayBy[r.date] || {})[r.store] = (dayBy[r.date][r.store] || 0) + r.amount;
  });
  const lead = new Date(cy, cm - 1, 1).getDay();
  const last = new Date(cy, cm, 0).getDate();
  const mdays = Array.from({ length: last }, (_, i) => cur + '-' + String(i + 1).padStart(2, '0'));
  const vals = mdays.map((d) => dayTot[d] || 0).filter((v) => v > 0);
  const mx = Math.max(1, ...vals);
  const mtot = sum(vals);
  const ptot = sum(Object.entries(dayTot).filter(([d]) => d.slice(0, 7) === pym).map(([, v]) => v));
  const best = mdays.filter((d) => dayTot[d]).sort((a, b) => dayTot[b] - dayTot[a])[0];
  const td = today();
  const dsDay = (sub.dsDay as string) || '';
  const sel = dsDay && dsDay.slice(0, 7) === cur ? dsDay : mdays.filter((d) => dayTot[d]).pop() || (td.slice(0, 7) === cur ? td : mdays[0]);
  const stores = storeOrder(data.stores, all.map((r) => r.store));
  const openStores = (data.stores || []).filter((s) => s.status !== 'CLOSED');

  const wPattern = (() => {
    const w = [0, 0, 0, 0, 0, 0, 0], n = [0, 0, 0, 0, 0, 0, 0];
    mdays.forEach((d) => { if (dayTot[d]) { w[dow(d)] += dayTot[d]; n[dow(d)]++; } });
    const avg = w.map((v, i) => (n[i] ? v / n[i] : 0));
    const bi = avg.indexOf(Math.max(...avg));
    return Math.max(...avg) ? DOW[bi] + '요일' : '—';
  })();

  const dv = dayTot[sel] || 0;
  const by = dayBy[sel] || {};
  const bm = Math.max(1, ...Object.values(by));
  const wv = dayTot[addDays(sel, -7)];
  const rows = D0.filter((r) => r.date.slice(0, 7) === cur).reverse();

  // 매출 구성 (POS 채널)
  const X = (() => {
    const R = dayxOf(data, sel.slice(0, 7)).filter((r) => r.date === sel && (!stf || r.store === stf));
    if (!R.length) return null;
    const o = { n: R.length, tot: 0, hall: 0, dlv: 0, pack: 0, lunch: 0, top: {} as Record<string, number> };
    R.forEach((r) => {
      o.tot += r.tot; o.hall += r.hall; o.dlv += r.dlv; o.pack += r.pack; o.lunch += r.lunch;
      r.top.forEach(([m, q]) => { o.top[m] = (o.top[m] || 0) + (Number(q) || 0); });
    });
    return { ...o, topFood: Object.entries(o.top).filter(([m]) => !KK_NONFOOD.test(m)).sort((a, b) => b[1] - a[1]) };
  })();

  // 직접 입력 (기존 saveDaily → 서버 일매출 저장)
  const formRef = useRef<HTMLDivElement>(null);
  const [saving, setSaving] = useState(false);
  const saveDaily = async () => {
    const f = formRef.current;
    if (!f) return;
    const v: Record<string, string> = {};
    f.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[name]').forEach((el) => { v[el.name] = el.value.trim(); });
    const a = Number(v.amount);
    if (!v.date || !v.store || !isFinite(a) || a <= 0) return toast('날짜 · 매장 · 매출을 확인하세요');
    setSaving(true);
    try {
      await api('sales/daily', { body: { storeId: v.store, date: v.date, total: Math.round(a * 10000), note: v.note || undefined } });
      data.reload('d' + v.date.slice(0, 7));
      toast('시트에 기록했습니다');
    } catch (e) {
      toast('실패: ' + (e as Error).message, 4000);
    } finally {
      setSaving(false);
    }
  };
  if (data.days(cur) === undefined) return <SalesSk table label="일매출을 불러오는 중" />;

  return (
    <>
      <div className="row wrap" style={{ gap: 10, marginBottom: 14 }}>
        <div className="seg">
          <button onClick={() => set({ dsYm: addYm(cur, -1), dsDay: '' })}>‹</button>
          <button className="on" style={{ minWidth: 110 }}>{cy}년 {cm}월</button>
          <button onClick={() => set({ dsYm: addYm(cur, 1), dsDay: '' })}>›</button>
        </div>
        {cur !== ymNow() && <button className="btn sm ghost" onClick={() => set({ dsYm: '', dsDay: '' })}>이번 달</button>}
        <div className="seg seg-scroll">
          {[['', '전체'], ...stores.map((s) => [s, s])].map(([v, n]) => (
            <button key={v || '__'} className={stf === v ? 'on' : ''} onClick={() => set({ dsSt: v })}>{n}</button>
          ))}
        </div>
      </div>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <K l={cm + '월 누적'} v={man(Math.round(mtot))} s={vals.length + '일 기록 · ' + (ptot ? '전월 ' + man(Math.round(ptot)) : '전월 기록 없음')} />
        <K l="일 평균" v={vals.length ? man(Math.round(mtot / vals.length)) : '—'} s={stf || '전체 매장'} />
        <K l="최고일" v={best ? Number(best.slice(8)) + '일 (' + DOW[dow(best)] + ')' : '—'} s={best ? man(Math.round(dayTot[best])) : ''} />
        <K l="요일 패턴" v={wPattern} s="평균 매출이 가장 높은 요일" />
      </div>
      <div className="grid g2" style={{ gridTemplateColumns: '1.55fr 1fr', alignItems: 'start' }}>
        <div className="card">
          <div className="cal-w">
            {DOW.map((x, i) => (
              <div key={x} className={`cal-h ${i === 0 ? 'sun' : i === 6 ? 'sat' : ''}`}>{x}</div>
            ))}
            {Array.from({ length: lead }, (_, i) => <div key={'e' + i} className="cal-c emp"></div>)}
            {mdays.map((d) => {
              const v = dayTot[d];
              const k = v ? Math.max(0.12, v / mx) : 0;
              const w = dow(d);
              const n = dayBy[d] ? Object.keys(dayBy[d]).length : 0;
              return (
                <button
                  key={d}
                  className={'cal-c' + (d === sel ? ' on' : '') + (d === td ? ' td' : '') + (v ? '' : ' none')}
                  onClick={() => set({ dsYm: cur, dsDay: d })}
                  style={{ ['--k' as string]: k.toFixed(2) }}
                >
                  <span className={'cd ' + (w === 0 ? 'sun' : w === 6 ? 'sat' : '')}>{Number(d.slice(8))}</span>
                  {v ? (
                    <>
                      <b>{v >= 100 ? fmt(Math.round(v)) : fmt(v, 1)}<small>만</small></b>
                      <span className="cn">{n}곳</span>
                    </>
                  ) : d < td ? (
                    <span className="cn mut">기록 없음</span>
                  ) : null}
                </button>
              );
            })}
          </div>
          <div className="row xs mut" style={{ marginTop: 10, gap: 8 }}>
            <span>적음</span><span className="cal-leg"></span><span>많음</span><span className="grow"></span>
            <span>날짜를 누르면 매장별 매출이 보여요 · POS 연동 7곳은 매일 아침 자동 기록</span>
          </div>
        </div>
        <div className="card">
          <h3>
            {dLabel(sel)} 매출{' '}
            <span className="r">
              {wv ? (
                <>
                  <span className={'delta ' + (dv >= wv ? 'up' : 'dn')}>{dv >= wv ? '▲' : '▼'} {Math.abs(Math.round((dv / wv - 1) * 100))}%</span>{' '}
                  <span className="xs mut">지난주 같은 요일</span>
                </>
              ) : null}
            </span>
          </h3>
          <div className="cal-big">{dv ? man(Math.round(dv * 10) / 10) : '기록 없음'}</div>
          {D0.some((r) => r.date === sel && r.live) ? (
            <div className="xs mut" style={{ margin: '-4px 0 8px' }}>실시간 수집 값(잠정) · 아침 6시에 POS 확정 값으로 바뀌어요</div>
          ) : null}
          {Object.keys(by).length ? (
            Object.entries(by).sort((a, b) => b[1] - a[1]).map(([n, v]) => (
              <div key={n} className="row" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ width: 96 }} className="sm">{n}</span>
                <div className="hbar grow"><i style={{ width: ((v / bm) * 100).toFixed(1) + '%' }}></i></div>
                <b className="sm" style={{ width: 64, textAlign: 'right' }}>{man(Math.round(v * 10) / 10)}</b>
                <span className="xs mut" style={{ width: 38, textAlign: 'right' }}>{dv ? Math.round((v / dv) * 100) : 0}%</span>
              </div>
            ))
          ) : (
            <div className="empty">이 날은 기록된 매출이 없어요</div>
          )}
          {X ? (() => {
            const T = X.tot || 1;
            const ch: [string, number][] = [['홀', X.hall + X.lunch], ['배달', X.dlv], ['포장', X.pack]];
            return (
              <div style={{ marginTop: 14 }}>
                <div className="sm b" style={{ marginBottom: 6 }}>
                  매출 구성 <span className="xs mut" style={{ fontWeight: 500 }}>POS {X.n}곳 · {man(Math.round(X.tot / 1000) / 10)}</span>
                </div>
                <div className="chbar">
                  {ch.map(([n, v], i) => (v ? <i key={n} className={'c' + i} style={{ width: ((v / T) * 100).toFixed(1) + '%' }} title={n}></i> : null))}
                </div>
                <div className="row xs" style={{ gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
                  {ch.map(([n, v], i) => (
                    <span key={n}><i className={'dot c' + i}></i>{n} <b>{man(Math.round(v / 1000) / 10)}</b> <span className="mut">{Math.round((v / T) * 100)}%</span></span>
                  ))}
                </div>
                <div className="sm b" style={{ margin: '14px 0 6px' }}>메뉴 TOP5</div>
                {X.topFood.slice(0, 5).map(([m, q], i) => (
                  <div key={m} className="row sm" style={{ padding: '4px 0' }}>
                    <span className="rk">{i + 1}</span><span className="grow">{m}</span><b>{fmt(q)}개</b>
                  </div>
                ))}
              </div>
            );
          })() : null}
          <details style={{ marginTop: 14 }}>
            <summary className="sm b" style={{ cursor: 'pointer' }}>이 날 매출 직접 입력</summary>
            <div className="fg" id="dsf" ref={formRef} style={{ marginTop: 10 }}>
              <div className="fg fg2">
                <div><label>날짜</label><input type="date" name="date" key={sel} defaultValue={sel} /></div>
                <div>
                  <label>매장</label>
                  <select name="store">{openStores.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</select>
                </div>
              </div>
              <div className="fg fg2">
                <div><label>매출 (만원)</label><input name="amount" inputMode="decimal" placeholder="예: 185" /></div>
                <div><label>비고</label><input name="note" placeholder="선택" /></div>
              </div>
              <button className="btn pri" disabled={saving} onClick={saveDaily}>구글 시트에 기록</button>
              <div className="xs mut">POS 연동 매장(본점 · 경기광주 · 오창 · 구리갈매 · 박달 · 동탄 · 진사리)은 자동으로 들어와요. 청주지웰시티점만 입력하세요.</div>
            </div>
          </details>
        </div>
      </div>
      <HourCard data={data} sel={sel} stf={stf} cur={cur} sub={sub} set={set} />
      <details className="card" style={{ marginTop: 16 }}>
        <summary className="b" style={{ cursor: 'pointer' }}>
          {cm}월 입력 내역 {rows.length}건 <span className="xs mut">(눌러서 펼치기)</span>
        </summary>
        <div className="tw" style={{ marginTop: 10 }}>
          <table>
            <tbody>
              <tr><th>날짜</th><th>매장</th><th className="n">매출(만원)</th><th>비고</th><th>입력</th></tr>
              {rows.map((r) => (
                <tr key={r.date + r.storeId}>
                  <td>{r.date}</td><td>{r.store}</td><td className="n">{fmt(r.amount, 1)}</td><td>{r.note || ''}</td><td className="mut xs">{r.at || ''}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </details>
    </>
  );
}

/* ---------- 시간대 (기존 hrsOf / hrsAvg) ---------- */
interface HX { H: number[]; C: number[]; n: number; by: Record<string, number[]>; days?: number }
function hOf(rows: Hrs[], d: string, stf: string): HX | null {
  const H = Array(24).fill(0), C = Array(24).fill(0), by: Record<string, number[]> = {};
  let n = 0;
  rows.forEach((x) => {
    if (x.date !== d || (stf && x.store !== stf)) return;
    n++;
    by[x.store] = x.h.slice();
    for (let i = 0; i < 24; i++) { H[i] += x.h[i]; C[i] += x.c[i]; }
  });
  return n ? { H, C, n, by } : null;
}
function hAvg(rows: Hrs[], days: string[], stf: string): HX | null {
  const A = days.map((d) => hOf(rows, d, stf)).filter((o): o is HX => !!o && sum(o.H) > 0);
  if (!A.length) return null;
  const H = Array(24).fill(0), C = Array(24).fill(0), by: Record<string, number[]> = {};
  A.forEach((o) => {
    for (let i = 0; i < 24; i++) { H[i] += o.H[i] / A.length; C[i] += o.C[i] / A.length; }
    Object.entries(o.by).forEach(([s, a]) => { const b = by[s] || (by[s] = Array(24).fill(0)); a.forEach((v, i) => { b[i] += v / A.length; }); });
  });
  return { H, C, n: Math.max(...A.map((o) => o.n)), by, days: A.length };
}

/* ===== 시간대별 매출 (기존 hourCard) ===== */
function HourCard({ data, sel, stf, cur, sub, set }: { data: SalesData; sel: string; stf: string; cur: string; sub: Sub; set: SetSub }) {
  const td = today();
  const [cy, cm] = cur.split('-').map(Number);
  const last = new Date(cy, cm, 0).getDate();
  const { rows, loading } = hrsOf(data, [addYm(cur, -2), addYm(cur, -1), cur, sel.slice(0, 7)].filter((v, i, a) => a.indexOf(v) === i));
  const mode = (sub.hrMode as string) || 'd';
  const wd = DOW[dow(sel)];
  const mdays = Array.from({ length: last }, (_, i) => cur + '-' + String(i + 1).padStart(2, '0')).filter((d) => d < td);
  let X: HX | null, C: HX | null, ttl: string, cl: string;
  if (mode === 'w') { X = hAvg(rows, [1, 2, 3, 4].map((k) => addDays(sel, -7 * k)), stf); C = hOf(rows, sel, stf); ttl = '최근 4주 ' + wd + '요일 평균'; cl = dLabel(sel); }
  else if (mode === 'm') { X = hAvg(rows, mdays, stf); C = hOf(rows, sel, stf); ttl = cm + '월 하루 평균' + (X ? ' (' + X.days + '일)' : ''); cl = dLabel(sel); }
  else { X = hOf(rows, sel, stf); C = hOf(rows, addDays(sel, -7), stf); ttl = dLabel(sel); cl = '지난주 ' + wd + '요일'; }
  const hm = (v: number) => { v = v / 10000; return v >= 10 ? fmt(Math.round(v)) : v > 0 ? fmt(Math.round(v * 10) / 10, 1) : ''; };
  const m1 = (v: number) => man(Math.round(v / 1000) / 10);
  const head = (
    <h3>
      시간대별 매출{' '}
      <span className="xs mut" style={{ fontWeight: 500 }}>{ttl}{stf ? ' · ' + stf : ' · POS 7곳'}</span>
      <span className="r">
        <div className="seg">
          {([['d', '이 날'], ['w', '요일 평균'], ['m', '월 평균']] as const).map(([k, n]) => (
            <button key={k} className={mode === k ? 'on' : ''} onClick={() => set({ hrMode: k })}>{n}</button>
          ))}
        </div>
      </span>
    </h3>
  );
  if (!X || !sum(X.H))
    return (
      <div className="card hcard" style={{ marginTop: 16 }}>
        {head}
        {loading && !rows.length && cur >= HR_FROM ? (
          <SkChart h={160} bars={18} title={false} label="시간대 매출을 불러오는 중" />
        ) : (
        <div className="empty">
          {stf === '청주지웰시티점'
              ? '청주지웰시티점은 POS 연동 전이라 시간대 매출이 없어요'
              : '이 날은 시간대 매출 기록이 없어요 (2026년 9월 1일부터 있어요)'}
        </div>
        )}
      </div>
    );
  const XX = X;
  const has = (i: number) => XX.H[i] > 0 || (C && C.H[i] > 0);
  let lo = 10, hi = 22;
  for (let i = 0; i < 24; i++) if (has(i)) { lo = Math.min(lo, i); hi = Math.max(hi, i); }
  const hrs: number[] = [];
  for (let i = lo; i <= hi; i++) hrs.push(i);
  const mx = Math.max(1, ...hrs.map((i) => Math.max(XX.H[i], C ? C.H[i] : 0)));
  const T = sum(XX.H);
  const pk = hrs.reduce((a, i) => (XX.H[i] > XX.H[a] ? i : a), hrs[0]);
  const part = (a: number, b: number) => { let s = 0; for (let i = a; i <= b; i++) s += XX.H[i]; return s; };
  const lu = part(11, 14), dn = part(17, 23), ot = T - lu - dn;
  const ct = sum(XX.C);
  const ctot = C ? sum(C.H) : 0;
  let heat: ReactNode = null;
  const ss = storeOrder(data.stores, Object.keys(XX.by)).filter((s) => sum(XX.by[s]) > 0);
  if (!stf && ss.length > 1) {
    const cm2 = Math.max(1, ...ss.flatMap((s) => hrs.map((i) => XX.by[s][i])));
    heat = (
      <>
        <div className="sm b" style={{ margin: '16px 0 6px' }}>매장별 시간대 <span className="xs mut" style={{ fontWeight: 500 }}>진할수록 매출이 많아요</span></div>
        <div className="tw hheat">
          <table>
            <tbody>
              <tr><th>매장</th>{hrs.map((i) => <th key={i} className="n">{i}</th>)}<th className="n">합계</th></tr>
              {ss.map((s) => (
                <tr key={s}>
                  <td className="nw">{s.length > 2 ? s.replace(/점$/, '') : s}</td>
                  {hrs.map((i) => {
                    const v = XX.by[s][i];
                    const a = v / cm2;
                    return <td key={i} className="n" style={{ background: 'rgba(239,74,47,' + (v ? (0.08 + a * 0.8).toFixed(2) : 0) + ')', color: a > 0.55 ? '#fff' : 'inherit' }}>{hm(v)}</td>;
                  })}
                  <td className="n b">{hm(sum(XX.by[s]))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </>
    );
  }
  return (
    <div className="card hcard" style={{ marginTop: 16 }}>
      {head}
      <div className="hrb">
        {hrs.map((i) => (
          <div key={i} className={'hb' + (i === pk ? ' pk' : '')} title={i + '시 ' + m1(XX.H[i]) + (C ? ' · ' + cl + ' ' + m1(C.H[i]) : '')}>
            <span className="hv">{hm(XX.H[i])}</span>
            <div className="hs">
              {C && C.H[i] ? <em style={{ height: ((C.H[i] / mx) * 100).toFixed(1) + '%' }}></em> : null}
              <i style={{ height: (XX.H[i] ? Math.max(2, (XX.H[i] / mx) * 100) : 0).toFixed(1) + '%' }}></i>
            </div>
            <span className="hl">{i}</span>
          </div>
        ))}
      </div>
      <div className="row xs mut" style={{ gap: 12, marginTop: 6, flexWrap: 'wrap' }}>
        <span><i className="dot" style={{ background: '#ef4a2f' }}></i>{ttl} {m1(T)}</span>
        {C && ctot ? (
          <span>
            <i className="dot" style={{ background: 'transparent', border: '1.5px dashed var(--mut)' }}></i>{cl} {m1(ctot)}
            {mode === 'd' && ctot ? <> <span className={'delta ' + (T >= ctot ? 'up' : 'dn')}>{T >= ctot ? '▲' : '▼'} {Math.abs(Math.round((T / ctot - 1) * 100))}%</span></> : null}
          </span>
        ) : null}
        <span className="grow"></span>
        <span>단위 만원 · {sel === td && mode === 'd' ? '오늘은 10~20분마다 갱신' : '키움포스 · 오케이포스 시간대 리포트'}</span>
      </div>
      <div className="row wrap xs" style={{ gap: 8, margin: '12px 0 2px' }}>
        <span className="hchip pk">피크 <b>{pk}시</b> {m1(XX.H[pk])} · {Math.round((XX.H[pk] / T) * 100)}%</span>
        <span className="hchip">점심 11~14시 <b>{Math.round((lu / T) * 100)}%</b> {m1(lu)}</span>
        <span className="hchip">저녁 17시~ <b>{Math.round((dn / T) * 100)}%</b> {m1(dn)}</span>
        {ot > 0 ? <span className="hchip">그 외 {Math.round((ot / T) * 100)}%</span> : null}
        {ct ? <span className="hchip">결제 {fmt(Math.round(ct))}건 · 건당 {m1(T / ct)}</span> : null}
      </div>
      {heat}
    </div>
  );
}

/* ===== 점심 · 저녁 매출 (기존 ldCard · 16시 전 결제 = 점심, 16시부터 = 저녁 · 2026-09-01부터) ===== */
const LD_CUT = 16, LD_FROM = '2026-09-01';
type LdDay = { l: number; d: number; by: Record<string, [number, number]> };
type LdSum = { l: number; d: number; n: number; by: Record<string, [number, number, number]> };
function ldSum(M: Record<string, LdDay>, pred: (d: string) => boolean): LdSum {
  const o: LdSum = { l: 0, d: 0, n: 0, by: {} };
  Object.entries(M).forEach(([dt, x]) => {
    if (!pred(dt)) return;
    o.l += x.l; o.d += x.d; o.n++;
    Object.entries(x.by).forEach(([s, a]) => { const b = o.by[s] || (o.by[s] = [0, 0, 0]); b[0] += a[0]; b[1] += a[1]; if (a[0] + a[1] > 0) b[2]++; });
  });
  return o;
}
type LdRow = [ReactNode, number, number, (() => void) | null, string, number?];

export function LdCard({ kind, data, sub, set }: { kind: 'd' | 'm' | 'y'; data: SalesData; sub: Sub; set: SetSub }) {
  const stf = (sub.dsSt as string) || '';
  const td = today();
  const yms: string[] = [];
  for (let ym = LD_FROM.slice(0, 7); ym <= ymNow(); ym = addYm(ym, 1)) yms.push(ym);
  const { rows: HR, loading } = hrsOf(data, yms);
  const M: Record<string, LdDay> = {};
  HR.forEach((x) => {
    if (stf && x.store !== stf) return;
    let l = 0, d = 0;
    x.h.forEach((v, i) => { if (i >= 6 && i < LD_CUT) l += v; else d += v; });
    if (!l && !d) return;
    const o = M[x.date] || (M[x.date] = { l: 0, d: 0, by: {} });
    o.l += l; o.d += d; o.by[x.store] = [l, d];
  });
  const u = (v: number) => { v = v / 10000; return v >= 100 ? fmt(Math.round(v)) : fmt(Math.round(v * 10) / 10, 1); };
  const pct = (a: number, t: number) => (t ? Math.round((a / t) * 100) + '%' : '');
  const bar = (l: number, d: number, mx: number) => {
    const t = l + d, lp = t ? (l / t) * 100 : 0, dp = t ? (d / t) * 100 : 0;
    const w = Math.max(4, (t / mx) * 100);
    const seg = (cls: string, p: number, nm: string) =>
      p ? <span className={cls} style={{ width: p.toFixed(1) + '%' }} title={nm + ' ' + Math.round(p) + '%'}>{(p * w) / 100 >= 16 ? nm + ' ' + Math.round(p) + '%' : ''}</span> : null;
    return <div className="ldb" style={{ width: w.toFixed(1) + '%' }}>{seg('l', lp, '점심')}{seg('d', dp, '저녁')}</div>;
  };
  const rt = (l: number, d: number) => {
    const t = l + d;
    return t ? <><span className="ldl">{Math.round((l / t) * 100)}</span> : <span className="ldd">{Math.round((d / t) * 100)}</span></> : null;
  };
  const tbl = (rows: LdRow[], tot: [string, number, number, number] | null, first: string) => {
    const mx = Math.max(1, ...rows.map((r) => r[1] + r[2]));
    const hasN = rows.some((r) => r[5]) || !!(tot && tot[3]);
    const av = (l: number, d: number, n?: number) => (hasN ? <td className="ldav">{n ? <><b>{u((l + d) / n)}</b><span className="xs mut"> · {n}일</span></> : null}</td> : null);
    return (
      <div className="tw">
        <table className="ldt">
          <tbody>
            <tr>
              <th>{first}</th>
              <th><span className="ldtag l">점심</span></th>
              <th><span className="ldtag d">저녁</span></th>
              <th>합계</th>
              {hasN ? <th>일평균</th> : null}
              <th className="rtc">점심 : 저녁</th>
              <th className="bar"><span className="ldleg"><span className="ldsw l"></span>점심 <span className="ldsw d"></span>저녁</span></th>
            </tr>
            {rows.map(([lb, l, d, on, cls, n], i) => (
              <tr key={i} className={(cls || '') + (on ? ' ck' : '')} onClick={on || undefined}>
                <td>{lb}</td>
                <td className="ldl">{u(l)}</td>
                <td className="ldd">{u(d)}</td>
                <td><b>{u(l + d)}</b></td>
                {av(l, d, n)}
                <td className="rtc">{rt(l, d)}</td>
                <td className="bar">{bar(l, d, mx)}</td>
              </tr>
            ))}
            {tot ? (
              <tr className="tot">
                <td>{tot[0]}</td>
                <td className="ldl">{u(tot[1])}</td>
                <td className="ldd">{u(tot[2])}</td>
                <td>{u(tot[1] + tot[2])}</td>
                {av(tot[1], tot[2], tot[3])}
                <td className="rtc">{rt(tot[1], tot[2])}</td>
                <td className="bar"></td>
              </tr>
            ) : null}
          </tbody>
        </table>
      </div>
    );
  };
  const kp = (o: LdSum, lb: string) => (
    <div className="ldkp">
      <div className="kl"><span className="ldtag l">점심</span><span>{lb} 점심 매출 (16시 전)</span><b className="ldl">{man(Math.round(o.l / 10000))}</b><span>전체의 {pct(o.l, o.l + o.d)}</span></div>
      <div className="kd"><span className="ldtag d">저녁</span><span>{lb} 저녁 매출 (16시부터)</span><b className="ldd">{man(Math.round(o.d / 10000))}</b><span>전체의 {pct(o.d, o.l + o.d)}</span></div>
      <div><span className="ldtag">합계</span><span>{lb} 점심 + 저녁</span><b>{man(Math.round((o.l + o.d) / 10000))}</b><span>{o.n ? o.n + '일 · 일평균 ' + man(Math.round((o.l + o.d) / o.n / 1000) / 10) : ''}</span></div>
    </div>
  );
  const stTbl = (o: LdSum, ttl: ReactNode) => {
    const ss = storeOrder(data.stores, Object.keys(o.by)).filter((s) => o.by[s][0] + o.by[s][1] > 0);
    if (stf || ss.length < 2) return null;
    return (
      <>
        <div className="sm b" style={{ margin: '16px 0 4px' }}>{ttl}</div>
        {tbl(ss.map((s) => [s, o.by[s][0], o.by[s][1], null, '', o.by[s][2]] as LdRow), null, '매장')}
      </>
    );
  };
  let title: string;
  let inner: ReactNode = null;
  if (kind === 'd') {
    const cur = (sub.dsYm as string) || ymNow();
    const [cy, cm] = cur.split('-').map(Number);
    const last = new Date(cy, cm, 0).getDate();
    const days = Array.from({ length: last }, (_, i) => cur + '-' + String(i + 1).padStart(2, '0')).filter((d) => M[d] && d <= td);
    const dsDay = (sub.dsDay as string) || '';
    const sel = dsDay && dsDay.slice(0, 7) === cur ? dsDay : days[days.length - 1];
    const o = ldSum(M, (d) => d.slice(0, 7) === cur);
    title = cy + '년 ' + cm + '월 일별 점심 · 저녁';
    if (days.length)
      inner = (
        <>
          {kp(o, cm + '월')}
          {tbl(
            days.slice().reverse().map((d) => [
              <>{Number(d.slice(8))}일 <span className="xs mut">{DOW[dow(d)]}</span>{d === td ? <> <span className="xs mut">진행 중</span></> : null}</>,
              M[d].l, M[d].d, () => set({ dsYm: cur, dsDay: d }), d === sel ? 'on' : '',
            ] as LdRow),
            [cm + '월 합계', o.l, o.d, o.n],
            '날짜',
          )}
          {sel && M[sel] ? stTbl(ldSum(M, (d) => d === sel), dLabel(sel) + ' 매장별') : null}
        </>
      );
  } else if (kind === 'm') {
    const cy = Number(sub.dsY || ymNow().slice(0, 4));
    const yNow = Number(ymNow().slice(0, 4)), mNow = Number(ymNow().slice(5, 7));
    const sel = sub.dsMi != null && sub.dsMy === cy ? Number(sub.dsMi) : cy === yNow ? mNow - 1 : 11;
    const ms = Array.from({ length: 12 }, (_, i) => {
      const ym = cy + '-' + String(i + 1).padStart(2, '0');
      return [i, ym, ldSum(M, (d) => d.slice(0, 7) === ym)] as [number, string, LdSum];
    }).filter((x) => x[2].n);
    const o = ldSum(M, (d) => d.slice(0, 4) === String(cy));
    title = cy + '년 월별 점심 · 저녁';
    const sm = ms.find((x) => x[0] === sel);
    if (ms.length) {
      const ttl = (
        <>
          <span style={{ marginRight: 8 }}>{sm ? sel + 1 + '월 매장별' : '매장별'}</span>
          <span className="seg ldms">
            {ms.map(([i]) => <button key={i} className={i === sel ? 'on' : ''} onClick={() => set({ dsMy: cy, dsMi: i })}>{i + 1}월</button>)}
          </span>
        </>
      );
      inner = (
        <>
          {kp(o, cy + '년')}
          {tbl(
            ms.slice().reverse().map(([i, , x]) => [
              <>{i + 1}월{cy === yNow && i + 1 === mNow ? <> <span className="xs mut">진행 중 · {x.n}일</span></> : null}</>,
              x.l, x.d, () => set({ dsMy: cy, dsMi: i }), i === sel ? 'on' : '', x.n,
            ] as LdRow),
            [cy + '년 합계', o.l, o.d, o.n],
            '월',
          )}
          {sm ? stTbl(sm[2], ttl) : stf ? null : (
            <>
              <div className="sm b" style={{ margin: '16px 0 4px' }}>{ttl}</div>
              <div className="xs mut">{sel + 1}월은 시간대 매출 기록이 없어요. 위에서 월을 골라 주세요.</div>
            </>
          )}
        </>
      );
    }
  } else {
    const ys = [...new Set(Object.keys(M).map((d) => d.slice(0, 4)))].sort();
    const yNow = ymNow().slice(0, 4);
    const Y = ys.map((y) => [y, ldSum(M, (d) => d.slice(0, 4) === y)] as [string, LdSum]);
    title = '연도별 점심 · 저녁';
    if (Y.length)
      inner = (
        <>
          {tbl(
            Y.slice().reverse().map(([y, x]) => [
              <>{y}년 <span className="xs mut">{y === LD_FROM.slice(0, 4) ? '9월부터 · ' : ''}{x.n}일</span></>,
              x.l, x.d, null, '', x.n,
            ] as LdRow),
            null,
            '연도',
          )}
          {stTbl(ldSum(M, (d) => d.slice(0, 4) === yNow), yNow + '년 매장별 (' + Number(LD_FROM.slice(5, 7)) + '월부터)')}
        </>
      );
  }
  return (
    <div className="card hcard" style={{ marginTop: 16 }}>
      <h3>
        {title} <span className="xs mut" style={{ fontWeight: 500 }}>{stf || 'POS 7곳'} · 단위 만원</span>
      </h3>
      {inner || (loading && !HR.length ? (
        <SkChart h={140} bars={14} title={false} label="점심 · 저녁 매출을 불러오는 중" />
      ) : (
        <div className="empty">
          {stf === '청주지웰시티점'
              ? '청주지웰시티점은 POS 연동 전이라 시간대 매출이 없어요'
              : '이 기간은 시간대 매출 기록이 없어요 (2026년 9월 1일부터 있어요)'}
        </div>
      ))}
      <div className="xs mut" style={{ marginTop: 10 }}>
        점심 = 16시 전 결제 · 저녁 = 16시부터 마감까지 결제. POS 시간대 리포트(2026년 9월 1일부터) 기준이라 위 일매출 · 월매출 합계와 조금 다를 수 있어요. 청주지웰시티점은 빠져요. 줄을 누르면 위 달력도 그 날짜(달)로 바뀌어요.
      </div>
    </div>
  );
}
