'use client';

import { useEffect, useMemo, useState } from 'react';
import { Icon, TbPanel, TbStepper, TbTag } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { addYm, fmt, type RoyRowLite, sumOf, ymLabel, ymNow } from '../shared';
import type { AcctCtx } from './acct-n';
import { AcctErr, AcctSk, man, manW, mLabel, shortMan, wonS, Won } from './acct-kit';

/* =====================================================================
 * 로열티 2차: "이 달분 로열티를 얼마 받았고, 누가 아직 안 냈나"를 먼저 보여 준다.
 *   ① 윗부분 왼쪽: N월분 로열티 · 상태 막대(받음 · 미수 · 연체 · 청구 전) · 받은 돈 · 받을 돈 · 발행 · 조건
 *      윗부분 오른쪽: 상태 판 (연체 → 미수 → 청구 전 → 받음). 청구서가 있는 매장을 누르면 청구서 창
 *   ② 달마다 로열티 (받은 몫)   ③ 표로 보기: 옛 표 (가맹점 · 조건 · 매출 · 청구액 · 수납)
 * 데이터는 옛 RoysetTab 과 같은 billing/royalty. 12개월 막대만 달마다 한 번씩 더 부른다.
 * ===================================================================== */

type St = 'risk' | 'warn' | 'none' | 'ok' | 'prep';
const ST_NAME: Record<St, string> = { risk: '연체', warn: '미수', none: '청구 전', ok: '받음', prep: '로열티 없음' };
const LV: Record<St, string> = { risk: 'is-risk', warn: 'is-warn', none: '', ok: 'is-ok', prep: '' };
const ORDER: St[] = ['risk', 'warn', 'none', 'ok', 'prep'];
const stOf = (r: RoyRowLite): St => {
  if (r.amount == null) return 'prep';
  const b = r.bill;
  if (!b || b.status === 'CANCELED' || b.status === 'DRAFT') return 'none';
  if (b.status === 'PAID') return 'ok';
  return b.status === 'OVERDUE' ? 'risk' : 'warn';
};
const cond = (r: RoyRowLite) => (r.royaltyType === 'RATE' ? `정률 ${r.royaltyValue ?? ''}%` : r.royaltyType === 'FIXED' ? `정액 ${manW(r.royaltyValue)}` : '없음');
const md = (ymd: string) => `${Number(ymd.slice(5, 7))}월 ${Number(ymd.slice(8))}일`;

/** 12개월 막대용: 달마다 청구 예정 · 받은 돈 · 받을 돈 */
function useHist(end: string, tick: number) {
  const months = useMemo(() => Array.from({ length: 12 }, (_, i) => addYm(end, i - 11)), [end]);
  const [H, setH] = useState<Record<string, { due: number; paid: number; open: number; none: number }>>({});
  useEffect(() => {
    let dead = false;
    Promise.all(months.map((m) => api<{ rows: RoyRowLite[] }>(`billing/royalty?period=${m}`).catch(() => ({ rows: [] as RoyRowLite[] })))).then((all) => {
      if (dead) return;
      const out: typeof H = {};
      months.forEach((m, i) => {
        const rows = all[i].rows;
        const bl = rows.map((r) => r.bill).filter((b): b is NonNullable<RoyRowLite['bill']> => !!b && b.status !== 'CANCELED' && b.status !== 'DRAFT');
        const due = sumOf(rows.map((r) => r.amount ?? 0)) / 1e4;
        const paid = sumOf(bl.map((b) => b.paid)) / 1e4;
        const open = sumOf(bl.map((b) => b.amount - b.paid)) / 1e4;
        out[m] = { due, paid, open, none: Math.max(0, due - paid - open) };
      });
      setH((o) => ({ ...o, ...out }));
    });
    return () => {
      dead = true;
    };
  }, [months, tick]);
  return { months, H };
}

function Hist({ months, H, ym, pick }: { months: string[]; H: ReturnType<typeof useHist>['H']; ym: string; pick: (m: string) => void }) {
  const mx = Math.max(1, ...months.map((m) => H[m]?.due ?? 0));
  const live = ymNow();
  if (!months.some((m) => H[m])) return <p className="tb-empty">불러오는 중이에요</p>;
  return (
    <>
      <div className="tb-acct-mo is-roy" role="group" aria-label="달마다 로열티와 받은 몫">
        {months.map((m) => {
          const h = H[m] ?? { due: 0, paid: 0, open: 0, none: 0 };
          const p = (v: number) => `${((v / mx) * 100).toFixed(2)}%`;
          return (
            <button
              key={m}
              type="button"
              className={`tb-acct-mo-c ${m === live ? 'is-live' : ''}`}
              aria-pressed={m === ym}
              onClick={() => pick(m)}
              aria-label={`${ymLabel(m)}분 로열티 ${man(h.due)}, 받은 돈 ${man(h.paid)}, 받을 돈 ${man(h.open)}${h.none > 0.5 ? `, 청구 전 ${man(h.none)}` : ''}`}
            >
              <span className="v">{h.due ? shortMan(h.due) : ''}</span>
              <span className="p">
                {h.none > 0 ? <i className="no" style={{ height: p(h.none) }} /> : null}
                {h.open > 0 ? <i className="op" style={{ height: p(h.open) }} /> : null}
                {h.paid > 0 ? <i className="pd" style={{ height: p(h.paid) }} /> : null}
              </span>
              <span className="m">
                {mLabel(m)}
                {m === live ? <em>진행 중</em> : null}
              </span>
              <span className="d">{h.due ? `${Math.round((h.paid / h.due) * 100)}%` : '—'}</span>
            </button>
          );
        })}
      </div>
      <p className="tb-legend">
        <span>
          <i className="tb-sw tb-acct-sw-pd" />
          받은 돈
        </span>
        <span>
          <i className="tb-sw tb-acct-sw-op" />
          받을 돈
        </span>
        <span>
          <i className="tb-sw tb-acct-sw-no" />
          청구 전
        </span>
        <span>막대 아래 % = 받은 몫</span>
      </p>
    </>
  );
}

/* ---------- 상태 판: 누가 냈고 누가 안 냈나 ---------- */
function Board({ rows, c }: { rows: RoyRowLite[]; c: AcctCtx }) {
  const cols = ORDER.filter((s) => s !== 'prep')
    .map((s) => ({ s, L: rows.filter((r) => stOf(r) === s).sort((a, b) => (b.amount ?? 0) - (a.amount ?? 0)) }))
    .filter((x) => x.L.length);
  const prep = rows.filter((r) => stOf(r) === 'prep');
  if (!cols.length) return <p className="tb-empty">이 달 로열티를 낼 가맹점이 없어요</p>;
  return (
    <>
      <div className="tb-acct-board" style={{ gridTemplateColumns: `repeat(${cols.length}, minmax(0, 1fr))` }}>
        {cols.map(({ s, L }) => {
          const left = (r: RoyRowLite) => (r.bill ? r.bill.amount - r.bill.paid : (r.amount ?? 0));
          const tot = s === 'ok' ? sumOf(L.map((r) => r.bill?.paid ?? 0)) : sumOf(L.map(left));
          return (
            <section key={s} className={`tb-acct-board-c is-${s}`} aria-label={`${ST_NAME[s]} ${L.length}곳`}>
              <header>
                <span className={`tb-lv ${LV[s]}`}>{ST_NAME[s]}</span>
                <b>{L.length}곳</b>
                <span className="t">{manW(tot)}</span>
              </header>
              <ul>
                {L.map((r) => (
                  <li key={r.storeId}>
                    {r.bill ? (
                      <button type="button" onClick={() => c.openBill(r.bill!.id)} aria-label={`${storeShort(r.name)} 청구서 열기`}>
                        <span className="n">{storeShort(r.name)}</span>
                        <span className="v">{s === 'ok' ? manW(r.bill.paid) : manW(left(r))}</span>
                      </button>
                    ) : (
                      <span className="tb-acct-board-x">
                        <span className="n">{storeShort(r.name)}</span>
                        <span className="v">{manW(r.amount)}</span>
                      </span>
                    )}
                  </li>
                ))}
              </ul>
              {s === 'none' && c.canWrite ? (
                <button type="button" className="tb-btn tb-btn-text tb-acct-board-go" onClick={() => c.go('roy')}>
                  청구서 만들기
                  <Icon name="chevR" size={16} />
                </button>
              ) : null}
            </section>
          );
        })}
      </div>
      {prep.length ? <p className="tb-acct-hint">로열티 없음 · 오픈 준비: {prep.map((r) => storeShort(r.name)).join(' · ')}</p> : null}
    </>
  );
}

export function RoysetN({ c }: { c: AcctCtx }) {
  const base = addYm(ymNow(), -1);
  const [ym, setYm] = useState(base);
  const [end, setEnd] = useState(base);
  // ym = 이 데이터가 어느 달분인지. 달을 넘기는 동안 옛 달 숫자에 새 달 이름이 붙지 않게 한다
  const [d, setD] = useState<{ ym: string; due: string; rows: RoyRowLite[] } | null>(null);
  const [err, setErr] = useState('');
  const [again, setAgain] = useState(0);
  const [tbl, setTbl] = useState(false);
  const cur = ymNow();
  const pick = (m: string) => {
    const x = m > cur ? cur : m;
    setYm(x);
    if (x > end) setEnd(x);
    else if (x <= addYm(end, -12)) setEnd(addYm(x, 11) > base ? base : addYm(x, 11));
  };
  useEffect(() => {
    let dead = false;
    setErr('');
    api<{ due: string; rows: RoyRowLite[] }>(`billing/royalty?period=${ym}`)
      .then((r) => !dead && setD({ ym, due: r.due, rows: r.rows }))
      .catch((e: Error) => !dead && setErr(e.message));
    return () => {
      dead = true;
    };
  }, [ym, c.tick, again]);
  const { months, H } = useHist(end, c.tick);

  const ctl = (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" nextOff={ym >= cur} onPrev={() => pick(addYm(ym, -1))} onNext={() => ym < cur && pick(addYm(ym, 1))}>
        {ymLabel(ym)}분
      </TbStepper>
      {ym !== base ? (
        <button type="button" className="tb-btn" onClick={() => pick(base)}>
          지난달분
        </button>
      ) : null}
    </div>
  );
  if (err)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctErr what="로열티" msg={err} retry={() => setAgain((x) => x + 1)} />
      </div>
    );
  if (!d)
    return (
      <div className="tb-stack tb-acct-n">
        {ctl}
        <AcctSk label="로열티를 불러오는 중" />
      </div>
    );
  const rows = d.rows;
  const sym = d.ym;
  const busy = sym !== ym;
  const live = sym === cur;
  const due = sumOf(rows.map((r) => r.amount ?? 0)) / 1e4;
  const bl = rows.map((r) => r.bill).filter((b): b is NonNullable<RoyRowLite['bill']> => !!b && b.status !== 'CANCELED' && b.status !== 'DRAFT');
  const paid = bl.filter((b) => b.status === 'PAID');
  const open = bl.filter((b) => b.status !== 'PAID');
  const overdue = open.filter((b) => b.status === 'OVERDUE');
  const cnt = Object.fromEntries(ORDER.map((s) => [s, rows.filter((r) => stOf(r) === s).length])) as Record<St, number>;
  const need = rows.filter((r) => r.amount != null).length;
  const condCnt = new Map<string, number>();
  rows.filter((r) => r.amount != null).forEach((r) => condCnt.set(cond(r), (condCnt.get(cond(r)) ?? 0) + 1));
  const paidSum = sumOf(bl.map((b) => b.paid));
  const part = open.filter((b) => b.paid > 0).length;
  const openSum = sumOf(open.map((b) => b.amount - b.paid));

  return (
    <div className={`tb-stack tb-acct-n ${busy ? 'is-busy' : ''}`} aria-busy={busy}>
      {ctl}
      <TbPanel className="tb-hero tb-acct-hero">
        <div className="tb-hero-k">
          <p className="tb-hero-l">
            {mLabel(sym)}분 로열티
            {live ? <TbTag tone="accent">진행 중</TbTag> : null}
          </p>
          <p className="tb-hero-v">
            <Won v={due} />
          </p>
          <p className="tb-hero-d">
            <span>{live ? '이번 달 매출이 다 들어오면 바뀌어요' : `${need}곳 · 납부 기한 ${md(d.due)}`}</span>
          </p>
          <div className="tb-lvbar" role="img" aria-label={ORDER.map((s) => `${ST_NAME[s]} ${cnt[s]}곳`).join(', ')}>
            {ORDER.map((s) => (cnt[s] ? <i key={s} className={`${LV[s]} ${s === 'prep' ? 'tb-acct-lv-prep' : ''}`} style={{ flexGrow: cnt[s] }} /> : null))}
          </div>
          <p className="tb-lvbar-l">
            {ORDER.filter((s) => cnt[s]).map((s) => (
              <span key={s}>
                <i className={`${LV[s]} ${s === 'prep' ? 'tb-acct-lv-prep' : ''}`} />
                {ST_NAME[s]} {cnt[s]}
              </span>
            ))}
          </p>
          <dl className="tb-kv">
            <div>
              <dt>받은 돈</dt>
              <dd>
                <span>{part ? `다 받음 ${paid.length}곳 · 일부 ${part}곳` : `${paid.length}곳`}</span>
                {manW(paidSum)}
              </dd>
            </div>
            <div>
              <dt>받을 돈</dt>
              <dd className={overdue.length ? 'tb-down' : ''}>
                <span>{overdue.length ? `연체 ${overdue.length}곳 포함` : `${open.length}곳`}</span>
                {manW(openSum)}
              </dd>
            </div>
            <div>
              <dt>청구서 발행</dt>
              <dd>
                {bl.length} / {need}곳
              </dd>
            </div>
            <div>
              <dt>로열티 조건</dt>
              <dd className="tb-acct-cond">
                {[...condCnt.entries()].map(([k, n]) => (
                  <span key={k}>
                    {k} {n}곳
                  </span>
                ))}
              </dd>
            </div>
          </dl>
        </div>
        <div className="tb-hero-c">
          <header className="tb-sec-h">
            <h2>누가 냈고 누가 아직인가</h2>
            <p>{live ? '이번 달분은 다음 달에 청구해요' : '매장을 누르면 청구서 · 입금 처리'}</p>
          </header>
          <Board rows={rows} c={c} />
        </div>
      </TbPanel>
      <TbPanel title="달마다 로열티" note="막대 = 그 달분 로열티 · 진한 부분 = 받은 돈 · 누르면 그 달로">
        <Hist months={months} H={H} ym={ym} pick={pick} />
      </TbPanel>
      <TbPanel title="매장별 로열티" note={`${ymLabel(sym)}분 · 만원`} actions={
          <button type="button" className="tb-btn" onClick={() => c.go('roy')}>
            {c.canWrite ? '로열티 청구하기' : '로열티 청구 보기'}
          </button>
        }
      >
        {tbl ? (
          <div className="tb-tw">
            <table className="tb-table">
              <thead>
                <tr>
                  <th className="l">가맹점</th>
                  <th className="l">로열티 조건</th>
                  <th>매출</th>
                  <th>청구액</th>
                  <th className="l">수납</th>
                  <th>
                    <span className="tb-sr">청구서</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {rows.map((r) => {
                  const s = stOf(r);
                  return (
                    <tr key={r.storeId}>
                      <td className="l">{storeShort(r.name)}</td>
                      <td className="l">{cond(r)}</td>
                      <td>{r.sales == null ? '—' : fmt(Math.round(r.sales / 1e4))}</td>
                      <td>{r.amount == null ? '—' : fmt(r.amount / 1e4, 1)}</td>
                      <td className="l">
                        <span className={`tb-lv ${LV[s]}`}>{r.bill?.status === 'PARTIAL' ? `일부 입금 · ${wonS(r.bill.amount - r.bill.paid)} 남음` : ST_NAME[s]}</span>
                      </td>
                      <td>
                        {r.bill ? (
                          <button type="button" className="tb-btn tb-btn-text" onClick={() => c.openBill(r.bill!.id)}>
                            청구서 보기
                          </button>
                        ) : null}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        ) : (
          <p className="tb-acct-hint">가맹점 · 로열티 조건 · 매출 · 청구액 · 수납을 매장마다 표로 봐요.</p>
        )}
        <button type="button" className={`tb-more ${tbl ? 'is-open' : ''}`} aria-expanded={tbl} onClick={() => setTbl((x) => !x)}>
          {tbl ? '표 접기' : '표로 보기'}
          <Icon name="chevD" size={16} />
        </button>
      </TbPanel>
      <p className="tb-foot">
        정률은 매출 × %, 정액은 매달 같은 금액이에요. 조건이 다른 매장은 매장 정보에서 고쳐 주세요. 받음 표시는 로열티 청구서의 입금 확인으로 바뀌어요. 이번 달분은 매출이 다 들어오기 전이라 예상 금액이에요.
      </p>
    </div>
  );
}
