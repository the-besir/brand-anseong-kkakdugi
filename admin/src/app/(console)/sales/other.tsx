'use client';

import { useEffect, useState } from 'react';
import { PasswordInput, Select, toast, SkChart, SkKpis, SkWrap } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { ymNow, type SalesData, type SetSub, type StoreLite, type Sub } from './sales-data';
import { K, TypeTag } from './ui';

/* ===== 고객 분석 (기존 salesCust · v12.27). 서버 sales/customers: 네이버 방문자 리뷰의 몇 번째 방문 · 동행 · 목적 · 예약 · 대기, POS 일매출 영수증 단가 ===== */
const CU_W: [string, string, string][] = [['연인', '연인 · 배우자', '#ef4a2f'], ['친구', '친구', '#2f6bed'], ['동료', '지인 · 동료', '#109a5b'], ['가족', '가족', '#d99a00'], ['혼자', '혼자', '#7a4ce0']];
const VL = ['1회', '2회', '3회', '4회', '5회+'], VCL = ['#c9ced6', '#9fb7f5', '#2f6bed', '#109a5b', '#ef4a2f'];

interface CustRow { storeId: string; ym: string; vc: number | null; comp: string[]; purp: string[]; res: 'yes' | 'no' | null; wait: 'now' | 'short' | 'long' | null }
interface CustData {
  from: string;
  months: number;
  stores: { id: string; name: string }[];
  missing: number;
  rows: CustRow[];
  tickets: { storeId: string; ym: string; total: number; orders: number }[];
  /** POS 영수증 집계 (매장 · 달) */
  receipts?: { storeId: string; ym: string; n: number; amount: number; b: number[]; c: Record<string, number> | null }[];
}
const CU_B: [string, string, string][] = [['~3만', '3만 원 미만', '#9fb7f5'], ['3~6만', '3~6만 원', '#2f6bed'], ['6~10만', '6~10만 원', '#109a5b'], ['10만+', '10만 원 이상', '#ef4a2f']];
const CU_C: [string, string, string][] = [['신용', '신용카드', '#2f6bed'], ['체크', '체크카드', '#109a5b'], ['법인', '법인 · 기업카드', '#d99a00'], ['간편', '간편결제', '#7a4ce0'], ['미확인', '확인 안 됨(직접 입력)', '#a3a9b3']];

function cuYms(n: number) {
  const out: string[] = [];
  let [y, m] = ymNow().split('-').map(Number);
  for (let i = 0; i < n; i++) {
    out.unshift(y + '-' + String(m).padStart(2, '0'));
    m--;
    if (!m) { m = 12; y--; }
  }
  return out;
}
function CuLegend({ defs }: { defs: [string, string, string][] }) {
  return (
    <div className="row wrap xs mut" style={{ gap: 12, marginTop: 8 }}>
      {defs.map((d) => (
        <span key={d[0]}>
          <i style={{ display: 'inline-block', width: 9, height: 9, borderRadius: 2, background: d[2], marginRight: 4 }}></i>
          {d[1]}
        </span>
      ))}
    </div>
  );
}
/** 가로 누적 막대 (각 칸 비율 · 색) */
function Stack({ parts }: { parts: { k: string; v: number; c: string; l: string }[] }) {
  const t = parts.reduce((a, p) => a + p.v, 0);
  if (!t) return <div className="empty">데이터 없음</div>;
  return (
    <div style={{ display: 'flex', height: 26, borderRadius: 6, overflow: 'hidden', marginTop: 6 }}>
      {parts.filter((p) => p.v).map((p) => (
        <div key={p.k} title={`${p.l} ${p.v}건 · ${pc(p.v, t)}%`} style={{ width: (p.v / t) * 100 + '%', background: p.c, color: '#fff', fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', overflow: 'hidden', whiteSpace: 'nowrap' }}>
          {p.v / t >= 0.08 ? pc(p.v, t) + '%' : ''}
        </div>
      ))}
    </div>
  );
}
const pc = (a: number, b: number) => (b ? Math.round((a / b) * 100) : 0);
const bucket = (vc: number) => Math.min(vc, 5) - 1;
const won = (v: number) => Math.round(v).toLocaleString('ko-KR') + '원';

export function SalesCust({ sub, set }: { sub: Sub; set: SetSub }) {
  const N = Number(sub.cuN || 12);
  const yms = cuYms(N);
  const cs = (sub.cuSt as string) || '';
  const vm = (sub.cuVm as string) || '';
  const [d, setD] = useState<CustData | null>(null);
  const [err, setErr] = useState('');
  const [busy, setBusy] = useState(false);
  useEffect(() => {
    setD(null);
    setErr('');
    api<CustData>(`sales/customers?months=${N}`)
      .then(setD)
      .catch((e: Error) => setErr(e.message));
  }, [N]);
  const refresh = async () => {
    setBusy(true);
    try {
      const r = await api<{ queued?: number; status?: string; reason?: string }>('sales/customers/refresh', { method: 'POST' });
      toast(r.queued != null ? `맥미니에 ${r.queued}개 매장 리뷰 다시 읽기를 맡겼어요. 몇 분 뒤 새로고침해 주세요` : `지금은 못 맡겼어요 (${r.reason ?? r.status})`);
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  const inYms = new Set(yms);
  const R = (d?.rows ?? []).filter((r) => inYms.has(r.ym) && (!cs || r.storeId === cs));
  const V = R.filter((r) => r.vc != null) as (CustRow & { vc: number })[];
  const revisit = V.filter((r) => r.vc >= 2).length, loyal = V.filter((r) => r.vc >= 3).length;
  const compN = (L: CustRow[]) => CU_W.map(([k]) => L.filter((r) => r.comp.includes(k)).length);
  const cN = compN(R), cTot = cN.reduce((a, v) => a + v, 0);
  const topC = cTot ? CU_W[cN.indexOf(Math.max(...cN))] : null;
  const T = (d?.tickets ?? []).filter((t) => inYms.has(t.ym) && (!cs || t.storeId === cs));
  const tTot = T.reduce((a, t) => a + t.total, 0), tOrd = T.reduce((a, t) => a + t.orders, 0);
  // 방문 횟수 분포 (달 고르기)
  const VM = vm ? V.filter((r) => r.ym === vm) : V;
  const dist = VL.map((_, i) => VM.filter((r) => bucket(r.vc) === i).length);
  // 목적 · 예약 · 대기
  const tagged = R.filter((r) => r.comp.length || r.purp.length || r.res || r.wait);
  const purp = new Map<string, number>();
  for (const r of tagged) for (const p of new Set(r.purp)) purp.set(p, (purp.get(p) ?? 0) + 1);
  const purpTop = [...purp].sort((a, b) => b[1] - a[1]).slice(0, 6);
  const resL = R.filter((r) => r.res), waitL = R.filter((r) => r.wait);
  const name = (id: string) => d?.stores.find((s) => s.id === id)?.name ?? '(매장)';
  const lastYm = yms[yms.length - 1];

  const thead = (first: string) => (
    <tr>
      <th>{first}</th>
      <th className="n">리뷰</th>
      {VL.map((l) => <th key={l} className="n">{l}</th>)}
      <th className="n">평균</th>
      <th></th>
    </tr>
  );
  const distRow = (label: string, L: (CustRow & { vc: number })[]) => {
    const b = VL.map((_, i) => L.filter((r) => bucket(r.vc) === i).length);
    const avg = L.length ? L.reduce((a, r) => a + r.vc, 0) / L.length : 0;
    return (
      <tr key={label}>
        <td>{label}</td>
        <td className="n">{L.length}</td>
        {b.map((v, i) => <td key={i} className="n">{L.length ? pc(v, L.length) + '%' : '—'}</td>)}
        <td className="n">{L.length ? avg.toFixed(1) + '번째' : '—'}</td>
        <td style={{ width: 120 }}>{L.length ? <Stack parts={b.map((v, i) => ({ k: VL[i], v, c: VCL[i], l: VL[i] }))} /> : null}</td>
      </tr>
    );
  };

  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>
          고객 분석{' '}
          <span className="r">
            <div className="seg">
              {([[3, '3개월'], [6, '6개월'], [12, '12개월'], [24, '24개월']] as const).map(([v, l]) => (
                <button key={v} className={N === v ? 'on' : ''} onClick={() => set({ cuN: v })}>{l}</button>
              ))}
            </div>
          </span>
        </h3>
        <div className="sm mut">네이버 방문자 리뷰(몇 번째 방문인지, 누구와, 왜 왔는지)와 POS 일매출(매출 ÷ 주문 수)로 손님을 나눠 봤어요. 성별 · 연령은 POS에 입력되지 않아 리뷰 동행 · 목적으로 짐작해요.</div>
        <div className="seg seg-scroll" style={{ margin: '10px 0 4px' }}>
          <button className={cs === '' ? 'on' : ''} onClick={() => set({ cuSt: '' })}>전체</button>
          {(d?.stores ?? []).filter((s) => d?.rows.some((r) => r.storeId === s.id)).map((s) => (
            <button key={s.id} className={cs === s.id ? 'on' : ''} onClick={() => set({ cuSt: s.id })}>{s.name}</button>
          ))}
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>
          기간: {yms[0].replace('-', '.')} ~ {lastYm.replace('-', '.')} · 이번 달은 진행 중 · 리뷰 {R.length}건 중 방문 정보 {V.length}건
          {d && d.missing ? (
            <>
              {' '}· 방문 정보가 없는 리뷰 {d.missing}건{' '}
              <button className="btn sm ghost" disabled={busy} onClick={() => void refresh()}>네이버에서 다시 읽기</button>
            </>
          ) : null}
        </div>
      </div>
      {err ? <div className="card red sm" style={{ marginBottom: 14 }}>{err}</div> : null}
      {!d && !err ? (
        <SkWrap label="고객 분석을 불러오는 중" className="sk-page">
          <SkKpis n={4} />
          <div className="grid sk-g2">
            <SkChart h={180} bars={10} />
            <SkChart h={180} bars={10} />
          </div>
        </SkWrap>
      ) : (
      <>
      <div className="grid g4" style={{ marginBottom: 14 }}>
        <K l="재방문 손님 비율" v={pc(revisit, V.length) + '%'} s={`리뷰 ${V.length}건 중 2번째 이상 방문`} />
        <K l="단골(3번 이상)" v={pc(loyal, V.length) + '%'} s="3번째 이상 방문 리뷰" />
        <K l="가장 많은 동행" v={topC ? topC[1] : '—'} s={topC ? `동행 응답 ${cTot}개 중 ${pc(Math.max(...cN), cTot)}%` : ''} />
        <K l="평균 영수증 단가" v={tOrd ? won(tTot / tOrd) : '—'} s={tOrd ? `POS 주문 ${tOrd.toLocaleString('ko-KR')}건 기준` : 'POS 주문 수가 있는 매장만'} />
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>재방문 비율 <span className="r xs mut">네이버 방문자 리뷰 기준 · 2번째 이상 방문</span></h3>
        {V.length ? <Stack parts={[{ k: 'new', v: V.length - revisit, c: '#c9ced6', l: '처음 방문' }, { k: 're', v: revisit, c: '#2f6bed', l: '재방문' }]} /> : <div className="empty">리뷰 데이터가 없어요</div>}
        <div className="sm b" style={{ marginTop: 16 }}>월별 재방문 비율 추이</div>
        <div style={{ display: 'flex', gap: 4, alignItems: 'flex-end', height: 150, paddingTop: 18 }}>
          {yms.map((ym) => {
            const L = V.filter((r) => r.ym === ym), p = pc(L.filter((r) => r.vc >= 2).length, L.length);
            return (
              <div key={ym} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%', minWidth: 0 }} title={`${ym} 리뷰 ${L.length}건 · 재방문 ${p}%`}>
                <div className="xs b">{L.length ? p + '%' : ''}</div>
                <div style={{ width: '70%', maxWidth: 34, height: L.length ? Math.max(p, 2) + '%' : 0, background: L.length >= 10 ? '#2f6bed' : 'var(--bg3)', borderRadius: '4px 4px 0 0' }}></div>
                <div className="xs mut" style={{ marginTop: 4, whiteSpace: 'nowrap' }}>{Number(ym.slice(5))}월</div>
                <div className="xs mut" style={{ whiteSpace: 'nowrap', fontSize: 10 }}>{L.length}건</div>
              </div>
            );
          })}
        </div>
        <div className="xs mut" style={{ marginTop: 6 }}>막대 아래 숫자는 그 달 리뷰 수예요. 10건 미만인 달은 회색 막대로 표시했어요(표본이 적어 들쭉날쭉해요).</div>
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>방문 횟수 분포 <span className="r xs mut">리뷰에 찍힌 &apos;몇 번째 방문&apos; 기준</span></h3>
        <div className="seg" style={{ flexWrap: 'wrap', margin: '4px 0 10px' }}>
          {[['', '선택 기간 전체'], ...cuYms(7).reverse().map((ym) => [ym, Number(ym.slice(5)) + '월' + (ym === ymNow() ? '(진행 중)' : '')])].map(([v, l]) => (
            <button key={v || '__'} className={vm === v ? 'on' : ''} onClick={() => set({ cuVm: v })}>{l}</button>
          ))}
        </div>
        {VM.length ? <Stack parts={dist.map((v, i) => ({ k: VL[i], v, c: VCL[i], l: VL[i] }))} /> : <div className="empty">이 기간 리뷰가 없어요</div>}
        <CuLegend defs={VL.map((l, i) => [l, l, VCL[i]])} />
        <div className="sm b" style={{ marginTop: 18 }}>동행 유형별 방문 횟수</div>
        <div className="tw"><table><tbody>
          {thead('누구와')}
          {CU_W.map(([k, l]) => distRow(l, VM.filter((r) => r.comp.includes(k))))}
          {distRow('전체', VM)}
        </tbody></table></div>
        <div className="xs mut" style={{ marginTop: 6 }}>네이버 리뷰는 작성할 때 그 매장에 몇 번째 왔는지가 함께 기록돼요. 예를 들어 &apos;3회&apos;는 그달에 3번 왔다는 뜻이 아니라, 그 리뷰가 그 손님의 3번째 방문이었다는 뜻이에요. 평균은 리뷰를 쓴 손님이 평균 몇 번째 방문이었는지예요. 카드번호가 가려져 있어 한 달 안의 정확한 방문 횟수는 POS로 셀 수 없어요.</div>
      </div>
      <div className="grid g2" style={{ gap: 14, alignItems: 'start' }}>
        <div className="card" style={{ marginBottom: 14 }}>
          <h3>누구와 왔나요 <span className="r xs mut">리뷰의 동행 키워드 · 응답 {cTot}개</span></h3>
          <Stack parts={CU_W.map(([k, l, c], i) => ({ k, v: cN[i], c, l }))} />
          <CuLegend defs={CU_W} />
          <div className="xs mut" style={{ marginTop: 6 }}>가족 = 가족모임 · 부모님 · 아이 · 친척. 한 리뷰에 여러 개를 고를 수 있어 전체 응답 수 대비 비율로 계산했어요. 연인 비율이 높으면 20~30대 커플 손님이, 가족 · 아이가 높으면 30~40대 가족 손님이 많다고 볼 수 있어요.</div>
        </div>
        <div className="card" style={{ marginBottom: 14 }}>
          <h3>방문 목적 TOP <span className="r xs mut">리뷰 {tagged.length}건 중 고른 비율</span></h3>
          {purpTop.length ? (
            <div className="col" style={{ gap: 6 }}>
              {purpTop.map(([p, v]) => (
                <div key={p} className="row sm" style={{ gap: 8 }}>
                  <span style={{ width: 70 }}>{p}</span>
                  <div style={{ flex: 1, background: 'var(--bg3)', borderRadius: 4, height: 10 }}>
                    <div style={{ width: pc(v, tagged.length) + '%', background: '#2f6bed', height: '100%', borderRadius: 4 }}></div>
                  </div>
                  <b style={{ width: 40, textAlign: 'right' }}>{pc(v, tagged.length)}%</b>
                </div>
              ))}
            </div>
          ) : <div className="empty">데이터 없음</div>}
          <div className="row wrap sm" style={{ gap: 16, marginTop: 12 }}>
            <span>예약 후 방문 <b>{pc(resL.filter((r) => r.res === 'yes').length, resL.length)}%</b></span>
            <span>바로 입장 <b>{pc(waitL.filter((r) => r.wait === 'now').length, waitL.length)}%</b></span>
            <span>10분 이상 대기 <b>{pc(waitL.filter((r) => r.wait === 'long').length, waitL.length)}%</b></span>
          </div>
        </div>
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>평균 영수증 단가 <span className="r xs mut">POS 일매출 · 매출 ÷ 주문 수</span></h3>
        {(() => {
          const by = new Map<string, { t: number; o: number; lt: number; lo: number }>();
          for (const t of T) {
            const x = by.get(t.storeId) ?? { t: 0, o: 0, lt: 0, lo: 0 };
            x.t += t.total;
            x.o += t.orders;
            if (t.ym === lastYm) { x.lt += t.total; x.lo += t.orders; }
            by.set(t.storeId, x);
          }
          const L = [...by].sort((a, b) => b[1].t / b[1].o - a[1].t / a[1].o);
          return L.length ? (
            <div className="tw"><table><tbody>
              <tr><th>매장</th><th className="n">기간 평균</th><th className="n">이번 달</th><th className="n">주문 수</th></tr>
              {L.map(([id, x]) => (
                <tr key={id}>
                  <td>{name(id)}</td>
                  <td className="n b">{won(x.t / x.o)}</td>
                  <td className="n">{x.lo ? won(x.lt / x.lo) : '—'}</td>
                  <td className="n">{x.o.toLocaleString('ko-KR')}</td>
                </tr>
              ))}
            </tbody></table></div>
          ) : <div className="empty">POS 주문 수가 들어온 매장이 없어요</div>;
        })()}
        <div className="xs mut" style={{ marginTop: 6 }}>주문 1건 = 한 테이블 결제로 봤어요. 3~6만 원은 보통 2인, 6만 원 이상은 3~4인 이상 테이블이에요.</div>
      </div>
      {(() => {
        // 영수증 단가 분포 · 결제 카드 유형 (POS 영수증 · 카드 승인 내역, 맥미니 수집기가 매일 모은다)
        const RC = (d?.receipts ?? []).filter((r) => inYms.has(r.ym) && (!cs || r.storeId === cs));
        const by = new Map<string, { n: number; amt: number; b: number[]; c: Record<string, number> | null }>();
        const add = (k: string, r: (typeof RC)[number]) => {
          const x = by.get(k) ?? { n: 0, amt: 0, b: [0, 0, 0, 0], c: null };
          x.n += r.n;
          x.amt += r.amount;
          r.b.forEach((v, i) => (x.b[i] += v));
          if (r.c) {
            x.c ??= {};
            for (const [t, v] of Object.entries(r.c)) x.c[t] = (x.c[t] ?? 0) + v;
          }
          by.set(k, x);
        };
        for (const r of RC) {
          add('', r);
          add(r.storeId, r);
        }
        const ids = [...by.keys()].filter((k) => k).sort((a, b) => (by.get(b)!.n - by.get(a)!.n));
        const avg = (x: { n: number; amt: number }) => (x.n ? (Math.round(x.amt / x.n / 1000) / 10).toLocaleString('ko-KR') + '만 원' : '—');
        const cardIds = ids.filter((k) => by.get(k)!.c);
        return (
          <>
            <div className="card" style={{ marginBottom: 14 }}>
              <h3>영수증 단가 분포 <span className="r xs mut">POS 영수증 1장 = 한 테이블 결제</span></h3>
              {by.get('') ? (
                ['', ...ids].map((k) => {
                  const x = by.get(k)!;
                  return (
                    <div key={k || 'all'} style={{ margin: '10px 0' }}>
                      <div className="row xs" style={{ marginBottom: 4 }}>
                        <b>{k ? name(k) : '전체'}</b>
                        <span className="grow"></span>
                        <span className="mut">평균 <b style={{ color: 'var(--fg)' }}>{avg(x)}</b> · 영수증 {x.n.toLocaleString('ko-KR')}장</span>
                      </div>
                      <Stack parts={CU_B.map(([key, l, c], i) => ({ k: key, v: x.b[i] ?? 0, c, l }))} />
                    </div>
                  );
                })
              ) : (
                <div className="empty">아직 영수증 데이터가 없어요. 맥미니 수집기가 매일 모으고, 지난 1년치는 &apos;POS 영수증 채우기&apos; 루틴이 채워요.</div>
              )}
              <CuLegend defs={CU_B} />
              <div className="xs mut" style={{ marginTop: 6 }}>반품 · 0원 영수증은 뺐어요. 3~6만 원은 보통 2인, 6만 원 이상은 3~4인 이상 테이블이에요.</div>
            </div>
            <div className="card" style={{ marginBottom: 14 }}>
              <h3>결제 카드 유형 <span className="r xs mut">키움포스 매장 · 승인 건수 기준</span></h3>
              {cardIds.length ? (
                cardIds.map((k) => {
                  const c = by.get(k)!.c!;
                  const tot = CU_C.reduce((a, [t]) => a + (c[t] ?? 0), 0);
                  return (
                    <div key={k} style={{ margin: '10px 0' }}>
                      <div className="row xs" style={{ marginBottom: 4 }}>
                        <b>{name(k)}</b>
                        <span className="grow"></span>
                        <span className="mut">{tot.toLocaleString('ko-KR')}건 · 법인카드 {pc(c['법인'] ?? 0, tot)}%</span>
                      </div>
                      <Stack parts={CU_C.map(([t, l, col]) => ({ k: t, v: c[t] ?? 0, c: col, l }))} />
                    </div>
                  );
                })
              ) : (
                <div className="empty">아직 카드 승인 데이터가 없어요</div>
              )}
              <CuLegend defs={CU_C} />
              <div className="xs mut" style={{ marginTop: 6 }}>카드사 이름으로 나눴어요(예: 카카오뱅크체크 → 체크, 신한카드 - 법인 → 법인, 토스페이 → 간편). 카드번호는 받지 않아요. 오케이포스는 영수증 화면에 결제 수단이 없어 단가 분포만 있어요.</div>
            </div>
          </>
        );
      })()}
      </>
      )}
    </>
  );
}

/* ===== POS 연동 (기존 salesPos) ===== */
export function SalesPos({ data, go }: { data: SalesData; go: (tab: string) => void }) {
  const stores = (data.stores || []).filter((s) => s.status !== 'CLOSED');
  return (
    <>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>키움포스 <span className="tag grn r">연결됨 · 매일 오전 6시 + 실시간</span></h3>
        <div className="sm">경기광주점(POS상 역동점) · 구리갈매점 · 진사리점 · 박달점 4곳의 일매출, 월매출, 메뉴별 판매를 Aside가 키움포스 관리자 사이트에서 매일 오전 6시에 가져와 구글 시트(대표AI_일매출 · 매장 월 매출 현황 · 메뉴판매_데이터)에 넣습니다. 오늘 매출(결제 완료 · 지금 주문 중인 테이블 · 많이 팔린 메뉴)은 오전 10시부터 10분마다 실시간 카드에 반영돼요. 로그인 정보는 이 맥에만 있고 서버에는 저장하지 않아요.</div>
        <div className="row" style={{ marginTop: 8, gap: 6 }}>
          <a className="btn sm" href="https://m.kiwoompaypos.co.kr/login?ReturnUrl=%2fmain" target="_blank" rel="noreferrer">키움포스 관리자</a>
          <button className="btn sm" onClick={() => go('daily')}>일매출 보기</button>
          <button className="btn sm" onClick={() => go('menu')}>메뉴 판매 보기</button>
        </div>
      </div>
      <div className="card" style={{ marginBottom: 14 }}>
        <h3>오케이포스 <span className="tag grn r">연결됨 · 매일 오전 6시 + 실시간</span></h3>
        <div className="sm">본점(2026-07-07부터) · 동탄점(2026-04-24부터) · 오창점(2025-03-25부터)의 일매출과 메뉴별 판매를 Aside가 오케이포스 관리자 사이트에서 가져와 같은 시트와 앱에 넣습니다. 오늘 매출은 20분마다 실시간 카드에 반영돼요. 로그인 정보는 이 맥에만 있고 서버에는 저장하지 않아요.</div>
        <div className="row" style={{ marginTop: 8, gap: 6 }}>
          <a className="btn sm" href="https://kis.okpos.co.kr" target="_blank" rel="noreferrer">오케이포스(본점 · 동탄)</a>
          <a className="btn sm" href="https://nice.okpos.co.kr" target="_blank" rel="noreferrer">오케이포스(오창)</a>
        </div>
      </div>
      <div className="grid g2">
        <PosApiCard stores={stores} />
        <div className="card">
          <h3>매장 등록 · POS 매장코드</h3>
          <table>
            <tbody>
              <tr><th>매장</th><th>구분</th><th>POS 매장코드</th></tr>
              {stores.map((s) => (
                <tr key={s.id}>
                  <td>{s.name}</td>
                  <td><TypeTag type={s.type} /></td>
                  <td><input
                      defaultValue={s.posStoreId || ''}
                      placeholder="연동 후 입력"
                      onBlur={(e) => {
                        const v = e.target.value.trim();
                        if (v === (s.posStoreId || '')) return;
                        api(`stores/${s.id}`, { method: 'PATCH', body: { posStoreId: v } })
                          .then(() => { s.posStoreId = v; })
                          .catch((er: Error) => toast(er.message));
                      }}
                    /></td>
                </tr>
              ))}
            </tbody>
          </table>
          <button className="btn sm" style={{ marginTop: 10 }} onClick={() => { window.location.href = '/stores'; }}>+ 매장 추가 (직영/가맹)</button>
        </div>
      </div>
    </>
  );
}

interface PosConn {
  kind: string;
  scope: string;
  username: string | null;
  hasPassword: boolean;
  config: Record<string, string>;
}

/**
 * 다른 POS API 연결: 키움 · 오케이포스가 아닌 매장(청주지웰시티 등)의 POS 업체 · API 주소 · 키.
 * 연동 메뉴와 같은 외부 계정(pos_api)으로 저장하고, 키는 서버가 암호화해 둔다(화면에는 저장 여부만).
 */
function PosApiCard({ stores }: { stores: StoreLite[] }) {
  const [saved, setSaved] = useState<PosConn[]>([]);
  const [scope, setScope] = useState('');
  const [vendor, setVendor] = useState('');
  const [url, setUrl] = useState('');
  const [key, setKey] = useState('');
  const [busy, setBusy] = useState(false);
  const cur = saved.find((c) => c.scope === scope);

  useEffect(() => {
    api<PosConn[]>('connections')
      .then((r) => setSaved(r.filter((c) => c.kind === 'pos_api')))
      .catch(() => setSaved([]));
  }, []);

  const pick = (id: string) => {
    const c = saved.find((x) => x.scope === id);
    setScope(id);
    setVendor(c?.username ?? '');
    setUrl(c?.config.url ?? '');
    setKey('');
  };

  const save = async () => {
    if (!scope) return toast('매장을 골라 주세요');
    if (!vendor.trim()) return toast('POS 업체를 넣어 주세요');
    if (!/^https?:\/\//.test(url.trim())) return toast('API 주소는 https:// 로 시작해요');
    if (!key && !cur?.hasPassword) return toast('API 키를 넣어 주세요');
    setBusy(true);
    try {
      const c = await api<PosConn>('connections', {
        method: 'PUT',
        body: { kind: 'pos_api', scope, username: vendor.trim(), password: key || undefined, config: { url: url.trim() } },
      });
      setSaved((l) => [...l.filter((x) => x.scope !== scope), c]);
      setKey('');
      toast('저장했어요. API 키는 암호화해 두었어요');
    } catch (e) {
      toast((e as Error).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="card">
      <h3>
        다른 POS API 연결{' '}
        {saved.length ? (
          <span className="tag grn r">{saved.length}곳 저장됨</span>
        ) : (
          <span className="tag yel r">청주지웰시티 대기</span>
        )}
      </h3>
      <div className="fg">
        <div>
          <label>매장</label>
          <Select
            value={scope || null}
            placeholder="매장 선택"
            onChange={pick}
            options={stores.map((s) => ({ value: s.id, label: s.name + (saved.some((c) => c.scope === s.id) ? ' (저장됨)' : '') }))}
          />
        </div>
        <div><label>POS 업체</label><input value={vendor} onChange={(e) => setVendor(e.target.value)} placeholder="예: OKPOS, 포스뱅크, 토스플레이스" /></div>
        <div><label>API 주소</label><input value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://" /></div>
        <div>
          <label>API 키</label>
          <PasswordInput autoComplete="new-password" value={key} onChange={(e) => setKey(e.target.value)} placeholder={cur?.hasPassword ? '저장돼 있어요 · 바꿀 때만 입력' : '받으면 입력'} />
        </div>
        <button className="btn pri" disabled={busy} onClick={() => void save()}>저장</button>
        <div className="note">API 문서를 받으면 이 칸만 채우면 되도록 매장 연결(오른쪽 POS 매장코드)과 일·월·연 매출 화면을 먼저 만들어 두었습니다. 저장한 값은 연동 메뉴의 &apos;다른 POS API&apos;에서도 보이고 고칠 수 있어요. 매출을 자동으로 가져오는 수집은 업체 API 문서를 받은 뒤 붙입니다.</div>
      </div>
    </div>
  );
}
