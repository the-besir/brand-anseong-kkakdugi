'use client';

import { fmt, man, monthTot, pctS, sum, ymNow, type Monthly, type SalesData, type SetSub, type Sub } from './sales-data';
import { K, SalesSk, StoreChips, TypeTag, salesStoresAll } from './ui';
import { SkTable } from '@the-besir/ui';

const thisYear = () => Number(ymNow().slice(0, 4));

/* ===== 월매출 달력 (기존 salesMonthView) ===== */
export function SalesMonthView({ data, sub, set }: { data: SalesData; sub: Sub; set: SetSub }) {
  const cy = Number(sub.dsY || thisYear());
  const stf = (sub.dsSt as string) || '';
  const yNow = thisYear(), mNow = Number(ymNow().slice(5, 7));
  const MM = data.monthly(cy), PP = data.monthly(cy - 1);
  if (MM === undefined) return <SalesSk label="월매출을 불러오는 중" />;
  const M = Array.from({ length: 12 }, (_, i) => monthTot(MM, cy, i, stf));
  const P = Array.from({ length: 12 }, (_, i) => monthTot(PP, cy - 1, i, stf));
  const vals = M.map((x) => (x ? x.tot : 0));
  const mx = Math.max(1, ...vals);
  const tot = sum(vals);
  const cnt = vals.filter((v) => v > 0).length;
  const both = (i: number) => M[i] && P[i] && M[i]!.src === 'm' && P[i]!.src === 'm';
  const ptot = sum(P.map((x, i) => (both(i) ? x!.tot : 0)));
  const ctot = sum(M.map((x, i) => (both(i) ? x!.tot : 0)));
  const bi = vals.indexOf(Math.max(...vals));
  const sel = sub.dsMi != null && sub.dsMy === cy ? Number(sub.dsMi) : cy === yNow ? mNow - 1 : 11;
  const ym = cy + '-' + String(sel + 1).padStart(2, '0');
  const src = ym === ymNow() ? '일매출 합계 (진행 중)' : '월매출 표';
  const by: [string, number][] = (MM?.rows || [])
    .map((r) => [r.name, (r.months[sel] || 0) / 10_000] as [string, number])
    .filter((x) => x[1] > 0 && (!stf || x[0] === stf))
    .sort((a, b) => b[1] - a[1]);
  const st = sum(by.map((x) => x[1]));
  const bm = Math.max(1, ...by.map((x) => x[1]));
  const yoyP = ptot ? (ctot / ptot - 1) * 100 : 0;
  const toDaily = (i: number) => set({ sales: 'daily', dsYm: cy + '-' + String(i + 1).padStart(2, '0'), dsDay: '' });

  return (
    <>
      <div className="row wrap" style={{ gap: 10, marginBottom: 14 }}>
        <div className="seg">
          <button onClick={() => set({ dsY: cy - 1 })}>‹</button>
          <button className="on" style={{ minWidth: 90 }}>{cy}년</button>
          <button onClick={() => set({ dsY: cy + 1 })}>›</button>
        </div>
        <StoreChips k="dsSt" val={stf} names={salesStoresAll(data)} set={set} />
      </div>
      <div className="grid g4" style={{ marginBottom: 16 }}>
        <K l={cy + '년 누적'} v={tot ? man(Math.round(tot)) : '—'} s={cnt + '개월 기록'} />
        <K l="월 평균" v={cnt ? man(Math.round(tot / cnt)) : '—'} s={stf || '전체 매장'} />
        <K l="최고 월" v={tot ? bi + 1 + '월' : '—'} s={tot ? man(Math.round(vals[bi])) : ''} />
        <K
          l="전년 같은 기간"
          v={ptot ? (yoyP >= 0 ? '+' : '') + yoyP.toFixed(1) + '%' : '—'}
          s={ptot ? '월매출 확정된 달끼리 비교 · ' + (cy - 1) + '년 ' + man(Math.round(ptot)) : '비교 데이터 없음'}
        />
      </div>
      <div className="grid g2" style={{ gridTemplateColumns: '1.55fr 1fr', alignItems: 'start' }}>
        <div className="card">
          <div className="mo-w">
            {M.map((x, i) => {
              const v = x ? x.tot : 0;
              const k = v ? Math.max(0.12, v / mx) : 0;
              const p = P[i];
              const yoy = v && p && p.tot && x!.src === 'm' && p.src === 'm' ? (v / p.tot - 1) * 100 : null;
              const fut = cy > yNow || (cy === yNow && i + 1 > mNow);
              return (
                <button
                  key={i}
                  className={'mo-c' + (i === sel ? ' on' : '') + (v ? '' : ' none')}
                  style={{ ['--k' as string]: k.toFixed(2) }}
                  onClick={() => set({ dsMy: cy, dsMi: i })}
                  onDoubleClick={() => toDaily(i)}
                >
                  <span className="cd">{i + 1}월</span>
                  {v ? (
                    <>
                      <b>{fmt(Math.round(v))}<small>만</small></b>
                      {yoy != null ? (
                        <span className={'cn ' + (yoy >= 0 ? 'up' : 'dn')}>{yoy >= 0 ? '▲' : '▼'}{Math.abs(yoy).toFixed(1)}%</span>
                      ) : (
                        <span className="cn">{x!.n}곳{x!.src === 'd' ? ' · 진행 중' : ''}</span>
                      )}
                    </>
                  ) : (
                    <span className="cn mut">{fut ? '' : '기록 없음'}</span>
                  )}
                </button>
              );
            })}
          </div>
          <div className="row xs mut" style={{ marginTop: 10, gap: 8 }}>
            <span>적음</span><span className="cal-leg"></span><span>많음</span><span className="grow"></span>
            <span>월을 누르면 매장별 매출 · 두 번 누르면 그 달 일매출 달력으로 이동</span>
          </div>
        </div>
        <div className="card">
          <h3>{cy}년 {sel + 1}월 매출 <span className="r xs mut">{src}</span></h3>
          <div className="cal-big">{st ? man(Math.round(st)) : '기록 없음'}</div>
          {by.length ? (
            by.map(([n, v]) => (
              <div key={n} className="row" style={{ padding: '7px 0', borderBottom: '1px solid var(--line)' }}>
                <span style={{ width: 110 }} className="sm">{n}</span>
                <div className="hbar grow"><i style={{ width: ((v / bm) * 100).toFixed(1) + '%' }}></i></div>
                <b className="sm" style={{ width: 70, textAlign: 'right' }}>{man(Math.round(v))}</b>
                <span className="xs mut" style={{ width: 38, textAlign: 'right' }}>{st ? Math.round((v / st) * 100) : 0}%</span>
              </div>
            ))
          ) : (
            <div className="empty">이 달은 기록이 없어요</div>
          )}
          <button className="btn sm" style={{ marginTop: 12 }} onClick={() => toDaily(sel)}>📅 {sel + 1}월 일별 달력 보기</button>
        </div>
      </div>
    </>
  );
}

/* ===== 매장별 월매출 표 (기존 salesMonthTable) ===== */
export function SalesMonthTable({ data, sub }: { data: SalesData; sub: Sub }) {
  const y = Number(sub.dsY || thisYear());
  const S = data.monthly(y);
  const PS = data.monthly(y - 1);
  if (S === undefined)
    return (
      <div style={{ marginTop: 16 }}>
        <SkTable rows={8} cols={6} label="매장별 월매출을 불러오는 중" />
      </div>
    );
  if (!S || !S.rows.length)
    return (
      <div className="card" style={{ marginTop: 16 }}>
        <div className="empty">{y + '년은 매장별 월매출 표가 없어요 (키움포스 일매출만 있어요)'}</div>
      </div>
    );
  const w = (v: number | null) => (v == null ? null : v / 10_000);
  const tot = Array.from({ length: 12 }, (_, k) => {
    const v = S.rows.map((r) => w(r.months[k])).filter((x): x is number => x != null);
    return v.length ? sum(v) : null;
  });
  const storeOf = (id: string) => data.stores?.find((s) => s.id === id);
  return (
    <div className="card" style={{ marginTop: 16 }}>
      <h3>{y}년 매장별 월매출 <span className="r xs mut">단위 만원 · 원본: 구글 시트 &apos;매장 월 매출 현황&apos;</span></h3>
      <div className="tw">
        <table>
          <tbody>
            <tr>
              <th>매장</th>
              {Array.from({ length: 12 }, (_, k) => <th key={k} className="n">{k + 1}월</th>)}
              <th className="n">합계</th>
              <th className="n">전년비</th>
            </tr>
            {S.rows.map((r) => {
              const ms = r.months.map(w);
              const t = sum(ms.filter((x): x is number => x != null));
              const pr = PS?.rows.find((x) => x.name === r.name);
              const cnt = ms.filter((x) => x != null).length;
              const pt = pr ? sum(pr.months.slice(0, cnt).map(w).filter((x): x is number => x != null)) : null;
              const st = storeOf(r.id);
              const closed = r.status === 'CLOSED' ? st?.closeNote || '폐업' : '';
              const firstNull = ms.findIndex((x) => x == null);
              return (
                <tr key={r.id}>
                  <td>{r.name} {st ? <TypeTag type={st.type} /> : null}</td>
                  {ms.map((v, k) => (
                    <td key={k} className="n">
                      {v == null ? (closed && k === firstNull ? <span className="mut xs">{closed}</span> : '') : fmt(v)}
                    </td>
                  ))}
                  <td className="n b">{fmt(t)}</td>
                  <td className={'n ' + (pt && t / pt < 0.9 ? 'red' : '')}>{pctS(pt ? t / pt - 1 : null)}</td>
                </tr>
              );
            })}
            <tr>
              <td className="b">합계</td>
              {tot.map((v, k) => <td key={k} className="n b">{v == null ? '' : fmt(v)}</td>)}
              <td className="n b">{fmt(sum(tot.filter((x): x is number => x != null)))}</td>
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
    </div>
  );
}

function yearsOf(data: SalesData) {
  const ys = data.monthly(thisYear())?.years || [];
  const map = new Map<number, Monthly | null | undefined>();
  ys.forEach((y) => map.set(y, data.monthly(y)));
  return { ys, map };
}

/* ===== 연매출 카드 (기존 salesYearView) ===== */
export function SalesYearView({ data, sub, set }: { data: SalesData; sub: Sub; set: SetSub }) {
  const stf = (sub.dsSt as string) || '';
  const yNow = thisYear(), mNow = Number(ymNow().slice(5, 7));
  const { ys, map } = yearsOf(data);
  const Y = ys
    .map((y) => {
      const ms = Array.from({ length: 12 }, (_, i) => monthTot(map.get(y), y, i, stf));
      const v = ms.map((x) => (x ? x.tot : 0));
      const src = ms.map((x) => (x ? x.src : ''));
      return { y, v, src, t: sum(v), n: v.filter((x) => x > 0).length, dOnly: !src.includes('m') };
    })
    .filter((o) => o.t > 0);
  const mx = Math.max(1, ...Y.map((o) => o.t));
  const vmx = Math.max(1, ...Y.flatMap((o) => o.v));
  return (
    <>
      <div className="row wrap" style={{ gap: 10, marginBottom: 14 }}>
        <StoreChips k="dsSt" val={stf} names={salesStoresAll(data)} set={set} />
      </div>
      {Y.length ? (
        <>
          <div className="grid g3">
            {Y.map((o) => {
              const pv = Y.find((q) => q.y === o.y - 1);
              const idx = pv ? o.v.map((_, i) => i).filter((i) => o.src[i] === 'm' && pv.src[i] === 'm') : [];
              const sameP = idx.length ? sum(idx.map((i) => pv!.v[i])) : 0;
              const sameC = idx.length ? sum(idx.map((i) => o.v[i])) : 0;
              const yoy = sameP ? (sameC / sameP - 1) * 100 : null;
              const dm = o.src.map((s, i) => (s === 'd' && !(o.y === yNow && i + 1 === mNow) ? i + 1 + '월' : '')).filter(Boolean);
              return (
                <div key={o.y} className="card yr-c" onClick={() => set({ sales: 'month', dsY: o.y })}>
                  <div className="row">
                    <b className="yr-y">{o.y}년</b>
                    <span className="grow"></span>
                    {o.y === yNow ? <span className="tag">진행 중 · {o.n}개월</span> : <span className="xs mut">{o.n}개월</span>}
                  </div>
                  <div className="cal-big" style={{ margin: '6px 0 2px' }}>{man(Math.round(o.t))}</div>
                  <div className="xs mut">
                    {yoy != null ? (
                      <>
                        <span className={'delta ' + (yoy >= 0 ? 'up' : 'dn')}>{yoy >= 0 ? '▲' : '▼'} {Math.abs(yoy).toFixed(1)}%</span> 전년 같은 기간 대비
                      </>
                    ) : o.dOnly ? '키움포스 일매출 기록만 (경기광주점 등)' : pv ? '전년은 월매출 표가 없어 비교 불가' : '첫 기록 연도'}
                    {' · 월 평균 ' + man(Math.round(o.t / Math.max(1, o.n)))}
                    {dm.length && !o.dOnly ? (
                      <>
                        <br />
                        <span className="xs">※ {dm.join('·')}은 월매출 표가 없어 키움포스 일매출만 반영</span>
                      </>
                    ) : null}
                  </div>
                  <div className="yr-bars">
                    {o.v.map((v, i) => (
                      <i
                        key={i}
                        title={i + 1 + '월 ' + (v ? fmt(Math.round(v)) + '만' : '—')}
                        style={{ height: (v ? Math.max(6, (v / vmx) * 100) : 2).toFixed(0) + '%', opacity: v ? (o.src[i] === 'd' ? 0.45 : undefined) : 0.25 }}
                      ></i>
                    ))}
                  </div>
                  <div className="row xs mut" style={{ justifyContent: 'space-between' }}><span>1월</span><span>6월</span><span>12월</span></div>
                  <div className="hbar" style={{ marginTop: 10 }}><i style={{ width: ((o.t / mx) * 100).toFixed(1) + '%' }}></i></div>
                </div>
              );
            })}
          </div>
          <div className="xs mut" style={{ marginTop: 10 }}>연도를 누르면 그 해 월매출로 이동해요 · 월 기록이 없는 달(예: 이번 달)은 일매출 합계로 계산</div>
        </>
      ) : (
        data.monthly(thisYear()) === undefined || [...map.values()].some((v) => v === undefined) ? (
          <SalesSk label="연매출을 불러오는 중" />
        ) : (
          <div className="card empty">연도별 기록이 없어요</div>
        )
      )}
    </>
  );
}

/* ===== 연도별 매출 표 (기존 salesYear) ===== */
export function SalesYear({ data }: { data: SalesData }) {
  const { ys, map } = yearsOf(data);
  const L = ys.filter((y) => map.get(y)?.rows.length);
  if (!L.length) return null;
  const names = [...new Set(L.flatMap((y) => map.get(y)!.rows.map((r) => r.name)))];
  const rowSum = (r?: { months: (number | null)[] }) => (r ? sum(r.months.filter((x): x is number => x != null)) / 10_000 : null);
  const ly = L[L.length - 1];
  return (
    <div className="card">
      <h3>연도별 매출 <span className="r mut sm">단위 만원</span></h3>
      <div className="tw">
        <table>
          <tbody>
            <tr>
              <th>매장</th>
              {L.map((y) => <th key={y} className="n">{y}</th>)}
              <th className="n">월평균({ly})</th>
            </tr>
            {names.map((n) => {
              const lr = map.get(ly)!.rows.find((r) => r.name === n);
              const lv = lr ? lr.months.filter((x): x is number => x != null) : [];
              return (
                <tr key={n}>
                  <td>{n}</td>
                  {L.map((y) => {
                    const v = rowSum(map.get(y)!.rows.find((r) => r.name === n));
                    return <td key={y} className="n">{v != null ? fmt(v) : ''}</td>;
                  })}
                  <td className="n">{lv.length ? fmt(Math.round(sum(lv) / 10_000 / lv.length)) : ''}</td>
                </tr>
              );
            })}
            <tr>
              <td className="b">브랜드 합계</td>
              {L.map((y) => <td key={y} className="n b">{fmt(sum(map.get(y)!.totals) / 10_000)}</td>)}
              <td></td>
            </tr>
          </tbody>
        </table>
      </div>
      <div className="note" style={{ marginTop: 10 }}>올해 값은 입력된 달까지의 합계입니다.</div>
    </div>
  );
}
