'use client';

import { useEffect, useMemo, useState } from 'react';
import { toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { won } from '@/lib/format';
import { addYm, fmt, KpiC, type RoyRowLite, sumOf, type SupRowLite, useLocal, YmNav, ymLabel, ymNow } from './shared';

const soon = () => toast('준비 중이에요');

// ───────── 로열티 (기존 salesDash('roy') + salesRoy)

export function RoysetTab({ onGoRoy }: { onGoRoy: () => void }) {
  const [ym, setYm] = useState(addYm(ymNow(), -1));
  const [d, setD] = useState<{ due: string; rows: RoyRowLite[] } | null>(null);
  useEffect(() => {
    setD(null);
    api<{ due: string; rows: RoyRowLite[] }>(`billing/royalty?period=${ym}`)
      .then(setD)
      .catch((e: Error) => toast(e.message));
  }, [ym]);
  const rows = d?.rows ?? [];
  const due = sumOf(rows.map((r) => r.amount ?? 0));
  const bl = rows.map((r) => r.bill).filter((b): b is NonNullable<RoyRowLite['bill']> => !!b && b.status !== 'CANCELED');
  const paid = bl.filter((b) => b.status === 'PAID');
  const open = bl.filter((b) => b.status !== 'PAID');
  const m = Number(ym.slice(5));
  const cond = (r: RoyRowLite) => (r.royaltyType === 'RATE' ? `정률 ${r.royaltyValue ?? ''}%` : r.royaltyType === 'FIXED' ? `정액 ${won(r.royaltyValue)}/월` : '없음');

  return (
    <div style={{ marginTop: 12 }}>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <KpiC l={`${m}월분 청구 예정`} v={`${fmt(Math.round(due / 1000) / 10, 1)}만`} s={`가맹 ${rows.filter((r) => r.amount != null).length}곳`} />
        <KpiC
          l="청구서 발행"
          v={`${bl.length}건`}
          s={
            <a href="#" className="blu" onClick={(e) => (e.preventDefault(), onGoRoy())}>
              회계에서 청구하기 →
            </a>
          }
        />
        <KpiC l="입금" v={`${paid.length}건`} s={won(sumOf(paid.map((b) => b.amount)))} />
        <KpiC l="미수" v={`${open.length}건`} s={won(sumOf(open.map((b) => b.amount - b.paid)))} cls={open.length ? 'red' : ''} />
      </div>
      <div className="row" style={{ marginBottom: 12 }}>
        <YmNav ym={ym} setYm={setYm} title={`${ymLabel(ym)} 매출분`} />
        <span className="grow" />
        <span className="sm mut">
          청구 예정 합계 <b className="acc">{fmt(Math.round(due / 1000) / 10, 1)}만</b> · 수납 {paid.length}/{rows.length}곳{d ? ` · 납부 기한 ${d.due}` : ''}
        </span>
      </div>
      <div className="card">
        {!d ? (
          <div className="empty load">불러오는 중…</div>
        ) : !rows.length ? (
          <div className="empty">가맹점이 없어요</div>
        ) : (
          <div className="tw">
            <table>
              <tbody>
                <tr>
                  <th>가맹점</th>
                  <th>로열티 조건</th>
                  <th className="n">매출(만원)</th>
                  <th className="n">청구액(만원)</th>
                  <th>수납</th>
                </tr>
                {rows.map((r) => (
                  <tr key={r.storeId}>
                    <td>{r.name}</td>
                    <td>{cond(r)}</td>
                    <td className="n">{r.sales == null ? '—' : fmt(Math.round(r.sales / 10000))}</td>
                    <td className="n b">{r.amount == null ? <span className="mut">—</span> : fmt(r.amount / 10000, 1)}</td>
                    <td>
                      {r.bill?.status === 'PAID' ? (
                        <span className="grn sm">수납</span>
                      ) : r.bill && r.bill.status !== 'CANCELED' ? (
                        <span className="yel sm">청구 · 미수</span>
                      ) : (
                        <span className="mut sm">미수</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
        <div className="note" style={{ marginTop: 10 }}>
          현행 가맹계약서(제16조) 기준 <b>월 매출액의 2.2%(부가세 포함), 매월 5일까지 납부</b>로 미리 채웠습니다. 예전 계약으로 조건이 다른 매장은 매장 정보에서 고쳐주세요.
          정률은 매출 × %, 정액은 매월 고정 금액입니다. 수납은 로열티 청구서의 입금 확인으로 바뀝니다.
        </div>
      </div>
    </div>
  );
}

// ───────── 물류 수익 (기존 salesLogi)

interface Product {
  id: string;
  name: string;
  unit: string;
  group: string | null;
  price: number;
  cost: number | null;
  active: boolean;
}

export function LogiProfTab() {
  const months = useMemo(() => Array.from({ length: 6 }, (_, i) => addYm(ymNow(), i - 5)), []);
  const [by, setBy] = useState<Record<string, SupRowLite[]> | null>(null);
  const [products, setProducts] = useState<Product[]>([]);
  const [fee, setFee] = useLocal('logiFee', { rate: 8 });
  useEffect(() => {
    Promise.all(months.map((m) => api<{ rows: SupRowLite[] }>(`billing/supply?period=${m}`).catch(() => ({ rows: [] as SupRowLite[] }))))
      .then((r) => setBy(Object.fromEntries(months.map((m, i) => [m, r[i].rows]))))
      .catch((e: Error) => toast(e.message));
    api<Product[]>('products')
      .then(setProducts)
      .catch(() => setProducts([]));
  }, [months]);

  const agg = (rows: SupRowLite[]) => {
    const s = sumOf(rows.map((r) => r.amount + r.jetteAmount));
    return { s, n: sumOf(rows.map((r) => r.orders + r.jetteOrders)), feeAll: Math.round((s * fee.rate) / 100) };
  };
  const cur = agg(by?.[months[5]] ?? []);
  const st = (by?.[months[5]] ?? []).filter((r) => r.amount + r.jetteAmount > 0).sort((a, b) => b.amount + b.jetteAmount - (a.amount + a.jetteAmount));
  const items = products.filter((p) => p.active);
  const nSet = items.filter((p) => p.cost != null).length;

  return (
    <div style={{ marginTop: 12 }}>
      <div className="grid g4">
        <KpiC l="이번 달 물류 매출 (공급가)" v={won(cur.s)} s={`${cur.n}건`} />
        <KpiC
          l="이번 달 물류 원가"
          v="—"
          s={
            <>
              매입단가 기준 · <span className="red">원가 미입력 {won(cur.s)}</span>
            </>
          }
        />
        <KpiC l={`이번 달 물류 수익 (수수료 ${fee.rate}% 뺀 후)`} v="—" s={`마진율 — · 물류 수수료 ${won(cur.feeAll)}`} cls="acc" />
        <KpiC
          l="원가 입력 현황"
          v={
            <>
              {nSet} / {items.length}
              <span style={{ fontSize: 15, color: 'var(--mut)' }}> 품목</span>
            </>
          }
          s={nSet < items.length ? '아래 표에서 매입단가를 넣어 주세요' : '모두 입력됨'}
          onClick={() => document.getElementById('logiItems')?.scrollIntoView({ behavior: 'smooth' })}
        />
      </div>
      <div className="grid g2" style={{ marginTop: 14 }}>
        <div className="card">
          <h3>월별 물류 수익 (최근 6개월)</h3>
          {!by ? (
            <div className="empty load">불러오는 중…</div>
          ) : (
            <div className="tw">
              <table>
                <tbody>
                  <tr>
                    <th>월</th>
                    <th className="n">건수</th>
                    <th className="n">공급가</th>
                    <th className="n">원가</th>
                    <th className="n">수수료 {fee.rate}%</th>
                    <th className="n">수익</th>
                    <th className="n">마진율</th>
                  </tr>
                  {months.map((m) => {
                    const b = agg(by[m] ?? []);
                    return (
                      <tr key={m}>
                        <td>{m}</td>
                        <td className="n">{b.n}</td>
                        <td className="n">{won(b.s)}</td>
                        <td className="n">{b.s ? <div className="xs red">미입력 {won(b.s)}</div> : won(0)}</td>
                        <td className="n">{won(b.feeAll)}</td>
                        <td className="n b">—</td>
                        <td className="n">—</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
        <div className="card">
          <h3>이번 달 매장별</h3>
          {st.length ? (
            <div className="tw">
              <table>
                <tbody>
                  <tr>
                    <th>매장</th>
                    <th className="n">건수</th>
                    <th className="n">공급가</th>
                    <th className="n">원가</th>
                    <th className="n">수수료</th>
                    <th className="n">수익</th>
                    <th className="n">마진율</th>
                  </tr>
                  {st.map((v) => (
                    <tr key={v.storeId}>
                      <td>{v.name}</td>
                      <td className="n">{v.orders + v.jetteOrders}</td>
                      <td className="n">{won(v.amount + v.jetteAmount)}</td>
                      <td className="n">—</td>
                      <td className="n">{won(Math.round(((v.amount + v.jetteAmount) * fee.rate) / 100))}</td>
                      <td className="n b">—</td>
                      <td className="n">—</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <div className="empty">이번 달 발주 없음</div>
          )}
        </div>
      </div>
      <div className="card" id="logiItems" style={{ marginTop: 14 }}>
        <h3>
          품목별 매입단가 (원가) 입력 <span className="r xs mut">물류 품목 · 공급가 기준(부가세 제외)</span>
        </h3>
        <div className="row wrap" style={{ gap: 8, marginBottom: 8, background: 'var(--bg3)', borderRadius: 12, padding: '10px 12px' }}>
          <span className="sm">물류 수수료(제때)</span>
          <input
            style={{ width: 70, textAlign: 'right' }}
            inputMode="decimal"
            value={fee.rate}
            onChange={(e) => setFee({ rate: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })}
          />
          <span className="sm">
            % <span className="xs mut">· 공급가에서 빠지는 수수료. 수익 = 공급가 − 원가 − 수수료</span>
          </span>
        </div>
        <div className="row wrap" style={{ gap: 8, marginBottom: 10, background: 'var(--bg3)', borderRadius: 12, padding: '10px 12px' }}>
          <span className="sm">매입단가를 모르는 품목은 판매단가의</span>
          <input style={{ width: 70, textAlign: 'right' }} inputMode="decimal" placeholder="예: 75" onFocus={soon} readOnly />
          <span className="sm">
            % 를 원가로 추정 <span className="xs mut">(비우면 수익 계산에서 빼고 &apos;원가 미입력&apos;으로 따로 보여줘요)</span>
          </span>
        </div>
        {items.length ? (
          <div className="tw">
            <table>
              <tbody>
                <tr>
                  <th>품목</th>
                  <th>분류</th>
                  <th className="n">판매단가</th>
                  <th className="n">3개월 수량</th>
                  <th className="n">3개월 공급가</th>
                  <th className="n" style={{ minWidth: 120 }}>
                    매입단가 (원)
                  </th>
                  <th className="n">
                    개당 수익
                    <div className="xs mut" style={{ fontWeight: 500 }}>
                      수수료 뺀 후
                    </div>
                  </th>
                  <th className="n">마진율</th>
                </tr>
                {items.map((p) => {
                  const pm = p.cost != null ? Math.round(p.price * (1 - fee.rate / 100) - p.cost) : null;
                  return (
                    <tr key={p.id}>
                      <td className="sm">
                        {p.name} <span className="xs mut">{p.unit}</span>
                      </td>
                      <td className="xs mut">{p.group ?? ''}</td>
                      <td className="n">{won(p.price)}</td>
                      <td className="n mut">—</td>
                      <td className="n mut">—</td>
                      <td className="n">
                        <input
                          style={{ width: 110, textAlign: 'right' }}
                          inputMode="numeric"
                          readOnly
                          value={p.cost ?? ''}
                          placeholder="입력"
                          onFocus={() => toast('매입단가는 물류 › 품목 관리에서 넣어 주세요')}
                        />
                      </td>
                      <td className={`n ${pm != null ? (pm >= 0 ? 'grn' : 'red') : 'mut'}`}>{pm != null ? won(pm) : '—'}</td>
                      <td className="n">{pm != null && p.price ? `${((pm / p.price) * 100).toFixed(1)}%` : '—'}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <div className="empty">물류 품목이 없어요</div>
        )}
        <div className="xs mut" style={{ marginTop: 8 }}>
          매입단가는 본사가 제때(공급처)에 주는 1개당 가격(부가세 제외)이에요. 지금은 물류 › 품목 관리의 매입가를 보여 주고, 발주별 원가 · 수익 계산은 준비 중이에요. 물류
          수수료는 이 브라우저에만 저장돼요.
        </div>
      </div>
    </div>
  );
}

// ───────── 비용 (기존 acctExp · 저장 API 준비 중)

const EXP_CAT = ['인건비', '임대료', '마케팅 · 광고', '물류 운송비', '물품 매입(물류 외)', '세금 · 공과금', '수수료 · 이자', '기타'];

export function ExpTab() {
  const [ym, setYm] = useState(ymNow());
  const [cat, setCat] = useState(EXP_CAT[0]);
  return (
    <div>
      <div className="row" style={{ margin: '12px 0' }}>
        <YmNav ym={ym} setYm={setYm} title={`${ymLabel(ym)} 본사 비용`} />
        <span className="grow" />
        <b>합계 {won(0)}</b>
      </div>
      <div className="grid g2" style={{ gridTemplateColumns: '1fr 1.3fr' }}>
        <div className="card">
          <h3>비용 입력</h3>
          <div className="fg">
            <div>
              <label>항목</label>
              <select value={cat} onChange={(e) => setCat(e.target.value)}>
                {EXP_CAT.map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </div>
            <div>
              <label>금액 (원)</label>
              <input inputMode="numeric" placeholder="예: 3500000" />
            </div>
            <div>
              <label>메모</label>
              <input placeholder="예: 본사 직원 급여 3명" />
            </div>
            <button className="btn pri" onClick={soon}>
              추가
            </button>
            <button className="btn sm ghost" onClick={soon}>
              지난달 고정비 불러오기
            </button>
          </div>
        </div>
        <div className="card">
          <h3>항목별</h3>
          <div className="empty">이 달 비용 입력이 없어요. 넣으면 본사 손익의 순이익이 계산됩니다.</div>
        </div>
      </div>
    </div>
  );
}
