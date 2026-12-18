'use client';

import { useEffect, useMemo, useState } from 'react';
import { Empty, SkChart, SkKpis, SkWrap, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import {
  addYm,
  type BillLite,
  eok,
  fmt,
  KpiC,
  kstToday,
  LOGI_FEE0,
  logiProfit,
  type LogiResp,
  type RoyRowLite,
  sumOf,
  type SupRowLite,
  useLocal,
  YmNav,
  ymLabel,
  ymNow,
} from './shared';

/**
 * 회계 › 본사 손익 (기존 plView + hqSimCard + cashFlowCard). 단위 만원.
 * 로열티 · 오픈비 · 직영 매출 · 물류 수익(원가를 아는 품목) · 본사 비용은 서버 값으로 계산한다.
 */

interface SalesMonthly {
  rows: { id: string; type: string; months: (number | null)[] }[];
}
interface Pl {
  ym: string;
  dSales: number;
  dProfit: number;
  dEst: boolean;
  roy: number;
  lS: number | null;
  lP: number | null; // 물류 수익 (원가를 아는 품목만)
  lMiss: number; // 원가 미입력 공급가
  nOrders: number;
  open: number;
  exp: number;
  rev: number;
  net: number;
}

const COLORS = ['#5aa9ff', '#e5432f', '#3ecf8e', '#f5c400'];
const KEYS = ['직영 이익', '로열티', '물류', '오픈비'] as const;

export function HqPlTab() {
  const [ym, setYm] = useState(addYm(ymNow(), -1));
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => addYm(ym, i - 11)), [ym]);
  const [roy, setRoy] = useState<Record<string, RoyRowLite[]>>({});
  const [sup, setSup] = useState<Record<string, SupRowLite[]>>({});
  const [sales, setSales] = useState<Record<string, SalesMonthly['rows']>>({});
  const [bills, setBills] = useState<BillLite[]>([]);
  const [loading, setLoading] = useState(true);
  const [ctl, setCtl] = useLocal('pl', { margin: 37, cost: {} as Record<string, number> });
  const [fee] = useLocal('logiFee', LOGI_FEE0);
  const [logi, setLogi] = useState<Record<string, LogiResp['months'][number]>>({});
  const [expT, setExpT] = useState<Record<string, number>>({});
  useEffect(() => {
    api<LogiResp>(`acct/logi?from=${months[0]}&to=${months[11]}${fee.est ? `&est=${fee.est}` : ''}`)
      .then((r) => setLogi(Object.fromEntries(r.months.map((m) => [m.ym, m]))))
      .catch(() => setLogi({}));
  }, [months, fee.est]);
  useEffect(() => {
    api<Record<string, number>>(`acct/expenses/totals?from=${addYm(ymNow(), -23)}&to=${addYm(ymNow(), 1)}`)
      .then(setExpT)
      .catch(() => setExpT({}));
  }, []);

  useEffect(() => {
    setLoading(true);
    const years = [...new Set(months.map((m) => m.slice(0, 4)))];
    const ok = <T,>(p: Promise<T>, fb: T) => p.catch(() => fb);
    Promise.all([
      Promise.all(months.map((m) => ok(api<{ rows: RoyRowLite[] }>(`billing/royalty?period=${m}`), { rows: [] }))),
      Promise.all(months.slice(-6).map((m) => ok(api<{ rows: SupRowLite[] }>(`billing/supply?period=${m}`), { rows: [] }))),
      Promise.all(years.map((y) => ok(api<SalesMonthly>(`sales/monthly?year=${y}`), { rows: [] }))),
      ok(api<BillLite[]>('billing/bills?filter=all'), []),
    ])
      .then(([r, s, sm, b]) => {
        setRoy(Object.fromEntries(months.map((m, i) => [m, r[i].rows])));
        setSup(Object.fromEntries(months.slice(-6).map((m, i) => [m, s[i].rows])));
        setSales(Object.fromEntries(years.map((y, i) => [y, sm[i].rows])));
        setBills(b);
      })
      .catch((e: Error) => toast(e.message))
      .finally(() => setLoading(false));
  }, [months]);

  const pl = (m: string): Pl => {
    const sRows = sales[m.slice(0, 4)] ?? [];
    const dSales = sumOf(sRows.filter((r) => r.type === 'DIRECT').map((r) => r.months[Number(m.slice(5)) - 1] ?? 0)) / 1e4;
    const dc = ctl.cost[m];
    const dProfit = dc != null ? dSales - dc : (dSales * ctl.margin) / 100;
    const r = sumOf((roy[m] ?? []).map((x) => x.amount ?? 0)) / 1e4;
    const sp = sup[m];
    const lS = sp ? sumOf(sp.map((x) => x.amount + x.jetteAmount)) / 1e4 : null;
    const nOrders = sp ? sumOf(sp.map((x) => x.orders + x.jetteOrders)) : 0;
    const open =
      sumOf(
        bills
          .filter((b) => b.kind === 'OPEN' && b.status === 'PAID' && (b.payments.at(-1)?.paidAt ?? '').slice(0, 7) === m)
          .map((b) => sumOf(b.items.filter((i) => i.taxable).map((i) => i.amount))),
      ) / 1e4;
    const lg = logi[m];
    const lp = logiProfit(lg, fee.rate);
    const lP = lp == null ? null : lp / 1e4;
    const lMiss = (lg?.missingSupply ?? 0) / 1e4;
    const exp = (expT[m] ?? 0) / 1e4;
    const rev = dProfit + r + (lP ?? 0) + open;
    return { ym: m, dSales, dProfit, dEst: dc == null, roy: r, lS, lP, lMiss, nOrders, open, exp, rev, net: rev - exp };
  };
  const P = pl(ym);
  const PS = months.map(pl);

  const printPL = () => {
    const w = window.open('', '_blank');
    if (!w) return toast('팝업이 막혔어요');
    const r = (n: string, v: string, b?: boolean) => `<tr><td>${n}</td><td style="text-align:right;${b ? 'font-weight:700' : ''}">${v}</td></tr>`;
    const fr = (roy[ym] ?? []).filter((x) => x.amount != null);
    w.document.write(
      `<html><head><meta charset="utf-8"><title>${ym} 본사 월 정산서</title><style>body{font-family:-apple-system,sans-serif;padding:28px;line-height:1.6;color:#111}h1{font-size:20px}h2{font-size:15px;margin-top:22px}.m{color:#666;font-size:12px}table{border-collapse:collapse;width:100%}td,th{border:1px solid #ccc;padding:6px;font-size:13px;text-align:left}</style></head><body>` +
        `<h1>${ymLabel(ym)} 본사 월 정산서</h1><div class="m">주식회사 푸름에프엔비 · 안성깍두기 본사 · 단위 만원 · 출력 ${kstToday()}</div><table>` +
        r('직영점 매출', fmt(Math.round(P.dSales))) +
        r(`① 직영점 이익${P.dEst ? ` (이익률 ${ctl.margin}% 추정)` : ''}`, fmt(Math.round(P.dProfit)), true) +
        r('② 로열티 수익', fmt(P.roy, 1), true) +
        r(`③ 물류 수익${P.lMiss ? ` (원가 미입력 ${fmt(Math.round(P.lMiss))} 제외)` : ''}`, P.lP == null ? '—' : fmt(Math.round(P.lP)), true) +
        r('④ 오픈비 수익', fmt(Math.round(P.open)), true) +
        r('본사 수익 합계', fmt(Math.round(P.rev)), true) +
        r('본사 비용', `−${fmt(Math.round(P.exp))}`) +
        r('본사 순이익', fmt(Math.round(P.net)), true) +
        `</table><h2>로열티 청구 내역</h2><table><tr><th>가맹점</th><th>매출</th><th>로열티</th></tr>${fr
          .map((x) => `<tr><td>${x.name.replace(/</g, '&lt;')}</td><td style="text-align:right">${fmt((x.sales ?? 0) / 1e4)}</td><td style="text-align:right">${fmt((x.amount ?? 0) / 1e4, 1)}</td></tr>`)
          .join('')}</table></body></html>`,
    );
    w.document.close();
    setTimeout(() => w.print(), 400);
  };

  const cols = PS.map((p) => ({ label: `${Number(p.ym.slice(5))}월`, v: [p.dProfit, p.roy, p.lP ?? 0, p.open] }));
  const tot = cols.map((c) => sumOf(c.v.map((x) => Math.max(0, x))));
  const mx = Math.max(1, ...tot);

  return (
    <div>
      <div className="row" style={{ marginBottom: 12 }}>
        <YmNav ym={ym} setYm={setYm} title={`${ymLabel(ym)} 본사 손익`} />
        <span className="grow" />
        <button className="btn sm" onClick={printPL}>
          월 정산서 인쇄 · PDF
        </button>
        <span className="sm mut">단위 만원</span>
      </div>
      {loading ? (
        <SkWrap label="본사 손익을 불러오는 중" className="sk-page">
          <SkKpis n={4} />
          <SkKpis n={4} />
          <SkChart h={220} bars={12} />
        </SkWrap>
      ) : (
        <>
          <div className="grid g4">
            <KpiC l="본사 수익 합계" v={eok(Math.round(P.rev))} s="직영 이익 + 로열티 + 물류 + 오픈비" cls="acc" />
            <KpiC l="본사 비용" v={eok(Math.round(P.exp))} s="회계 › 비용에서 입력" />
            <KpiC
              l="본사 순이익"
              v={<span className={P.net < 0 ? 'red' : 'grn'}>{eok(Math.round(P.net))}</span>}
              s={P.rev ? `수익 대비 ${Math.round((P.net / P.rev) * 100)}%` : ''}
            />
            <KpiC
              l="직영점 매출"
              v={eok(Math.round(P.dSales))}
              s={`이익 ${eok(Math.round(P.dProfit))}${P.dEst ? ` (이익률 ${ctl.margin}% 추정)` : ''}`}
            />
          </div>
          <div className="grid g4" style={{ marginTop: 14 }}>
            <KpiC l="직영점 손익" v={eok(Math.round(P.dProfit))} s={P.dEst ? '추정 · 실제 원가를 넣으면 정확해져요' : '실제 원가 기준'} />
            <KpiC l="로열티 수익" v={eok(Math.round(P.roy * 10) / 10)} s="가맹점 매출 × 계약 요율" />
            <KpiC
              l="물류 수익"
              v={P.lP == null ? '—' : eok(Math.round(P.lP))}
              s={`발주 ${P.nOrders}건 · 공급가 ${P.lS == null ? '—' : eok(Math.round(P.lS))}${P.lMiss ? ` · 원가 미입력 ${eok(Math.round(P.lMiss))}` : ''}`}
            />
            <KpiC l="가맹점 오픈비" v={eok(Math.round(P.open))} s="가입비 · 교육비 입금분 (보증금 제외)" />
          </div>
          <div className="grid g2" style={{ marginTop: 14, gridTemplateColumns: '1.5fr 1fr' }}>
            <div className="card">
              <h3>최근 12개월 본사 수익 구성</h3>
              <div className="legend">
                {KEYS.map((k, i) => (
                  <span key={k}>
                    <i style={{ background: COLORS[i] }} />
                    {k}
                  </span>
                ))}
              </div>
              <div className="bars" style={{ height: 170 }}>
                {cols.map((c, j) => (
                  <div key={c.label + j} className="b" title={`${c.label}: ${KEYS.map((k, i) => `${k} ${fmt(Math.round(c.v[i]))}만`).join(' · ')}`}>
                    <div style={{ width: '100%', display: 'flex', flexDirection: 'column-reverse', height: Math.round((tot[j] / mx) * 130) }}>
                      {KEYS.map((k, i) => (
                        <i
                          key={k}
                          style={{
                            background: COLORS[i],
                            height: `${tot[j] ? Math.round((Math.max(0, c.v[i]) / tot[j]) * 100) : 0}%`,
                            borderRadius: 0,
                          }}
                        />
                      ))}
                    </div>
                    <span>{c.label}</span>
                  </div>
                ))}
              </div>
            </div>
            <div className="card">
              <h3>
                손익 계산서 <span className="r mut sm">{ym}</span>
              </h3>
              <table>
                <tbody>
                  <tr>
                    <td>직영점 매출</td>
                    <td className="n">{fmt(Math.round(P.dSales))}</td>
                  </tr>
                  <tr>
                    <td className="mut">직영점 원가·비용 {P.dEst ? '(추정)' : ''}</td>
                    <td className="n mut">−{fmt(Math.round(P.dSales - P.dProfit))}</td>
                  </tr>
                  <tr>
                    <td>
                      <b>① 직영점 이익</b>
                    </td>
                    <td className="n b">{fmt(Math.round(P.dProfit))}</td>
                  </tr>
                  <tr>
                    <td>
                      <b>② 로열티 수익</b>
                    </td>
                    <td className="n b">{fmt(P.roy, 1)}</td>
                  </tr>
                  <tr>
                    <td>
                      <b>③ 물류 수익</b>
                    </td>
                    <td className={`n b ${P.lP == null ? 'mut' : ''}`}>{P.lP == null ? '—' : fmt(Math.round(P.lP))}</td>
                  </tr>
                  <tr>
                    <td>
                      <b>④ 오픈비 수익</b>
                    </td>
                    <td className="n b">{fmt(Math.round(P.open))}</td>
                  </tr>
                  <tr>
                    <td className="acc">
                      <b>본사 수익 합계</b>
                    </td>
                    <td className="n b acc">{fmt(Math.round(P.rev))}</td>
                  </tr>
                  <tr>
                    <td>본사 비용</td>
                    <td className="n">−{fmt(Math.round(P.exp))}</td>
                  </tr>
                  <tr>
                    <td>
                      <b>본사 순이익</b>
                    </td>
                    <td className={`n b ${P.net < 0 ? 'red' : 'grn'}`}>{fmt(Math.round(P.net))}</td>
                  </tr>
                </tbody>
              </table>
              <div className="row wrap" style={{ marginTop: 10 }}>
                <label style={{ margin: 0 }}>직영 이익률(추정)</label>
                <input
                  style={{ width: 70 }}
                  inputMode="numeric"
                  value={ctl.margin}
                  onChange={(e) => setCtl({ ...ctl, margin: Number(e.target.value.replace(/\D/g, '')) || 0 })}
                />
                %
                <label style={{ margin: '0 0 0 10px' }}>{Number(ym.slice(5))}월 직영 실제 원가(만원)</label>
                <input
                  style={{ width: 100 }}
                  inputMode="numeric"
                  placeholder="모르면 비움"
                  value={ctl.cost[ym] ?? ''}
                  onChange={(e) => {
                    const cost = { ...ctl.cost };
                    const v = e.target.value.replace(/\D/g, '');
                    if (v === '') delete cost[ym];
                    else cost[ym] = Number(v);
                    setCtl({ ...ctl, cost });
                  }}
                />
              </div>
            </div>
          </div>
          <div className="note" style={{ marginTop: 12 }}>
            직영점 매출과 가맹점 매출은 매출 기록, 오픈비는 회계에서 입금 처리한 청구서, 비용은 회계 › 비용 입력값입니다. 직영점 원가를 모르면 이익률로 추정해서
            &apos;추정&apos;으로 표시합니다. 물류 수익은 매입단가를 넣은 품목만 계산해요(회계 › 물류 수익). 이익률 · 실제 원가 입력은 서버에 저장돼 다른 기기에서도 보여요.
          </div>
          <HqSimCard roy={roy} sup={sup} months={months} ym={ym} pl={PS} />
          <CashFlowCard bills={bills} expT={expT} />
        </>
      )}
    </div>
  );
}

function HqSimCard({
  roy,
  sup,
  months,
  ym,
  pl,
}: {
  roy: Record<string, RoyRowLite[]>;
  sup: Record<string, SupRowLite[]>;
  months: string[];
  ym: string;
  pl: Pl[];
}) {
  const [sim, setSim] = useLocal('sim', { mg: 10, fixed: null as number | null, openFee: 0 });
  const [dlt, setDlt] = useState(2);
  const last6 = months.slice(-6);
  const PS = pl.filter((p) => last6.includes(p.ym));
  const n = (roy[ym] ?? []).length || 1;
  const avgRoy = PS.length ? sumOf(PS.map((p) => p.roy)) / PS.length / n : 0;
  const supM = last6.filter((m) => sup[m]?.length);
  const avgSup = supM.length ? sumOf(supM.map((m) => sumOf(sup[m].filter((x) => x.type === 'FRANCHISE').map((x) => x.amount + x.jetteAmount)) / 1e4)) / supM.length / n : 0;
  const fixed = sim.fixed ?? (PS.length ? Math.round(sumOf(PS.map((p) => p.exp)) / PS.length) : 0);
  const per = avgRoy + (avgSup * sim.mg) / 100;
  const be = per > 0 ? Math.ceil(fixed / per) : null;
  const frN = (roy[ym] ?? []).length;
  const sv = (roy[ym] ?? []).map((r) => r.sales).filter((x): x is number => !!x);
  const avgSales = sv.length ? sumOf(sv) / sv.length / 1e4 : 0;
  const num = (v: string) => Number(v.replace(/\D/g, '')) || 0;

  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>
        가맹점 늘고 줄 때 본사 이익 <span className="r xs mut">최근 6개월 평균 · 단위 만원</span>
      </h3>
      <div className="grid g4" style={{ margin: '6px 0 12px' }}>
        <KpiC l="가맹점 1곳이 본사에 주는 돈" v={`${fmt(Math.round(per))}만 / 월`} s={`로열티 ${fmt(Math.round(avgRoy))} + 물류 ${fmt(Math.round((avgSup * sim.mg) / 100))}`} />
        <KpiC l="가맹점 평균 월매출" v={`${fmt(Math.round(avgSales))}만`} s={`${ym.slice(5)}월 · ${frN}곳`} />
        <KpiC l="본사 고정비" v={`${fmt(fixed)}만 / 월`} s="아래에서 바꿀 수 있어요" />
        <KpiC
          l="손익분기 가맹점 수"
          v={be == null ? '—' : `${be}곳`}
          s={
            <>
              지금 {frN}곳
              {be != null && (frN >= be ? <> · <span className="grn">넘음</span></> : <> · <span className="red">{be - frN}곳 부족</span></>)}
            </>
          }
        />
      </div>
      <div className="row wrap" style={{ gap: 8, alignItems: 'center' }}>
        <span className="sm">가맹점</span>
        {[-3, -2, -1, 1, 2, 3, 5, 10].map((x) => (
          <button key={x} className={`btn sm ${dlt === x ? 'pri' : ''}`} onClick={() => setDlt(x)}>
            {x > 0 ? '+' : ''}
            {x}곳
          </button>
        ))}
      </div>
      <div className="sm" style={{ marginTop: 10 }}>
        가맹점이 <b>{dlt > 0 ? `${dlt}곳 늘면` : `${-dlt}곳 줄면`}</b> 본사 이익이 한 달에{' '}
        <b className={dlt > 0 ? 'grn' : 'red'}>
          {dlt > 0 ? '+' : '−'}
          {fmt(Math.round(Math.abs(per * dlt)))}만 원
        </b>
        , 1년에 <b>{fmt(Math.round(Math.abs(per * dlt * 12)))}만 원</b> {dlt > 0 ? '늘어요' : '줄어요'}.
        {dlt > 0 && sim.openFee ? ` 새 매장 오픈비(가맹비 · 교육비) ${fmt(sim.openFee * dlt)}만 원은 한 번 들어와요.` : ''}
      </div>
      <div className="row wrap" style={{ gap: 10, marginTop: 10 }}>
        <label className="xs" style={{ margin: 0 }}>
          물류 마진 (원가 · 수수료 뺀 후)
        </label>
        <input style={{ width: 64 }} inputMode="numeric" value={sim.mg} onChange={(e) => setSim({ ...sim, mg: num(e.target.value) })} />%
        <label className="xs" style={{ margin: '0 0 0 8px' }}>
          본사 월 고정비(만원)
        </label>
        <input style={{ width: 84 }} inputMode="numeric" value={fixed} onChange={(e) => setSim({ ...sim, fixed: num(e.target.value) })} />
        <label className="xs" style={{ margin: '0 0 0 8px' }}>
          오픈 1곳당 가맹비 · 교육비(만원)
        </label>
        <input
          style={{ width: 84 }}
          inputMode="numeric"
          placeholder="예: 880"
          value={sim.openFee || ''}
          onChange={(e) => setSim({ ...sim, openFee: num(e.target.value) })}
        />
      </div>
      <div className="xs mut" style={{ marginTop: 8 }}>
        물류 마진은 품목 원가가 아직 없어서 직접 넣는 값이에요(기본 10%). 회계 › 물류 수익에 품목 원가를 넣으면 더 정확해져요.
      </div>
    </div>
  );
}

function CashFlowCard({ bills, expT }: { bills: BillLite[]; expT: Record<string, number> }) {
  const ms = Array.from({ length: 12 }, (_, i) => addYm(ymNow(), i - 11));
  let acc = 0;
  const pays = bills.filter((b) => b.status !== 'CANCELED').flatMap((b) => b.payments);
  const R = ms.map((m) => {
    const inn = sumOf(pays.filter((p) => p.paidAt.slice(0, 7) === m).map((p) => p.amount)) / 1e4;
    const out = (expT[m] ?? 0) / 1e4;
    acc += inn - out;
    return { m, inn, out, net: inn - out, acc };
  });
  const has = R.some((r) => r.inn || r.out);
  return (
    <div className="card" style={{ marginTop: 14 }}>
      <h3>
        본사 현금 흐름 <span className="r xs mut">입금 처리한 청구서 − 입력한 비용 · 만원</span>
      </h3>
      {has ? (
        <div className="tw">
          <table>
            <tbody>
              <tr>
                <th>월</th>
                <th className="n">들어온 돈</th>
                <th className="n">나간 돈</th>
                <th className="n">순현금</th>
                <th className="n">누적</th>
              </tr>
              {R.map((r) => (
                <tr key={r.m}>
                  <td>{Number(r.m.slice(5))}월</td>
                  <td className="n">{fmt(Math.round(r.inn))}</td>
                  <td className="n">{fmt(Math.round(r.out))}</td>
                  <td className={`n ${r.net < 0 ? 'red' : ''}`}>{fmt(Math.round(r.net))}</td>
                  <td className="n">{fmt(Math.round(r.acc))}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : (
        <Empty>아직 입금 처리한 청구서나 입력한 비용이 없어요. 회계 › 로열티 청구 · 미수 · 입금 · 비용에 넣으면 여기서 월별로 보여요.</Empty>
      )}
    </div>
  );
}
