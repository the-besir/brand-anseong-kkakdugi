'use client';

import './acct-misc-n.css';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Icon, SkTable, TbPanel, TbSeg, TbTag } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import { kstToday, sumOf } from '../shared';
import type { AcctCtx } from './acct-n';
import { AcctErr, AcctSk, manW, wonS, Won, XMark } from './acct-kit';

/* =====================================================================
 * 미수 · 입금 2차: "누구에게 얼마를 받아야 하고, 무엇이 기한을 넘겼나"를 먼저 보여 준다.
 *   ① 윗부분 왼쪽: 받을 돈(큰 숫자) · 연체 / 기한 전 막대 · 연체 · 기한 전 · 청구서 수
 *      윗부분 오른쪽: 매장별 미수금 (연체 있는 곳 먼저). 누르면 아래 청구서를 그 매장만 본다
 *   ② 청구서: 미수 · 입금 · 전체 전환 + 표. 미수는 연체 → 기한 가까운 순. 줄마다 입금 확인 / 보기
 * 데이터 · API 는 옛 ArTab 과 같다: billing/bills?filter= · billing/receivables
 * ===================================================================== */

type BStatus = 'DRAFT' | 'ISSUED' | 'PAID' | 'PARTIAL' | 'CANCELED' | 'OVERDUE';
interface Bill {
  id: string;
  no: string;
  kind: string;
  kindName: string;
  storeId: string;
  storeName: string;
  period: string;
  amount: number;
  paid: number;
  left: number;
  dueAt: string | null;
  status: BStatus;
}
interface ArRow {
  storeId: string;
  name: string;
  amount: number;
  overdue: number;
  count: number;
}
type Filter = 'open' | 'paid' | 'all';
const FILTERS = [
  ['open', '미수'],
  ['paid', '입금'],
  ['all', '전체'],
] as const;
const EMPTY: Record<Filter, string> = {
  open: '받을 돈이 남은 청구서가 없어요',
  paid: '입금이 끝난 청구서가 없어요',
  all: '청구서가 없어요',
};

const md = (ymd: string | null) => (ymd ? `${Number(ymd.slice(5, 7))}/${Number(ymd.slice(8))}` : '');
/** 기한에서 며칠 지났나 (KST 오늘 기준) */
const lateDays = (due: string | null) => (due ? Math.round((Date.parse(`${kstToday()}T00:00:00Z`) - Date.parse(`${due}T00:00:00Z`)) / 864e5) : 0);

/** 옛 StatusTag 와 같은 갈래. 색만으로 말하지 않게 글자를 같이 쓴다 */
function Lv({ b }: { b: Bill }) {
  if (b.status === 'PAID') return <span className="tb-lv is-ok">입금 완료</span>;
  if (b.status === 'CANCELED') return <span className="tb-lv">취소</span>;
  if (b.status === 'PARTIAL') return <span className="tb-lv is-warn">일부 입금 · {wonS(b.amount - b.paid)} 남음</span>;
  if (b.status === 'OVERDUE') {
    const n = lateDays(b.dueAt);
    return <span className="tb-lv is-risk">연체{n > 0 ? ` ${n}일` : ''} · 기한 {md(b.dueAt)}</span>;
  }
  return <span className="tb-lv is-warn">청구 · 기한 {md(b.dueAt)}</span>;
}

/** 미수 목록은 연체부터, 그다음 기한이 가까운 순 (먼저 챙길 것이 위로) */
const byUrgency = (a: Bill, b: Bill) => {
  const o = (x: Bill) => (x.status === 'OVERDUE' ? 0 : 1);
  if (o(a) !== o(b)) return o(a) - o(b);
  return (a.dueAt ?? '9999').localeCompare(b.dueAt ?? '9999');
};

const SHOW = 8;

export function ArN({ c }: { c: AcctCtx }) {
  const [filter, setFilter] = useState<Filter>('open');
  /** 줄 끝 버튼 모양 (acct_arbtn, 2026-12-19 '입금 확인 버튼이 잘 안 보여') */
  const btn = useOption('acct_arbtn');
  /** 매장으로 거른 것을 알리고 푸는 방법 (acct_arscope, 2026-12-19 '모든 매장 보기가 안 보여') */
  const scope = useOption('acct_arscope');
  const [list, setList] = useState<Bill[] | null>(null);
  const [listErr, setListErr] = useState('');
  const [againL, setAgainL] = useState(0);
  const [ar, setAr] = useState<ArRow[] | null>(null);
  const [arErr, setArErr] = useState('');
  const [againA, setAgainA] = useState(0);
  // 매장을 고르면 아래 청구서를 그 매장 것만 본다 (화면 안에서만 거르는 것. API 는 그대로)
  const [store, setStore] = useState<string | null>(null);
  const [more, setMore] = useState(false);
  const listRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    let dead = false;
    setList(null);
    setListErr('');
    api<Bill[]>(`billing/bills?filter=${filter}`)
      .then((r) => !dead && setList(r))
      .catch((e: Error) => !dead && setListErr(e.message));
    return () => {
      dead = true;
    };
  }, [filter, c.tick, againL]);
  useEffect(() => {
    let dead = false;
    setArErr('');
    api<ArRow[]>('billing/receivables')
      .then((r) => !dead && setAr(r))
      .catch((e: Error) => !dead && setArErr(e.message));
    return () => {
      dead = true;
    };
  }, [c.tick, againA]);

  const pickStore = (id: string) => {
    const next = store === id ? null : id;
    setStore(next);
    if (next) {
      // 매장 청구서는 미수에서 먼저 본다. 표로 내려가서 바로 보이게
      setFilter('open');
      requestAnimationFrame(() => listRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
    }
  };

  const shown = useMemo(() => {
    if (!list) return null;
    const l = store ? list.filter((b) => b.storeId === store) : list;
    return filter === 'open' ? [...l].sort(byUrgency) : l;
  }, [list, store, filter]);
  const storeName = store ? (ar?.find((r) => r.storeId === store)?.name ?? list?.find((b) => b.storeId === store)?.storeName ?? '') : '';

  return (
    <div className="tb-stack tb-acct-n tb-acctm">
      {arErr ? <AcctErr what="미수금" msg={arErr} retry={() => setAgainA((x) => x + 1)} /> : !ar ? <AcctSk label="미수금을 불러오는 중" table={false} /> : <Hero ar={ar} store={store} pick={pickStore} more={more} setMore={setMore} />}

      <div ref={listRef} className="tb-acct-anchor">
        <TbPanel
          title={
            store && scope === 'c' ? (
              <span className="tb-acctm-ttl">
                <button type="button" className="tb-btn is-s tb-acctm-back" onClick={() => setStore(null)}>
                  <Icon name="chevL" size={16} />
                  모든 매장
                </button>
                {storeShort(storeName)} 청구서
              </span>
            ) : (
              '청구서'
            )
          }
          note={store ? (scope === 'c' ? `${shown?.length ?? 0}건` : undefined) : filter === 'open' ? '연체 → 기한 가까운 순' : undefined}
          actions={
            <>
              {store && scope === 'b' ? (
                <button type="button" className="tb-acct-chip" onClick={() => setStore(null)} aria-label={`${storeShort(storeName)}만 보기 풀기`}>
                  {storeShort(storeName)}
                  <XMark />
                </button>
              ) : null}
              <TbSeg label="청구서 보기" items={FILTERS} value={filter} onChange={setFilter} />
            </>
          }
        >
          {store && scope === 'a' ? (
            <div className="tb-acctm-scope" role="status">
              <p>
                <b>{storeShort(storeName)}</b> 청구서만 보고 있어요 · {shown?.length ?? 0}건
              </p>
              <button type="button" className="tb-btn is-s tb-acctm-all" onClick={() => setStore(null)}>
                <XMark />
                모든 매장 보기
              </button>
            </div>
          ) : null}
          {listErr ? (
            <AcctErr what="청구서" msg={listErr} retry={() => setAgainL((x) => x + 1)} />
          ) : !shown ? (
            <SkTable rows={6} cols={6} title={false} card={false} label="청구서를 불러오는 중" />
          ) : !shown.length ? (
            <p className="tb-empty">{store ? `${storeShort(storeName)}에는 ${EMPTY[filter]}` : EMPTY[filter]}</p>
          ) : (
            <div className="tb-tw">
              <table className={`tb-table tb-acctm-bills is-btn-${btn}`}>
                <thead>
                  <tr>
                    <th className="l">매장</th>
                    <th className="l">구분 · 기간</th>
                    <th>청구액</th>
                    <th>남은 돈</th>
                    <th className="l">상태</th>
                    <th className="l">번호</th>
                    <th>
                      <span className="tb-sr">청구서</span>
                    </th>
                  </tr>
                </thead>
                <tbody>
                  {shown.map((b) => (
                    <tr key={b.id} onClick={btn === 'c' ? () => c.openBill(b.id) : undefined}>
                      <td className="l">{storeShort(b.storeName)}</td>
                      <td className="l">
                        {b.kindName} <span className="tb-acctm-sub">{b.period}</span>
                      </td>
                      <td data-l="청구액">{wonS(b.amount)}</td>
                      <td className={b.left > 0 ? (b.status === 'OVERDUE' ? 'b tb-acct-loss' : 'b') : 'tb-acct-off'}>{b.left > 0 ? wonS(b.left) : '—'}</td>
                      <td className="l">
                        <Lv b={b} />
                      </td>
                      <td className="l tb-acctm-sub">{b.no}</td>
                      <td>
                        {b.left > 0 && c.canWrite ? (
                          <button type="button" className="tb-btn is-s tb-acctm-do" onClick={(e) => { e.stopPropagation(); c.openBill(b.id); }}>
                            입금 확인
                            {btn === 'c' ? <Icon name="chevR" size={16} /> : null}
                          </button>
                        ) : (
                          <button type="button" className="tb-btn tb-btn-text tb-acctm-see" onClick={(e) => { e.stopPropagation(); c.openBill(b.id); }}>
                            보기
                            {btn === 'c' ? <Icon name="chevR" size={16} /> : null}
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </TbPanel>
      </div>

      <p className="tb-foot">입금 확인은 은행 내역을 보고 직접 눌러 주세요. 기한이 지나면 연체로 바뀌어요. 일부만 들어왔으면 받은 만큼만 넣으면 남은 돈이 그대로 남아요.</p>
    </div>
  );
}

/* ---------- 윗부분: 받을 돈 | 매장별 미수금 ---------- */
function Hero({ ar, store, pick, more, setMore }: { ar: ArRow[]; store: string | null; pick: (id: string) => void; more: boolean; setMore: (v: boolean) => void }) {
  const total = sumOf(ar.map((r) => r.amount));
  const overdue = sumOf(ar.map((r) => r.overdue));
  const lateStores = ar.filter((r) => r.overdue > 0);
  const bills = sumOf(ar.map((r) => r.count));
  // 연체 있는 곳 먼저 (연체 큰 순), 그다음 받을 돈 큰 순
  const rows = [...ar].sort((a, b) => (b.overdue > 0 ? 1 : 0) - (a.overdue > 0 ? 1 : 0) || b.overdue - a.overdue || b.amount - a.amount);
  const mx = Math.max(1, ...rows.map((r) => r.amount));
  const cut = more ? rows : rows.slice(0, SHOW);
  const pct = (v: number) => `${((v / mx) * 100).toFixed(2)}%`;

  return (
    <TbPanel className="tb-hero tb-acct-hero">
      <div className="tb-hero-k">
        <p className="tb-hero-l">받을 돈</p>
        <p className="tb-hero-v">
          <Won v={total / 1e4} />
        </p>
        <p className="tb-hero-d">
          {lateStores.length ? <span className="tb-lv is-risk">연체 {lateStores.length}곳</span> : total ? <TbTag tone="info">연체 없어요</TbTag> : null}
          <span>{total ? `${ar.length}곳 · 청구서 ${bills}건` : '모든 청구서가 입금됐어요'}</span>
        </p>
        {total ? (
          <>
            <div className="tb-lvbar" role="img" aria-label={`연체 ${manW(overdue)}, 기한 전 ${manW(total - overdue)}`}>
              {overdue ? <i className="is-risk" style={{ flexGrow: overdue }} /> : null}
              {total - overdue ? <i className="is-warn" style={{ flexGrow: total - overdue }} /> : null}
            </div>
            <p className="tb-lvbar-l">
              <span>
                <i className="is-risk" />
                연체
              </span>
              <span>
                <i className="is-warn" />
                기한 전
              </span>
            </p>
          </>
        ) : null}
        <dl className="tb-kv">
          <div>
            <dt>연체 (기한 지남)</dt>
            <dd className={overdue ? 'tb-down' : ''}>
              {lateStores.length ? <span>{lateStores.length}곳</span> : null}
              {manW(overdue)}
            </dd>
          </div>
          <div>
            <dt>기한 전</dt>
            <dd>{manW(total - overdue)}</dd>
          </div>
          <div>
            <dt>남은 청구서</dt>
            <dd>{bills}건</dd>
          </div>
        </dl>
      </div>
      <div className="tb-hero-c">
        <header className="tb-sec-h">
          <h2>어느 매장에 받을 돈인가</h2>
          <p>{rows.length ? '매장을 누르면 그 매장 청구서만 봐요' : ''}</p>
        </header>
        {!rows.length ? (
          <p className="tb-empty">미수금이 없어요. 새로 청구하면 여기에 보여요.</p>
        ) : (
          <>
            <ul className="tb-acctm-who" aria-label="매장별 미수금">
              {cut.map((r) => (
                <li key={r.storeId}>
                  <button
                    type="button"
                    aria-pressed={store === r.storeId}
                    onClick={() => pick(r.storeId)}
                    aria-label={`${storeShort(r.name)} 받을 돈 ${manW(r.amount)}${r.overdue ? `, 연체 ${manW(r.overdue)}` : ''}, 청구서 ${r.count}건`}
                  >
                    <span className="n">
                      {storeShort(r.name)}
                      <em>{r.count}건</em>
                    </span>
                    <span className="p" aria-hidden="true">
                      {r.overdue ? <i className="is-risk" style={{ width: pct(r.overdue) }} /> : null}
                      {r.amount - r.overdue ? <i className="is-warn" style={{ width: pct(r.amount - r.overdue) }} /> : null}
                    </span>
                    <span className="v">
                      <b className={r.overdue ? 'tb-acct-loss' : ''}>{manW(r.amount)}</b>
                      {r.overdue ? <em className="tb-acct-loss">연체 {manW(r.overdue)}</em> : <em>기한 전</em>}
                    </span>
                    <Icon name="chevR" size={16} />
                  </button>
                </li>
              ))}
            </ul>
            <p className="tb-acctm-tot">
              {rows.length > SHOW ? (
                <button type="button" className="tb-btn tb-btn-text" aria-expanded={more} onClick={() => setMore(!more)}>
                  {more ? '접기' : `${rows.length - SHOW}곳 더 보기`}
                </button>
              ) : (
                <span />
              )}
              <span>
                합계 <b>{wonS(total)}</b>
              </span>
            </p>
          </>
        )}
      </div>
    </TbPanel>
  );
}
