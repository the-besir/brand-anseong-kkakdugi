'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, TbPanel, TbStepper, TbTag, toast } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { addYm, fmt, LOGI_FEE0, logiProfit, type LogiAgg, type LogiResp, sumOf, useLocal, ymLabel, ymNow } from '../shared';
import { AcctErr, AcctSk, digits, manW, mLabel, shortMan, wonS, Won } from './acct-kit';

/* =====================================================================
 * 물류 수익 2차: "이 달 물류로 얼마 남았나, 원가를 몰라 빠진 건 얼마인가"를 먼저 보여 준다.
 *   ① 윗부분 왼쪽: 물류 수익 · 마진 · 공급가 나눔 막대(원가 · 수수료 · 수익 · 원가 미입력) · 공급가 · 원가 · 수수료 · 품목 입력
 *      윗부분 오른쪽: 6개월 막대 (누르면 그 달)
 *   ② 매장별 (그 달)   ③ 품목별 매입단가: 칸에서 바로 고치고 Enter · 칸 밖을 누르면 저장 (PATCH products/:id)
 * 계산은 옛 LogiProfTab 과 같다 (수익 = 원가를 아는 공급가 − 원가 − 수수료). 옛 화면은 이번 달만 봤고, 여기선 달을 넘길 수 있다.
 * ===================================================================== */

interface Product {
  id: string;
  name: string;
  unit: string;
  group: string | null;
  price: number;
  cost: number | null;
  active: boolean;
}
type Agg = Partial<LogiAgg>;
const pctOf = (p: number | null, b: number) => (p != null && b ? `${((p / b) * 100).toFixed(1)}%` : '—');

/** 공급가를 넷으로: 원가 · 수수료(공급가 전체) · 수익 · 원가 미입력(수수료 뺀 나머지) */
function splitOf(a: Agg | undefined, rate: number) {
  const supply = a?.supply ?? 0;
  const fee = (supply * rate) / 100;
  const pf = logiProfit(a, rate);
  const miss = (a?.missingSupply ?? 0) * (1 - rate / 100);
  return { supply, cost: a?.cost ?? 0, fee, profit: pf ?? 0, pf, miss };
}

function SupplyBar({ a, rate }: { a: Agg | undefined; rate: number }) {
  const s = splitOf(a, rate);
  if (!s.supply) return null;
  const P: [string, string, number][] = [
    ['cost', '원가', s.cost],
    ['fee', '수수료', s.fee],
    ['keep', '수익', Math.max(0, s.profit)],
    ['miss', '원가 미입력', s.miss],
  ];
  const t = sumOf(P.map((p) => p[2])) || 1;
  return (
    <div className="tb-acct-lsplit">
      <div className="tb-acct-sb is-big" role="img" aria-label={P.map(([, n, v]) => `${n} ${wonS(v)}`).join(', ')}>
        {P.map(([k, , v]) => (v > 0 ? <i key={k} className={`is-${k}`} style={{ width: `${((v / t) * 100).toFixed(2)}%` }} /> : null))}
      </div>
      <p className="tb-legend">
        {P.filter((p) => p[2] > 0).map(([k, n, v]) => (
          <span key={k}>
            <i className={`tb-sw is-${k}`} />
            {n} {Math.round((v / t) * 100)}%
          </span>
        ))}
      </p>
    </div>
  );
}

function Months6({ d, ym, rate, pick }: { d: LogiResp; ym: string; rate: number; pick: (m: string) => void }) {
  const mx = Math.max(1, ...d.months.map((m) => m.supply ?? 0));
  const live = ymNow();
  const h = (v: number) => `${((Math.max(0, v) / mx) * 100).toFixed(2)}%`;
  return (
    <>
      <div className="tb-acct-mo is-logi" role="group" aria-label="달마다 물류 공급가와 수익">
        {d.months.map((m) => {
          const s = splitOf(m, rate);
          return (
            <button
              key={m.ym}
              type="button"
              className={`tb-acct-mo-c ${m.ym === live ? 'is-live' : ''}`}
              aria-pressed={m.ym === ym}
              onClick={() => pick(m.ym)}
              aria-label={`${ymLabel(m.ym)} 공급가 ${manW(s.supply)}, 수익 ${s.pf == null ? '모름' : manW(s.pf)}`}
              title={`${ymLabel(m.ym)} · 발주 ${fmt(m.orders ?? 0)}건 · 공급가 ${manW(s.supply)} · 원가 ${manW(s.cost)} · 수수료 ${manW(Math.round(((m.knownSupply ?? 0) * rate) / 100))} · 수익 ${s.pf == null ? '모름' : manW(s.pf)}${m.missingSupply ? ` · 원가 미입력 ${manW(m.missingSupply)}` : ''}`}
            >
              <span className="v">{s.pf == null ? '' : shortMan(s.pf / 1e4)}</span>
              <span className="p">
                {s.miss > 0 ? <i className="ms" style={{ height: h(s.miss) }} /> : null}
                {s.cost + s.fee > 0 ? <i className="c" style={{ height: h(s.cost + s.fee) }} /> : null}
                {s.profit > 0 ? <i className="k" style={{ height: h(s.profit) }} /> : null}
              </span>
              <span className="m">
                {mLabel(m.ym)}
                {m.ym === live ? <em>진행 중</em> : null}
              </span>
              <span className="d">{pctOf(s.pf, m.knownSupply ?? 0)}</span>
            </button>
          );
        })}
      </div>
      <p className="tb-legend">
        <span>
          <i className="tb-sw tb-acct-sw-k" />
          수익
        </span>
        <span>
          <i className="tb-sw tb-acct-sw-c" />
          원가 · 수수료
        </span>
        <span>
          <i className="tb-sw tb-acct-sw-ms" />
          원가 미입력
        </span>
        <span>막대 위 = 수익 · 아래 % = 마진</span>
      </p>
    </>
  );
}

export function LogiProfN() {
  const cur = ymNow();
  const [ym, setYm] = useState(cur);
  const [end, setEnd] = useState(cur);
  /** dw: 6개월 창 (막대), d: 고른 달 (매장별 · 품목 3개월) */
  const [dw, setDw] = useState<LogiResp | null>(null);
  // ym = 이 데이터가 어느 달인지 (달을 넘기는 동안 옛 달 숫자에 새 달 이름이 붙지 않게)
  const [d, setD] = useState<(LogiResp & { ym: string }) | null>(null);
  const seq = useRef(0);
  const [err, setErr] = useState('');
  const [products, setProducts] = useState<Product[] | null>(null);
  const [fee, setFee] = useLocal('logiFee', LOGI_FEE0);
  const [costIn, setCostIn] = useState<Record<string, string>>({});
  const [again, setAgain] = useState(0);
  const [tbl, setTbl] = useState(false);
  const items = useRef<HTMLDivElement>(null);
  // 6개월 창: 고른 달이 창 안이면 그대로 (막대를 눌러도 막대가 밀리지 않게)
  const win = useMemo(() => Array.from({ length: 6 }, (_, i) => addYm(end, i - 5)), [end]);
  const pick = (m: string) => {
    const x = m > cur ? cur : m;
    setYm(x);
    if (x > end) setEnd(x);
    else if (x < win[0]) setEnd(addYm(x, 5));
  };
  const est = fee.est ? `&est=${fee.est}` : '';
  const load = () => {
    const q = ym;
    const n = ++seq.current;
    return Promise.all([api<LogiResp>(`acct/logi?from=${win[0]}&to=${win[5]}${est}`), api<LogiResp>(`acct/logi?from=${q}&to=${q}${est}`)])
      .then(([w, r]) => {
        if (n !== seq.current) return; // 늦게 온 옛 요청은 버린다
        setDw(w);
        setD({ ...r, ym: q });
        setErr('');
      })
      .catch((e: Error) => n === seq.current && setErr(e.message));
  };
  useEffect(() => {
    void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [win, ym, est, again]);
  useEffect(() => {
    api<Product[]>('products')
      .then(setProducts)
      .catch(() => setProducts([]));
  }, []);

  const saveCost = async (p: Product) => {
    const raw = digits(costIn[p.id] ?? '');
    const cost = raw === '' ? null : Number(raw);
    if (cost === p.cost) return;
    try {
      await api(`products/${p.id}`, { method: 'PATCH', body: { cost } });
      setProducts((L) => (L ?? []).map((x) => (x.id === p.id ? { ...x, cost } : x)));
      setCostIn((c) => {
        const n = { ...c };
        delete n[p.id];
        return n;
      });
      toast(`${p.name} 매입단가를 저장했어요`);
      void load();
    } catch (e) {
      toast((e as Error).message);
    }
  };

  const ctl = (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" nextOff={ym >= cur} onPrev={() => pick(addYm(ym, -1))} onNext={() => ym < cur && pick(addYm(ym, 1))}>
        {ymLabel(ym)}
      </TbStepper>
      {ym !== cur ? (
        <button type="button" className="tb-btn" onClick={() => pick(cur)}>
          이번 달
        </button>
      ) : null}
    </div>
  );
  if (err && (!d || !dw))
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctErr what="물류 수익" msg={err} retry={() => setAgain((x) => x + 1)} />
      </div>
    );
  if (!d || !dw)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctSk label="물류 수익을 불러오는 중" />
      </div>
    );

  const sym = d.ym;
  const busy = sym !== ym;
  const m = d.months.find((x) => x.ym === sym);
  const s = splitOf(m, fee.rate);
  const live = sym === cur;
  const act = (products ?? []).filter((p) => p.active);
  const nSet = act.filter((p) => p.cost != null).length;
  const sorted = [...act].sort((a, b) => Number(a.cost != null) - Number(b.cost != null) || (d.items[b.id]?.supply ?? 0) - (d.items[a.id]?.supply ?? 0));
  const st = [...d.stores].sort((a, b) => b.supply - a.supply);
  const stMax = Math.max(1, ...st.map((x) => x.supply));
  const toItems = () => items.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  return (
    <div className={`tb-stack tb-acct-n ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
      {ctl}
      <TbPanel className="tb-hero tb-acct-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">
            {mLabel(sym)} 물류 수익
            {live ? <TbTag tone="accent">진행 중</TbTag> : null}
          </p>
          <p className={`tb-hero-v ${s.pf != null && s.pf < 0 ? 'tb-acct-loss' : ''}`}>{s.pf == null ? '—' : <Won v={s.pf / 1e4} />}</p>
          <p className="tb-hero-d">
            <span>
              {s.supply ? `마진 ${pctOf(s.pf, m?.knownSupply ?? 0)} · 공급가에서 원가와 수수료 ${fee.rate}%를 뺐어요` : '이 달은 발주가 없어요'}
            </span>
          </p>
          <SupplyBar a={m} rate={fee.rate} />
          <dl className="tb-kv">
            <div>
              <dt>공급가</dt>
              <dd>
                <span>{fmt(m?.orders ?? 0)}건</span>
                {manW(s.supply)}
              </dd>
            </div>
            <div>
              <dt>원가</dt>
              <dd>
                <span>{m?.estimated ? `추정 ${m.estimated}품목` : '매입단가 기준'}</span>
                {manW(s.cost)}
              </dd>
            </div>
            <div>
              <dt>제때 수수료</dt>
              <dd>
                <span>{fee.rate}%</span>
                {manW(s.fee)}
              </dd>
            </div>
            <div>
              <dt>매입단가 넣은 품목</dt>
              <dd>
                <button type="button" className="tb-acct-kvb" onClick={toItems}>
                  {m?.missingSupply ? <span className="tb-acct-warn">미입력 {manW(m.missingSupply)}</span> : null}
                  {products ? `${nSet} / ${act.length}` : '—'}
                  <Icon name="chevR" size={16} />
                </button>
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>달마다 물류 수익</h2>
            <p>막대 = 공급가 · 진한 부분 = 수익 · 누르면 그 달로</p>
          </header>
          <Months6 d={dw} ym={ym} rate={fee.rate} pick={pick} />
        </div>
      </TbPanel>
      <TbPanel title="매장별 물류" note={`${ymLabel(sym)} · 공급가 많은 순`}>
        {st.length ? (
          <ul className="tb-acct-ls">
            {st.map((v) => {
              const pf = logiProfit(v, fee.rate);
              return (
                <li key={v.storeId}>
                  <span className="n">{storeShort(v.name)}</span>
                  <span className="tb-acct-ls-b" role="img" aria-label={`공급가 ${manW(v.supply)}, 수익 ${pf == null ? '모름' : manW(pf)}`}>
                    <i style={{ width: `${((v.supply / stMax) * 100).toFixed(2)}%` }}>{pf != null && pf > 0 ? <b style={{ width: `${((pf / v.supply) * 100).toFixed(2)}%` }} /> : null}</i>
                  </span>
                  <span className="o">{fmt(v.orders)}건</span>
                  <span className="v">{manW(v.supply)}</span>
                  <span className={`k ${pf != null && pf < 0 ? 'tb-down' : ''}`}>
                    {pf == null ? '—' : manW(pf)}
                    <em>{pctOf(pf, v.knownSupply)}</em>
                  </span>
                  {v.missingSupply ? <span className="x tb-acct-warn">원가 미입력 {manW(v.missingSupply)}</span> : <span className="x" />}
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="tb-empty">{live ? '이번 달 발주가 아직 없어요' : '이 달 발주가 없어요'}</p>
        )}
        {st.length ? (
          <p className="tb-legend">
            <span>
              <i className="tb-sw tb-acct-sw-c" />
              공급가
            </span>
            <span>
              <i className="tb-sw tb-acct-sw-k" />그 중 수익
            </span>
          </p>
        ) : null}
        {st.length && tbl ? (
          <div className="tb-tw tb-acct-lst">
            <table className="tb-table">
              <thead>
                <tr>
                  <th className="l">매장</th>
                  <th>건수</th>
                  <th>공급가</th>
                  <th>원가</th>
                  <th>수수료 {fee.rate}%</th>
                  <th>수익</th>
                  <th>마진율</th>
                </tr>
              </thead>
              <tbody>
                {st.map((v) => {
                  const pf = logiProfit(v, fee.rate);
                  return (
                    <tr key={v.storeId}>
                      <td className="l">{storeShort(v.name)}</td>
                      <td>{fmt(v.orders)}</td>
                      <td>{wonS(v.supply)}</td>
                      <td>
                        {wonS(v.cost)}
                        {v.missingSupply ? <em className="tb-acct-warn">미입력 {wonS(v.missingSupply)}</em> : null}
                      </td>
                      <td>{wonS(Math.round((v.knownSupply * fee.rate) / 100))}</td>
                      <td className={pf != null && pf < 0 ? 'tb-down' : ''}>{pf == null ? '—' : wonS(pf)}</td>
                      <td>{pctOf(pf, v.knownSupply)}</td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : null}
        {st.length ? (
          <button type="button" className={`tb-more ${tbl ? 'is-open' : ''}`} aria-expanded={tbl} onClick={() => setTbl((x) => !x)}>
            {tbl ? '표 접기' : '원 단위 표로 보기 (원가 · 수수료 포함)'}
            <Icon name="chevD" size={16} />
          </button>
        ) : null}
      </TbPanel>
      <div ref={items} className="tb-acct-anchor">
        <TbPanel title="품목별 매입단가 (원가)" note="물류 품목 · 공급가 기준(부가세 제외) · 칸에 넣고 Enter">
          <div className="tb-acct-set">
            <label className="tb-acct-f is-row">
              <span>물류 수수료 (제때)</span>
              <span className="f">
                <input className="tb-in" inputMode="decimal" value={fee.rate} onChange={(e) => setFee({ ...fee, rate: Number(e.target.value.replace(/[^\d.]/g, '')) || 0 })} />
                <em>%</em>
              </span>
              <span className="h">공급가에서 빠지는 수수료. 수익 = 공급가 − 원가 − 수수료</span>
            </label>
            <label className="tb-acct-f is-row">
              <span>모르는 품목 원가 추정</span>
              <span className="f">
                <input
                  className="tb-in"
                  inputMode="decimal"
                  placeholder="예: 75"
                  value={fee.est ?? ''}
                  onChange={(e) => {
                    const v = Number(digits(e.target.value));
                    setFee({ ...fee, est: v >= 1 && v <= 100 ? v : null });
                  }}
                />
                <em>%</em>
              </span>
              <span className="h">판매단가의 몇 %를 원가로 볼까요. 비우면 수익에서 빼고 &apos;원가 미입력&apos;으로 따로 보여 줘요</span>
            </label>
          </div>
          {products == null ? (
            <p className="tb-empty">품목을 불러오는 중이에요</p>
          ) : act.length ? (
            <div className="tb-tw">
              <table className="tb-table tb-acct-itb">
                <thead>
                  <tr>
                    <th className="l">품목</th>
                    <th className="l is-o2">분류</th>
                    <th>판매단가</th>
                    <th className="is-o2">3개월 수량</th>
                    <th className="is-o1">3개월 공급가</th>
                    <th>매입단가 (원)</th>
                    <th>개당 수익</th>
                    <th>마진율</th>
                  </tr>
                </thead>
                <tbody>
                  {sorted.map((p) => {
                    const pm = p.cost != null ? Math.round(p.price * (1 - fee.rate / 100) - p.cost) : null;
                    const it = d.items[p.id];
                    return (
                      <tr key={p.id} className={p.cost == null ? 'is-need' : ''}>
                        <td className="l">
                          {p.name} <em>{p.unit}</em>
                          {p.cost == null ? <span className="tb-lv is-warn">입력 필요</span> : null}
                        </td>
                        <td className="l tb-acct-off is-o2">{p.group ?? ''}</td>
                        <td>{wonS(p.price)}</td>
                        <td className="tb-acct-off is-o2">{it ? fmt(it.qty) : '—'}</td>
                        <td className="tb-acct-off is-o1">{it ? wonS(it.supply) : '—'}</td>
                        <td>
                          <input
                            className="tb-in tb-acct-cell is-w"
                            inputMode="numeric"
                            aria-label={`${p.name} 매입단가 (원)`}
                            value={costIn[p.id] ?? (p.cost == null ? '' : fmt(p.cost))}
                            placeholder="입력"
                            onChange={(e) => setCostIn((c) => ({ ...c, [p.id]: e.target.value }))}
                            onBlur={() => costIn[p.id] !== undefined && void saveCost(p)}
                            onKeyDown={(e) => e.key === 'Enter' && (e.target as HTMLInputElement).blur()}
                          />
                        </td>
                        <td className={pm != null ? (pm >= 0 ? 'tb-up' : 'tb-down') : 'tb-acct-off'}>{pm != null ? wonS(pm) : '—'}</td>
                        <td>{pm != null && p.price ? `${((pm / p.price) * 100).toFixed(1)}%` : '—'}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="tb-empty">물류 품목이 없어요</p>
          )}
          <p className="tb-foot">
            매입단가는 본사가 제때(공급처)에 주는 1개당 가격(부가세 제외)이에요. 여기서 넣으면 물류 › 품목 관리의 매입가도 같이 바뀌어요. 발주 품목 이름이 품목 관리와 다르면(제때 기록) 원가를 못 찾아 &apos;미입력&apos;으로 남아요.
          </p>
        </TbPanel>
      </div>
      <p className="tb-foot">
        물류 수익 = 원가를 아는 품목의 공급가 − 원가 − 제때 수수료. 원가를 모르는 품목은 수익에서 빼고 &apos;원가 미입력&apos;으로 따로 보여 줘요. 3개월 수량 · 공급가는 고른 달까지 3개월이에요.
      </p>
    </div>
  );
}
