'use client';

import { useState } from 'react';
import { Icon, TbDelta, TbPanel, TbSpark, TbTag } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { LD_FROM, ldSum } from '../day';
import { man, storeOrder, sum, today, type SalesData, type SetSub, type Sub } from '../sales-data';
import { SalesSk } from '../ui';
import { Controls, Matrix, Won, ldModel, monthModel, pad2, storeRows, type Model } from './month';

/* =====================================================================
 * 월매출 2차 시안: 숫자 표 대신 그림으로 먼저 보여 준다.
 *   ① 고른 달 큰 숫자 + 열두 달 상자 (사용자 선택 A 달 칸, 2026-12-18)
 *   ② 매장별 (주홍 흐름선 · 막대 · 오르내림)   ③ 점심 · 저녁 (원본 구성: 숫자 + 굵은 나눔 막대)
 * 숫자 전체 표는 ② 아래에서 펼쳐야 나온다. 계산은 1차(month.tsx)와 같은 함수를 쓴다. 금액은 만원 단위.
 * ===================================================================== */

type P = { data: SalesData; sub: Sub; set: SetSub };
const won = (v: number) => man(Math.round(v));
/** 진행 중인 달이면 오늘까지 지난 날 수, 아니면 그 달 날 수 */
const elapsed = (m: Model, i: number) => (m.live(i) ? Number(today().slice(8)) : new Date(m.cy, i + 1, 0).getDate());

/* ---------- ① 왼쪽: 고른 달 매출. 진행 중이면 전년 비교 대신 며칠까지인지 (반만 찬 달을 전년 한 달 전체와 비교하면 늘 낮아 보인다) ---------- */
function SelK({ m, data }: { m: Model; data: SalesData }) {
  const i = m.sel;
  const v = m.vals[i];
  const y = m.yoy(i);
  const top = storeRows(m, data).filter((x) => (x.ms[i] ?? 0) > 0).sort((a, b) => (b.ms[i] ?? 0) - (a.ms[i] ?? 0))[0];
  const pv = m.Pv[i]?.tot;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        {m.cy}년 {i + 1}월 매출{m.live(i) ? <TbTag tone="accent">진행 중</TbTag> : null}{m.stf ? <TbTag>{storeShort(m.stf)}</TbTag> : null}
      </p>
      <p className="tb-hero-v">
        <Won v={v} />
      </p>
      <p className="tb-hero-d">
        {m.live(i) ? (
          <span>{elapsed(m, i)}일까지 · 진행 중</span>
        ) : y == null ? (
          <span>전년 기록이 없어요</span>
        ) : (
          <><TbDelta chip v={y} /><span>전년 {i + 1}월 대비</span></>
        )}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>하루 평균</dt>
          <dd>{v ? won(v / elapsed(m, i)) : '—'}</dd>
        </div>
        <div>
          <dt>전년 {i + 1}월 전체</dt>
          <dd>{pv ? won(pv) : '—'}</dd>
        </div>
        {!m.stf && top ? (
          <div>
            <dt>이 달 1위 매장</dt>
            <dd><span>{storeShort(top.r.name)}</span>{won(top.ms[i] ?? 0)}</dd>
          </div>
        ) : null}
        <div>
          <dt>{m.cy}년 누적</dt>
          <dd>{won(m.tot)}</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- ① 오른쪽: 열두 달 상자 (일매출 달력과 같은 칸). 진하기 = 다 찬 달끼리 낮은 달~높은 달 다섯 단계 ---------- */
function Months({ m, set }: { m: Model; set: SetSub }) {
  const done = m.vals.filter((v, i) => v > 0 && !m.live(i));
  const lo = done.length ? Math.min(...done) : 0, hi = done.length ? Math.max(...done) : 1;
  const lv = (v: number) => Math.max(1, Math.min(5, 1 + Math.floor(((v - lo) / Math.max(1, hi - lo)) * 5 - 0.0001)));
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>{m.cy}년 월별</h2>
        <span className="tb-legend">
          <span>적음</span>
          <span className="tb-heat-leg">{[1, 2, 3, 4, 5].map((k) => <i key={k} className={`h${k}`} />)}</span>
          <span>많음</span>
        </span>
        <div className="tb-sec-a">
          <button type="button" className="tb-btn" onClick={() => set({ sales: 'daily', dsYm: `${m.cy}-${pad2(m.sel + 1)}`, dsDay: '' })}>
            {m.sel + 1}월 일별로 보기
            <Icon name="chevR" size={16} />
          </button>
        </div>
      </header>
      <div className="tb-mbox">
        {m.vals.map((v, i) => {
          const live = m.live(i);
          const y = m.yoy(i);
          return (
            <button
              key={i}
              type="button"
              className={`tb-cal-c ${v ? (live ? 'is-live' : `h${lv(v)}`) : ''}`}
              aria-pressed={i === m.sel}
              disabled={!v}
              onClick={() => set({ dsMy: m.cy, dsMi: i })}
              aria-label={`${i + 1}월 ${v ? won(v) : '기록 없음'}${live ? ' (진행 중)' : ''}`}
            >
              <span className="d">{i + 1}월{live ? <em>진행 중</em> : null}</span>
              {v ? <b>{won(v)}</b> : <span className="x">{m.future(i) ? '' : '기록 없음'}</span>}
              <span className="y">{v && !live && y != null ? <TbDelta v={y} /> : live && v ? `${elapsed(m, i)}일까지` : ''}</span>
            </button>
          );
        })}
      </div>
    </div>
  );
}

function Hero({ m, data, set }: { m: Model; data: SalesData; set: SetSub }) {
  return (
    <TbPanel className="tb-hero">
      <SelK m={m} data={data} />
      <Months m={m} set={set} />
    </TbPanel>
  );
}

/* ---------- ② 매장별: 한 줄에 흐름선 · 막대 · 누적 · 전년비 ---------- */
function Stores({ m, data, set }: { m: Model; data: SalesData; set: SetSub }) {
  const [by, setBy] = useState<'month' | 'total'>('month');
  const [open, setOpen] = useState(false);
  const rows = storeRows(m, data).filter((x) => x.t > 0);
  if (!rows.length) return null;
  const val = (x: (typeof rows)[number]) => x.ms[m.sel] ?? 0;
  const sorted = rows.slice().sort((a, b) => (by === 'month' ? val(b) - val(a) || b.t - a.t : b.t - a.t));
  const mx = Math.max(1, ...rows.map(val));
  const all = sum(rows.map(val));
  const live = m.live(m.sel);
  return (
    <TbPanel
      title={`매장별 매출`}
      note={`${rows.length}개 매장 · 위에서 달을 고르면 ${m.sel + 1}월 칸이 바뀌어요`}
      actions={
        <div className="tb-chips" role="group" aria-label="정렬">
          <button type="button" className="tb-chip" aria-pressed={by === 'month'} onClick={() => setBy('month')}>{m.sel + 1}월 순</button>
          <button type="button" className="tb-chip" aria-pressed={by === 'total'} onClick={() => setBy('total')}>연 누적 순</button>
        </div>
      }
    >
      <div className="tb-st" role="table" aria-label={`${m.cy}년 매장별 매출`}>
        <div className="tb-st-h" role="row">
          <span role="columnheader" />
          <span role="columnheader">매장</span>
          <span role="columnheader">{m.cy}년 흐름</span>
          <span role="columnheader">{m.sel + 1}월 매출{live ? ' (진행 중)' : ''}</span>
          <span role="columnheader" className="r" />
          <span role="columnheader" className="r">비중</span>
          <span role="columnheader" className="r">연 누적</span>
          <span role="columnheader" className="r">전년비</span>
        </div>
        {sorted.map((x, i) => {
          const v = val(x);
          const name = storeShort(x.r.name);
          return (
            <div key={x.r.id} className="tb-st-r" role="row">
              <span className="tb-st-i" role="cell">{i + 1}</span>
              <span className="tb-st-n" role="cell">
                {name}
                {x.st?.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
                {x.closed ? <TbTag>{x.closed}</TbTag> : null}
              </span>
              <span role="cell">
                <TbSpark
                  values={x.ms.map((n, k) => (m.live(k) ? null : n))}
                  at={live ? undefined : m.sel}
                  label={`${name} 월별 흐름`}
                  variant="line"
                  smooth
                />
              </span>
              <span className="tb-st-b" role="cell"><i style={{ width: `${((v / mx) * 100).toFixed(1)}%` }} /></span>
              <span className="tb-st-v" role="cell">{v ? won(v) : '—'}</span>
              <span className="tb-st-s" role="cell">{v && all ? `${((v / all) * 100).toFixed(1)}%` : ''}</span>
              <span className="tb-st-t" role="cell">{won(x.t)}</span>
              <span className="tb-st-d" role="cell"><TbDelta chip v={x.yoy} /></span>
            </div>
          );
        })}
      </div>
      {open ? <Matrix m={m} data={data} set={set} heat /> : null}
      <button type="button" className={`tb-more ${open ? 'is-open' : ''}`} aria-expanded={open} onClick={() => setOpen((v) => !v)}>
        월별 숫자 표 {open ? '접기' : '펼쳐 보기'}
        <Icon name="chevD" size={16} />
      </button>
    </TbPanel>
  );
}

/* ---------- ③ 점심 · 저녁: 해 전체는 굵은 나눔 막대, 월 · 매장은 얇은 나눔 막대 ---------- */
/* ---------- ③ 점심 · 저녁: 요약 숫자 셋 → 월별 줄 → 매장별 줄 (원본 구성). 줄마다 점심 · 저녁 · 합계 · 하루 평균 숫자와, 길이가 매출 크기인 굵은 나눔 막대 */
type LdRow = { key: string; head: React.ReactNode; l: number; d: number; n?: number; on?: boolean; pick?: () => void };
function LdBar({ l, d, mx }: { l: number; d: number; mx: number }) {
  const t = l + d;
  if (!t) return <span />;
  const lp = Math.round((l / t) * 100);
  return (
    <span className="tb-ldbar" style={{ width: `${Math.max(24, (t / mx) * 100).toFixed(1)}%` }} role="img" aria-label={`점심 ${lp}% 저녁 ${100 - lp}%`}>
      <span className="a" style={{ flexGrow: l }}>{lp}%</span>
      <span className="b" style={{ flexGrow: d }}>{100 - lp}%</span>
    </span>
  );
}
export function LdRows({ first, rows, total }: { first: string; rows: LdRow[]; total?: LdRow }) {
  const mx = Math.max(1, ...rows.map((r) => r.l + r.d));
  const w = (v: number) => won(v / 10_000);
  const cells = (r: LdRow, bar: boolean) => (
    <>
      <span className="n">{r.head}</span>
      <span className="v">{w(r.l)}</span>
      <span className="v">{w(r.d)}</span>
      <span className="v t">{w(r.l + r.d)}</span>
      <span className="v s">{r.n ? w((r.l + r.d) / r.n) : ''}</span>
      {bar ? <LdBar l={r.l} d={r.d} mx={mx} /> : <span />}
    </>
  );
  return (
    <div className="tb-ldt" role="table">
      <div className="tb-ldt-h" role="row">
        <span>{first}</span>
        <span className="r"><i className="tb-sw tb-sw-a" />점심</span>
        <span className="r"><i className="tb-sw tb-sw-b" />저녁</span>
        <span className="r">합계</span>
        <span className="r">하루 평균</span>
        <span>점심 : 저녁 비율 (막대 길이는 합계)</span>
      </div>
      {rows.map((r) =>
        r.pick ? (
          <button key={r.key} type="button" className="tb-ldt-r" aria-pressed={!!r.on} onClick={r.pick}>
            {cells(r, true)}
          </button>
        ) : (
          <div key={r.key} className="tb-ldt-r" role="row">
            {cells(r, true)}
          </div>
        ),
      )}
      {total ? (
        <div className="tb-ldt-r tb-ldt-tot" role="row">
          {cells(total, false)}
        </div>
      ) : null}
    </div>
  );
}
export function LunchDinner({ m, data, set }: { m: Model; data: SalesData; set: SetSub }) {
  const { M, loading } = ldModel(data, m.stf);
  const ms = Array.from({ length: 12 }, (_, i) => ({ i, x: ldSum(M, (d) => d.slice(0, 7) === `${m.cy}-${pad2(i + 1)}`) })).filter((o) => o.x.n);
  const o = ldSum(M, (d) => d.slice(0, 4) === String(m.cy));
  const title = '점심 · 저녁';
  const note = `${m.stf ? storeShort(m.stf) : 'POS 연동 매장'} · 16시 전 결제는 점심, 16시부터는 저녁`;
  if (!ms.length)
    return (
      <TbPanel title={title} note={note}>
        <p className="tb-empty">{loading ? '점심 · 저녁 매출을 불러오는 중이에요' : `이 기간은 시간대 매출 기록이 없어요 (${Number(LD_FROM.slice(0, 4))}년 ${Number(LD_FROM.slice(5, 7))}월부터 있어요)`}</p>
      </TbPanel>
    );
  const sm = ms.find((x) => x.i === m.sel) ?? ms[ms.length - 1];
  const stores = storeOrder(data.stores, Object.keys(sm.x.by)).filter((s) => sm.x.by[s][0] + sm.x.by[s][1] > 0);
  const w = (v: number) => won(v / 10_000);
  const pct = (a: number) => `전체의 ${Math.round((a / (o.l + o.d)) * 100)}%`;
  return (
    <TbPanel title={title} note={note}>
      <dl className="tb-ldk">
        <div>
          <dt><i className="tb-sw tb-sw-a" />{m.cy}년 점심</dt>
          <dd>{w(o.l)}</dd>
          <dd className="s">{pct(o.l)}</dd>
        </div>
        <div>
          <dt><i className="tb-sw tb-sw-b" />{m.cy}년 저녁</dt>
          <dd>{w(o.d)}</dd>
          <dd className="s">{pct(o.d)}</dd>
        </div>
        <div>
          <dt>점심 + 저녁</dt>
          <dd>{w(o.l + o.d)}</dd>
          <dd className="s">{o.n}일 · 하루 평균 {w((o.l + o.d) / o.n)}</dd>
        </div>
      </dl>
      <div className="tb-subsec">
        <div className="tb-subsec-h">
          <h3>월별</h3>
        </div>
        <LdRows
          first="월"
          rows={ms.slice().reverse().map(({ i, x }) => ({
            key: String(i),
            head: <>{i + 1}월{m.live(i) ? <em>진행 중 · {x.n}일</em> : null}</>,
            l: x.l, d: x.d, n: x.n, on: i === sm.i, pick: () => set({ dsMy: m.cy, dsMi: i }),
          }))}
          total={{ key: 'tot', head: `${m.cy}년 합계`, l: o.l, d: o.d, n: o.n }}
        />
      </div>
      {m.stf || stores.length < 2 ? null : (
        <div className="tb-subsec">
          <div className="tb-subsec-h">
            <h3>{sm.i + 1}월 매장별{m.live(sm.i) ? ' (진행 중)' : ''}</h3>
            <div className="tb-chips" role="group" aria-label="월 고르기">
              {ms.map(({ i }) => (
                <button key={i} type="button" className="tb-chip" aria-pressed={i === sm.i} onClick={() => set({ dsMy: m.cy, dsMi: i })}>
                  {i + 1}월
                </button>
              ))}
            </div>
          </div>
          <LdRows first="매장" rows={stores.map((s) => ({ key: s, head: storeShort(s), l: sm.x.by[s][0], d: sm.x.by[s][1], n: sm.x.by[s][2] }))} />
        </div>
      )}
    </TbPanel>
  );
}

export function MonthN({ data, sub, set }: P) {
  const m = monthModel(data, sub);
  if (!m) return <SalesSk label="월매출을 불러오는 중" />;
  return (
    <div className="tb-stack tb-sales">
      <Controls m={m} data={data} set={set} />
      <Hero m={m} data={data} set={set} />
      {m.stf ? null : <Stores m={m} data={data} set={set} />}
      <LunchDinner m={m} data={data} set={set} />
    </div>
  );
}
