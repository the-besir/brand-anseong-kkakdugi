'use client';

import type { CSSProperties } from 'react';
import { SkKpis, SkTable, SkWrap, TbPanel } from '@the-besir/ui';
import { setUrlParam } from '@/design/url-param';
import {
  addDays,
  dayL,
  dow,
  fmt,
  isDead,
  kstToday,
  manW,
  short,
  sum,
  type Cutoff,
  type Order,
  type Store,
} from './data';

/* =====================================================================
 * 제때 연동 2차 (옛 ApiTab 과 같은 값: 첫 화면에 불러온 60일 발주 중 source = JETTE)
 *   ① 윗부분 왼쪽: 불러온 제때 주문 수(큰 숫자) · 연결됨 · 가장 최근 주문 · 제때로 발주한 매장 · 같은 기간 앱 발주
 *      윗부분 오른쪽: 최근 14일 날짜별 주문 막대 (제때 · 앱 두 겹)
 *   ② 제때와 나누는 일: 이 앱이 가져오는 것 / 제때에서 직접 하는 것 (읽기만 한다는 약속)
 *   ③ 매장별 제때 주문: 건수 · 금액 · 마지막 주문 · 앱 발주 건수
 * ===================================================================== */

const JETTE_URL = 'https://ebiz.jette.co.kr/#CS06/CS06050';
const SPAN = 14;

function JetteHero({ orders, today }: { orders: Order[]; today: string }) {
  const js = orders.filter((o) => o.source === 'JETTE');
  const app = orders.filter(
    (o) => o.source === 'DIRECT' && o.status !== 'DRAFT',
  );
  const last = js.reduce<Order | null>(
    (a, o) => (!a || o.orderDate > a.orderDate ? o : a),
    null,
  );
  const nStores = new Set(js.map((o) => o.storeId)).size;
  const noItems = js.filter((o) => !o.items.length).length;
  const first = orders.reduce(
    (a, o) => (o.orderDate < a ? o.orderDate : a),
    today,
  );
  const days = Array.from({ length: SPAN }, (_, i) =>
    addDays(today, i - SPAN + 1),
  );
  const daily = days.map((d) => ({
    d,
    j: js.filter((o) => o.orderDate === d).length,
    a: app.filter((o) => o.orderDate === d).length,
  }));
  const max = Math.max(1, ...daily.map((x) => x.j + x.a));
  const st = { '--n': SPAN } as CSSProperties;
  return (
    <TbPanel className="tb-hero tb-logi-hero tb-logi-hhero tb-logi-jh">
      <div className="tb-hero-k">
        <p className="tb-hero-l">{dayL(first)}부터 불러온 제때 주문</p>
        <p className="tb-hero-v">
          {fmt(js.length)}
          <span className="tb-u">건</span>
        </p>
        <p className="tb-hero-d">
          <span className="tb-lv is-ok">연결됨</span>
          <span>읽기만 해요 · 제때 주문은 바꾸지 않아요</span>
        </p>
        <dl className="tb-kv">
          <div>
            <dt>가장 최근 주문</dt>
            <dd>
              {last ? `${dayL(last.orderDate)} · ${short(last)}` : '없어요'}
            </dd>
          </div>
          <div>
            <dt>제때로 발주한 매장</dt>
            <dd>{nStores}곳</dd>
          </div>
          <div>
            <dt>같은 기간 앱 발주</dt>
            <dd>{fmt(app.length)}건</dd>
          </div>
          {noItems ? (
            <div>
              <dt>품목 기록 없는 주문</dt>
              <dd>
                <span>5/11 이전</span>
                {noItems}건
              </dd>
            </div>
          ) : null}
        </dl>
      </div>
      <div className="tb-hero-c">
        <header className="tb-sec-h">
          <h2>날짜별 주문</h2>
          <p>최근 {SPAN}일 · 제때와 앱</p>
          <div className="tb-sec-a">
            <a
              className="tb-btn"
              href={JETTE_URL}
              target="_blank"
              rel="noreferrer"
            >
              제때 주문내역 열기
            </a>
          </div>
        </header>
        <div className="tb-logi-hbar" style={st}>
          <div className="p">
            {daily.map((x) => {
              const n = x.j + x.a;
              const label = `${dayL(x.d)} · 제때 ${x.j}건 · 앱 ${x.a}건`;
              return (
                <span
                  key={x.d}
                  className={`c ${x.d === today ? 'now' : ''}`}
                  role="img"
                  aria-label={label}
                  title={label}
                >
                  {n ? (
                    <span
                      className="st"
                      style={{ height: `${(n / max) * 100}%` }}
                    >
                      <em>{n}</em>
                      {x.a ? (
                        <i className="app" style={{ flexGrow: x.a }} />
                      ) : null}
                      {x.j ? (
                        <i className="in" style={{ flexGrow: x.j }} />
                      ) : null}
                    </span>
                  ) : null}
                </span>
              );
            })}
          </div>
          <div className="x" aria-hidden="true">
            {days.map((d, i) => {
              const n = Number(d.slice(8));
              return (
                <span
                  key={d}
                  className={`${d === today ? 'now' : ''} ${dow(d) === 0 || dow(d) === 6 ? 'we' : ''}`}
                >
                  {d === today
                    ? '오늘'
                    : n === 1 || i === 0
                      ? `${Number(d.slice(5, 7))}/${n}`
                      : n}
                </span>
              );
            })}
          </div>
        </div>
        <p className="tb-legend tb-logi-hbar-k">
          <span>
            <i className="tb-sw tb-logi-k-bar" />
            제때 주문
          </span>
          <span>
            <i className="tb-sw tb-logi-k-app" />앱 발주
          </span>
        </p>
      </div>
    </TbPanel>
  );
}

function Split() {
  const go = (t: string) => setUrlParam('tab', t);
  return (
    <TbPanel
      title="제때와 나누는 일"
      note="제때 고객지원시스템 '주문내역 조회(가맹본부)'와 이어져 있어요"
    >
      <div className="tb-logi-jc">
        <div className="c">
          <p className="t">이 앱이 가져와요</p>
          <p className="d">
            매장별 주문 · 품목 · 출고 · 금액을 제때에서 읽어 와 발주 현황과
            내역에 함께 보여 줘요.
          </p>
          <p className="a">
            <button
              type="button"
              className="tb-btn"
              onClick={() => go('month')}
            >
              월 발주 현황
            </button>
            <button type="button" className="tb-btn" onClick={() => go('hist')}>
              발주 내역
            </button>
          </p>
        </div>
        <div className="c">
          <p className="t">제때에서 직접 해요</p>
          <p className="d">
            주문 입력 · 확정 · 취소는 지금처럼 제때 사이트나 앱에서 해 주세요.
            이 앱은 제때에 주문을 넣거나 바꾸지 않아요.
          </p>
          <p className="a">
            <a
              className="tb-btn"
              href={JETTE_URL}
              target="_blank"
              rel="noreferrer"
            >
              제때 주문내역 열기
            </a>
          </p>
        </div>
      </div>
    </TbPanel>
  );
}

function ByStore({ orders, stores }: { orders: Order[]; stores: Store[] }) {
  const js = orders.filter((o) => o.source === 'JETTE');
  const ids = [...new Set(js.map((o) => o.storeId))];
  const rows = ids
    .map((id) => {
      const J = js.filter((o) => o.storeId === id);
      const live = J.filter((o) => !isDead(o));
      const A = orders.filter(
        (o) =>
          o.storeId === id && o.source === 'DIRECT' && o.status !== 'DRAFT',
      );
      const last = J.reduce((a, o) => (o.orderDate > a ? o.orderDate : a), '');
      return {
        id,
        name: short(J[0], stores, id),
        n: J.length,
        amt: sum(live.map((o) => o.total)),
        last,
        app: A.length,
      };
    })
    .sort((a, b) => b.n - a.n);
  const max = Math.max(1, ...rows.map((r) => r.n));
  return (
    <TbPanel title="매장별 제때 주문" note={`${rows.length}곳 · 주문 많은 순`}>
      {rows.length ? (
        <div className="tb-logi-js" role="table" aria-label="매장별 제때 주문">
          <div className="tb-logi-js-h" role="row">
            <span role="columnheader">매장</span>
            <span role="columnheader">제때 주문</span>
            <span role="columnheader" className="r">
              금액
            </span>
            <span role="columnheader" className="r">
              마지막 주문
            </span>
            <span role="columnheader" className="r">
              앱 발주
            </span>
          </div>
          {rows.map((r) => (
            <div key={r.id} className="tb-logi-js-r" role="row">
              <span role="cell" className="n">
                {r.name}
              </span>
              <span role="cell" className="q">
                <span className="b" aria-hidden="true">
                  <i style={{ width: `${(r.n / max) * 100}%` }} />
                </span>
                <b>{fmt(r.n)}건</b>
              </span>
              <span role="cell" className="v">
                {manW(r.amt)}
              </span>
              <span role="cell" className="v l">
                <span className="k">마지막</span>
                {r.last ? dayL(r.last) : '–'}
              </span>
              <span role="cell" className="v a">
                <span className="k">앱 발주</span>
                {r.app ? `${fmt(r.app)}건` : '없음'}
              </span>
            </div>
          ))}
        </div>
      ) : (
        <p className="tb-empty">최근 60일에 불러온 제때 주문이 없어요</p>
      )}
      <p className="tb-foot">
        금액은 반려 · 취소를 뺀 값이에요. 2026-05-11 이전 제때 주문은 품목 기록
        없이 금액만 있어요.
      </p>
    </TbPanel>
  );
}

export function JetteN({
  orders,
  cutoff,
  stores,
}: {
  orders: Order[] | null;
  cutoff: Cutoff | null;
  stores: Store[] | null;
}) {
  if (!orders || !stores)
    return (
      <SkWrap label="제때 주문을 불러오는 중" className="sk-page">
        <SkKpis n={3} />
        <SkTable rows={6} cols={5} />
      </SkWrap>
    );
  const today = cutoff?.today ?? kstToday();
  return (
    <div className="tb-stack tb-logi-jette">
      <JetteHero orders={orders} today={today} />
      <Split />
      <ByStore orders={orders} stores={stores} />
    </div>
  );
}
