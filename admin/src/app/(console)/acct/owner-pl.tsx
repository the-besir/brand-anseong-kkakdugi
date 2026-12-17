'use client';

import { useEffect, useState } from 'react';
import { toast, SkTable } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { addYm, fmt, KpiC, type RoyRowLite, sumOf, type SupRowLite, useLocal, YmNav, ymLabel, ymNow } from './shared';

/**
 * 회계 › 점주 손익 (기존 acctOpl + oplCalc). 단위 만원.
 * 매출 · 로열티는 billing/royalty, 재료비(발주)는 billing/supply 의 앱 + 제때 발주 합계.
 * 인건비 · 임대료 · 관리비와 창업 계산기 입력은 서버(acct/inputs)에 기억한다.
 */

type Fix = { labor?: number; rent?: number; util?: number };
const ST0 = { other: 7, card: 1.5, dlvFee: 25 };

function oplCalc(r: RoyRowLite, orderWon: number, f: Fix) {
  const sales = (r.sales ?? 0) / 1e4;
  const order = orderWon / 1e4;
  const dl = 0; // 배달 비중: 매장별 배달 매출 기록이 아직 없다
  const roy = r.amount != null ? r.amount / 1e4 : (sales * 2.2) / 100;
  const food = order + (sales * ST0.other) / 100;
  const fee = (sales * ST0.card) / 100 + (sales * dl * ST0.dlvFee) / 100;
  const fixedKnown = f.labor != null && f.rent != null;
  const fixed = (f.labor ?? 0) + (f.rent ?? 0) + (f.util != null ? f.util : sales * 0.05);
  const profit = sales - food - roy - fee - fixed;
  const varR = sales ? (food + roy + fee) / sales : 0;
  const be = varR < 1 ? fixed / (1 - varR) : null;
  return { sales, order, food, roy, fee, fixed, profit, rate: sales ? profit / sales : null, be, dl, fixedKnown };
}

export function OwnerPlTab() {
  const [ym, setYm] = useState(addYm(ymNow(), -1));
  const [rows, setRows] = useState<RoyRowLite[] | null>(null);
  const [sup, setSup] = useState<SupRowLite[]>([]);
  const [opl, setOpl] = useLocal<Record<string, Fix>>('opl', {});
  const [sim, setSim] = useLocal('oplSim', { sales: 3000, rent: 300, labor: 700, invest: 8160, py: 20 });

  useEffect(() => {
    setRows(null);
    Promise.all([
      api<{ rows: RoyRowLite[] }>(`billing/royalty?period=${ym}`),
      api<{ rows: SupRowLite[] }>(`billing/supply?period=${ym}`).catch(() => ({ rows: [] as SupRowLite[] })),
    ])
      .then(([r, s]) => {
        setRows(r.rows);
        setSup(s.rows);
      })
      .catch((e: Error) => toast(e.message));
  }, [ym]);

  const R = (rows ?? []).map((r) => {
    const s = sup.find((x) => x.storeId === r.storeId);
    return { r, c: oplCalc(r, s ? s.amount + s.jetteAmount : 0, opl[r.storeId] ?? {}) };
  });
  const setFix = (id: string, k: keyof Fix, v: string) => {
    const cur = { ...(opl[id] ?? {}) };
    const x = v.replace(/[^\d]/g, '');
    if (x === '') delete cur[k];
    else cur[k] = Number(x);
    setOpl({ ...opl, [id]: cur });
  };
  const E = (id: string, k: keyof Fix, v: number | undefined, ph: string) => (
    <input
      style={{ width: 70, padding: '4px 6px' }}
      inputMode="numeric"
      defaultValue={v ?? ''}
      key={`${id}${k}${v ?? ''}`}
      placeholder={ph}
      onBlur={(e) => setFix(id, k, e.target.value)}
    />
  );

  const food = (s: number) => s * 0.33;
  const profit = sim.sales - food(sim.sales) - sim.sales * 0.022 - sim.sales * 0.03 - sim.rent - sim.labor - sim.sales * 0.05;
  const payback = profit > 0 ? sim.invest / profit : null;
  const withSales = R.filter((x) => x.c.sales);

  return (
    <div>
      <div className="row" style={{ margin: '0 0 12px' }}>
        <YmNav ym={ym} setYm={setYm} title={`${ymLabel(ym)} 가맹점 예상 손익`} />
        <span className="grow" />
        <span className="xs mut">단위 만원</span>
      </div>
      <div className="card">
        <h3>
          매장별 점주 손익 <span className="r xs mut">인건비 · 임대료를 넣으면 정확해져요</span>
        </h3>
        {!rows ? (
          <SkTable rows={6} cols={7} title={false} card={false} />
        ) : !rows.length ? (
          <div className="empty">가맹점이 없어요</div>
        ) : (
          <div className="tw">
            <table>
              <tbody>
                <tr>
                  <th>매장</th>
                  <th className="n">매출</th>
                  <th className="n">재료비</th>
                  <th className="n">로열티</th>
                  <th className="n">카드 · 배달 수수료</th>
                  <th className="n">인건비</th>
                  <th className="n">임대료</th>
                  <th className="n">관리비 등</th>
                  <th className="n">점주 이익</th>
                  <th className="n">손익분기 매출</th>
                </tr>
                {R.map(({ r, c }) => {
                  const f = opl[r.storeId] ?? {};
                  return (
                    <tr key={r.storeId}>
                      <td>
                        <b>{r.name}</b>
                        {c.dl ? <div className="xs mut">배달 {Math.round(c.dl * 100)}%</div> : null}
                      </td>
                      <td className="n">{fmt(Math.round(c.sales))}</td>
                      <td className="n">{fmt(Math.round(c.food))}</td>
                      <td className="n">{fmt(Math.round(c.roy))}</td>
                      <td className="n">{fmt(Math.round(c.fee))}</td>
                      <td className="n">{E(r.storeId, 'labor', f.labor, '입력')}</td>
                      <td className="n">{E(r.storeId, 'rent', f.rent, '입력')}</td>
                      <td className="n">{E(r.storeId, 'util', f.util, String(Math.round(c.sales * 0.05)))}</td>
                      <td className="n">
                        <b className={c.fixedKnown ? (c.profit < 0 ? 'red' : 'grn') : 'mut'}>{c.fixedKnown ? fmt(Math.round(c.profit)) : '—'}</b>
                        {c.fixedKnown && c.rate != null && <div className="xs mut">{Math.round(c.rate * 100)}%</div>}
                      </td>
                      <td className="n">
                        {c.fixedKnown && c.be ? (
                          <>
                            {fmt(Math.round(c.be))}
                            {c.sales < c.be && <span className="red xs"> 미달</span>}
                          </>
                        ) : (
                          '—'
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
        <div className="xs mut" style={{ marginTop: 8 }}>
          재료비 = 제때 발주 + 제때 밖 재료(주류 · 채소 등, 매출의 {ST0.other}%) · 로열티 = 계약 요율 · 수수료 = 카드 1.5% + 배달 매출 × 25% · 관리비 등은 비우면 매출의
          5%로 계산해요. 점주가 알려준 인건비 · 임대료를 넣으면 손익분기 매출(이만큼 팔아야 본전)까지 나와요. 입력값은 서버에 저장돼 다른 기기에서도 보여요.
        </div>
      </div>
      <div className="card" style={{ marginTop: 14 }}>
        <h3>
          가맹 상담용 수익 계산기 <span className="r xs mut">예비 점주에게 보여주기</span>
        </h3>
        <div className="fg">
          {(
            [
              ['sales', '예상 월매출'],
              ['rent', '월 임대료'],
              ['labor', '월 인건비'],
              ['invest', '창업 비용 (임차 보증금 제외)'],
              ['py', '평수'],
            ] as const
          ).map(([k, l]) => (
            <div key={k}>
              <label>
                {l}
                {k === 'py' ? '' : ' (만원)'}
              </label>
              <input inputMode="numeric" value={sim[k]} onChange={(e) => setSim({ ...sim, [k]: Number(e.target.value.replace(/\D/g, '')) || 0 })} />
            </div>
          ))}
        </div>
        <div className="grid g4" style={{ marginTop: 12 }}>
          <KpiC
            l="예상 월 이익"
            v={<span className={profit < 0 ? 'red' : 'grn'}>{fmt(Math.round(profit))}만</span>}
            s={sim.sales ? `매출 대비 ${Math.round((profit / sim.sales) * 100)}%` : ''}
          />
          <KpiC
            l="투자금 회수"
            v={payback ? (payback < 12 ? `${Math.round(payback)}개월` : `${Math.round((payback / 12) * 10) / 10}년`) : '—'}
            s="창업 비용 ÷ 월 이익"
          />
          <KpiC l="평당 월매출" v={sim.py ? `${fmt(Math.round(sim.sales / sim.py))}만` : '—'} />
          <KpiC
            l="우리 가맹점 평균"
            v={`${fmt(Math.round(sumOf(R.map((x) => x.c.sales)) / (withSales.length || 1)))}만`}
            s={`${ym.slice(5)}월 실매출`}
          />
        </div>
        <div className="xs mut" style={{ marginTop: 8 }}>
          재료비 33%(브랜드 발주 평균 + 제때 밖 재료), 로열티 2.2%, 카드 · 배달 수수료 3%, 관리비 5%로 계산했어요. 예상 매출은 추정이라 실제와 다를 수 있다고 꼭 안내해
          주세요. 예상 매출을 서면으로 주면 근거 자료를 함께 보관해야 해요.
        </div>
      </div>
    </div>
  );
}
