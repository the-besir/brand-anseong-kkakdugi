'use client';

import { Fragment, useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import Link from 'next/link';
import { SkChart, SkKpis, SkWrap, TbDelta, TbPanel, TbSelect, TbStepper, type TbOption } from '@the-besir/ui';
import { api } from '@the-besir/web/client';
import { storeShort } from '@/design/brand';
import { useOption } from '@/design/options';
import {
  addYm,
  brandStores,
  dayL,
  dow,
  fmt,
  isDead,
  isIn,
  kstNowYm,
  kstToday,
  lastDay,
  manW,
  monthRange,
  openStores,
  pct,
  sum,
  type Order,
  type Store,
} from './data';

/* =====================================================================
 * 월 발주 현황 2차
 *   조절 줄: 달 넘기기 · 매장 고르기 (매장을 고르면 숫자 · 날짜 · 품목이 그 매장만, 매장 비교 그림은 그 매장을 짙게)
 *   ① 윗부분 왼쪽: 그 달 발주 금액(큰 숫자) · 전월 같은 기간 대비 · 건수 · 발주한 매장 · 하루 평균 · 제때 연동 · 물류 수익 바로가기
 *      윗부분 오른쪽 (선택지 logi_month): A 매장별 금액 · B 매장 × 날짜 · C 일별 막대
 *   ② 아래: 윗부분에 안 고른 두 그림 + 품목별 발주량
 * 셈: 취소 · 반려 · 저장만 한 발주는 뺀다. 이번 달이면 전월도 같은 날짜까지만 견준다 (12월 1~19일 ↔ 11월 1~19일)
 * ===================================================================== */

type MonthData = { ym: string; cur: Order[]; prev: Order[] };

/** 2억 2,372만 → 숫자는 크게, 단위는 작게 */
function Won({ v }: { v: number }) {
  const parts = manW(v).match(/-?[\d,]+|[^\d,\s-]+/g) ?? [];
  return (
    <>
      {parts.map((p, i) => (/\d/.test(p) ? <Fragment key={i}>{p}</Fragment> : <span key={i} className="tb-u">{p}</span>))}
    </>
  );
}

function model(d: MonthData, stores: Store[], store: string) {
  const today = kstToday();
  const { ym } = d;
  const now = ym === today.slice(0, 7);
  const n = lastDay(ym);
  const upto = now ? Number(today.slice(8)) : n;
  const days = Array.from({ length: n }, (_, i) => `${ym}-${String(i + 1).padStart(2, '0')}`);
  const pym = addYm(ym, -1);
  const all = d.cur.filter(isIn);
  const pAll = d.prev.filter((o) => isIn(o) && (!now || Number(o.orderDate.slice(8)) <= upto));
  const mine = (o: Order) => !store || o.storeId === store;
  const sel = all.filter(mine);
  const pSel = pAll.filter(mine);
  const amt = sum(sel.map((o) => o.total));
  const pAmt = sum(pSel.map((o) => o.total));
  const totalAll = sum(all.map((o) => o.total));

  const daily = days.map((day) => {
    const os = sel.filter((o) => o.orderDate === day);
    const by = new Map<string, number>();
    os.forEach((o) => by.set(o.storeId, (by.get(o.storeId) ?? 0) + o.total));
    return { day, amt: sum(os.map((o) => o.total)), n: os.length, by, fut: day > today };
  });

  const open = openStores(stores);
  const ids = new Set(open.map((s) => s.id));
  const rows = open
    .map((s) => {
      const os = all.filter((o) => o.storeId === s.id);
      const ps = pAll.filter((o) => o.storeId === s.id);
      const on = new Set(os.map((o) => o.orderDate));
      const deadOn = new Set(d.cur.filter((o) => o.storeId === s.id && isDead(o)).map((o) => o.orderDate));
      return {
        s,
        amt: sum(os.map((o) => o.total)),
        n: os.length,
        pAmt: sum(ps.map((o) => o.total)),
        on,
        deadOn,
        last: os.reduce<string | null>((a, o) => (!a || o.orderDate > a ? o.orderDate : a), null),
      };
    })
    .sort((a, b) => b.amt - a.amt);
  const etc = all.filter((o) => !ids.has(o.storeId));

  const items = new Map<string, { q: number; a: number; u: string | null }>();
  sel.forEach((o) =>
    o.items.forEach((i) => {
      const x = items.get(i.name) ?? { q: 0, a: 0, u: i.unit };
      x.q += i.qty;
      x.a += i.amount;
      items.set(i.name, x);
    }),
  );

  return {
    ym,
    now,
    upto,
    days,
    today,
    m: Number(ym.slice(5)),
    pm: Number(pym.slice(5)),
    sel,
    amt,
    pAmt,
    totalAll,
    count: sel.length,
    pCount: pSel.length,
    jette: sel.filter((o) => o.source === 'JETTE').length,
    daily,
    rows,
    ordered: rows.filter((r) => r.n).length,
    etc: { n: etc.length, amt: sum(etc.map((o) => o.total)) },
    items: [...items.entries()].sort((a, b) => b[1].a - a[1].a),
    srow: rows.find((r) => r.s.id === store),
  };
}
type M = ReturnType<typeof model>;

/* ---------- 같은 내용을 윗부분 오른쪽(hero) 또는 아래 패널로 ---------- */
function Part({ hero, title, note, actions, children, className = '' }: { hero: boolean; title: string; note?: ReactNode; actions?: ReactNode; children: ReactNode; className?: string }) {
  if (!hero)
    return (
      <TbPanel title={title} note={note} actions={actions} className={className}>
        {children}
      </TbPanel>
    );
  return (
    <div className={`tb-hero-c ${className}`}>
      <header className="tb-sec-h">
        <h2>{title}</h2>
        {note ? <p>{note}</p> : null}
        {actions ? <div className="tb-sec-a">{actions}</div> : null}
      </header>
      {children}
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function MonthK({ m }: { m: M }) {
  const span = m.now ? `${m.m}월 1~${m.upto}일` : `${m.m}월`;
  const pspan = m.now ? `${m.pm}월 1~${m.upto}일` : `${m.pm}월`;
  const r = m.srow;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        {r ? `${storeShort(r.s.name)} · ` : ''}
        {span} 발주 금액
      </p>
      {m.count ? (
        <p className="tb-hero-v">
          <Won v={m.amt} />
        </p>
      ) : (
        <p className="tb-hero-v tb-logi-none">없어요</p>
      )}
      <p className="tb-hero-d">
        <TbDelta v={pct(m.amt, m.pAmt)} chip />
        <span>{pspan} 대비</span>
      </p>
      <dl className="tb-kv">
        <div>
          <dt>발주 건수</dt>
          <dd>
            <span>전월 {fmt(m.pCount)}건</span>
            {fmt(m.count)}건
          </dd>
        </div>
        {r ? (
          <>
            <div>
              <dt>전체에서 차지</dt>
              <dd>{m.totalAll ? `${((r.amt / m.totalAll) * 100).toFixed(1)}%` : '–'}</dd>
            </div>
            <div>
              <dt>발주한 날</dt>
              <dd>
                <span>{m.upto}일 중</span>
                {r.on.size}일
              </dd>
            </div>
            <div>
              <dt>마지막 발주</dt>
              <dd>{r.last ? dayL(r.last) : '이번 달 없어요'}</dd>
            </div>
          </>
        ) : (
          <>
            <div>
              <dt>발주한 매장</dt>
              <dd>
                {m.ordered} / {m.rows.length}곳
              </dd>
            </div>
            <div>
              <dt>하루 평균</dt>
              <dd>{m.count ? manW(Math.round(m.amt / m.upto)) : '–'}</dd>
            </div>
          </>
        )}
        <div>
          <dt>제때 연동</dt>
          <dd>
            <span>매일 자동 수집</span>
            {fmt(m.jette)}건
          </dd>
        </div>
        <div>
          <dt>물류 수익</dt>
          <dd>
            <Link className="tb-link" href="/acct?tab=logiprof">
              회계에서 보기
            </Link>
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- A: 매장별 금액 ---------- */
function Rank({ m, hero, store, setStore }: View) {
  const max = Math.max(1, ...m.rows.map((r) => Math.max(r.amt, r.pAmt)));
  return (
    <Part
      hero={hero}
      title="매장별 발주 금액"
      note={`${m.ordered} / ${m.rows.length}곳 발주 · 누르면 그 매장만 봐요`}
      actions={
        <span className="tb-legend">
          <span>
            <i className="tb-sw tb-logi-k-bar" />
            {m.now ? '이번 달' : `${m.m}월`}
          </span>
          <span>
            <i className="tb-logi-k-tick" />
            {m.now ? '전월 같은 기간' : `${m.pm}월`}
          </span>
        </span>
      }
    >
      <ol className="tb-logi-rk">
        {m.rows.map((r, i) => (
          <li key={r.s.id}>
            <button type="button" aria-pressed={store === r.s.id} onClick={() => setStore(store === r.s.id ? '' : r.s.id)}>
              <span className="i">{i + 1}</span>
              <span className="n">{storeShort(r.s.name)}</span>
              <span className="b">
                {r.amt ? <i style={{ width: `${(r.amt / max) * 100}%` }} /> : null}
                {r.pAmt ? <em style={{ left: `${(r.pAmt / max) * 100}%` }} title={`${m.now ? '전월 같은 기간' : `${m.pm}월`} ${manW(r.pAmt)}`} /> : null}
              </span>
              <span className={`v ${r.n ? '' : 'is-none'}`}>{r.n ? manW(r.amt) : '이번 달 없음'}</span>
              <span className="c">{r.n ? `${r.n}건` : ''}</span>
              <span className="p">{r.n && m.totalAll ? `${((r.amt / m.totalAll) * 100).toFixed(1)}%` : ''}</span>
            </button>
          </li>
        ))}
      </ol>
      {m.etc.n ? (
        <p className="tb-logi-rk-x">
          그 밖에 취급점 · 오픈 준비 매장 {fmt(m.etc.n)}건 · {manW(m.etc.amt)}
        </p>
      ) : null}
    </Part>
  );
}

/* ---------- B: 매장 × 날짜 ---------- */
function Grid({ m, hero, store, setStore }: View) {
  const st = { '--n': m.days.length } as CSSProperties;
  return (
    <Part
      hero={hero}
      title="매장 × 날짜"
      note="칸 하나 = 하루 · 빈 칸은 발주가 없던 날"
      className="tb-logi-gridp"
      actions={
        <span className="tb-legend">
          <span>
            <i className="tb-sw tb-logi-k-in" />
            발주
          </span>
          <span>
            <i className="tb-sw tb-logi-k-dead" />
            반려 · 취소만
          </span>
          <span>
            <i className="tb-sw tb-logi-k-no" />
            없음
          </span>
        </span>
      }
    >
      <div className="tb-logi-grid" style={st} role="table" aria-label={`${m.m}월 매장별 발주한 날`}>
        <div className="r is-h" role="row">
          <span role="columnheader" className="n">
            매장
          </span>
          {m.days.map((d) => (
            <span key={d} role="columnheader" className={`d ${dow(d) === 0 || dow(d) === 6 ? 'we' : ''} ${d === m.today ? 'now' : ''}`}>
              {Number(d.slice(8))}
            </span>
          ))}
          <span role="columnheader" className="v">
            날수
          </span>
        </div>
        {m.rows.map((r) => (
          <div key={r.s.id} role="row" className={`r ${store === r.s.id ? 'is-sel' : ''}`}>
            <span role="rowheader" className="n">
              <button type="button" aria-pressed={store === r.s.id} onClick={() => setStore(store === r.s.id ? '' : r.s.id)}>
                {storeShort(r.s.name)}
              </button>
            </span>
            {m.days.map((d) => {
              const x = d > m.today ? 'fut' : r.on.has(d) ? 'in' : r.deadOn.has(d) ? 'dead' : 'no';
              return (
                <span key={d} role="cell" className={`c is-${x} ${d === m.today ? 'now' : ''}`} title={`${dayL(d)} ${x === 'in' ? '발주' : x === 'dead' ? '반려 · 취소만' : x === 'fut' ? '' : '없음'}`}>
                  <i />
                </span>
              );
            })}
            <span role="cell" className="v">
              {r.on.size}일
            </span>
          </div>
        ))}
      </div>
    </Part>
  );
}

/* ---------- C: 일별 막대 ---------- */
function Daily({ m, hero, stores }: View & { stores: Store[] }) {
  const [hov, setHov] = useState<number | null>(null);
  const max = Math.max(1, ...m.daily.map((d) => d.amt));
  const live = m.daily.filter((d) => !d.fut);
  const avg = live.length ? sum(live.map((d) => d.amt)) / live.length : 0;
  const st = { '--n': m.days.length } as CSSProperties;
  const h = hov == null ? null : m.daily[hov];
  const top = h
    ? [...h.by.entries()]
        .sort((a, b) => b[1] - a[1])
        .slice(0, 3)
        .map(([id, v]) => `${storeShort(stores.find((s) => s.id === id)?.name ?? '기타')} ${manW(v)}`)
    : [];
  return (
    <Part
      hero={hero}
      className="tb-logi-daily"
      title="날짜별 발주 금액"
      note={`하루 평균 ${manW(Math.round(avg))} · 막대에 올리면 매장별`}
      actions={
        <span className="tb-legend">
          <span>
            <i className="tb-sw tb-logi-k-bar" />
            하루 금액
          </span>
          <span>
            <i className="tb-logi-k-avg" />
            평균
          </span>
        </span>
      }
    >
      <div className="tb-logi-dbar" style={st} onMouseLeave={() => setHov(null)}>
        <div className="p">
          {avg ? <i className="avg" style={{ bottom: `${(avg / max) * 100}%` }} /> : null}
          {m.daily.map((d, i) => (
            <button
              key={d.day}
              type="button"
              className={`c ${d.day === m.today ? 'now' : ''} ${d.fut ? 'fut' : ''} ${hov === i ? 'on' : ''}`}
              aria-label={`${dayL(d.day)} ${d.n ? `${manW(d.amt)} · ${d.n}건` : '발주 없음'}`}
              onMouseEnter={() => setHov(i)}
              onFocus={() => setHov(i)}
              onBlur={() => setHov(null)}
            >
              <i style={{ height: d.amt ? `${Math.max(2, (d.amt / max) * 100)}%` : 0 }} />
            </button>
          ))}
          {h ? (
            <div className={`tip ${hov! > m.days.length / 2 ? 'is-l' : ''}`} style={{ left: `${((hov! + 0.5) / m.days.length) * 100}%` }} role="status">
              <b>{dayL(h.day)}</b>
              <span>{h.n ? `${manW(h.amt)} · ${h.n}건` : h.fut ? '아직 안 온 날' : '발주 없음'}</span>
              {top.map((t) => (
                <em key={t}>{t}</em>
              ))}
            </div>
          ) : null}
        </div>
        <div className="x" aria-hidden="true">
          {m.days.map((d) => {
            const n = Number(d.slice(8));
            // 1일 · 5일 단위 + 오늘. 오늘 바로 옆 날짜는 글자가 붙어 보여서 뺀다
            const tn = m.now ? Number(m.today.slice(8)) : -9;
            const show = d === m.today || ((n === 1 || n % 5 === 0) && Math.abs(n - tn) > 1);
            return (
              <span key={d} className={`${d === m.today ? 'now' : ''} ${dow(d) === 0 || dow(d) === 6 ? 'we' : ''}`}>
                {show ? (d === m.today ? '오늘' : n) : ''}
              </span>
            );
          })}
        </div>
      </div>
    </Part>
  );
}

/* ---------- 품목별 발주량 ---------- */
function Items({ m }: { m: M }) {
  const max = Math.max(1, ...m.items.map(([, v]) => v.a));
  const tot = sum(m.items.map(([, v]) => v.a));
  return (
    <TbPanel title="품목별 발주량" note={`${m.items.length}가지 · 금액 많은 순`}>
      {m.items.length ? (
        <ul className="tb-logi-pick">
          {m.items.map(([n, v]) => (
            <li key={n}>
              <span className="n">{n}</span>
              <span className="b">
                <i style={{ width: `${Math.max(1, (v.a / max) * 100)}%` }} />
              </span>
              <span className="q">
                {fmt(v.q)}
                <em>{v.u ?? '개'}</em>
              </span>
              <span className="v">{manW(v.a)}</span>
              <span className="p">{tot ? `${((v.a / tot) * 100).toFixed(1)}%` : ''}</span>
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">이 달에 들어온 품목이 없어요</p>
      )}
    </TbPanel>
  );
}

type View = { m: M; hero: boolean; store: string; setStore: (id: string) => void };

export function MonthN({ ym, setYm, stores, rev }: { ym: string; setYm: (ym: string) => void; stores: Store[] | null; rev: number }) {
  const v = useOption('logi_month');
  const [data, setData] = useState<MonthData | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [store, setStore] = useState('');
  const [again, setAgain] = useState(0);

  useEffect(() => {
    let live = true;
    setErr(null);
    Promise.all([api<{ orders: Order[] }>(monthRange(ym)), api<{ orders: Order[] }>(monthRange(addYm(ym, -1)))])
      .then(([a, b]) => live && setData({ ym, cur: a.orders, prev: b.orders }))
      .catch((e: Error) => live && setErr(e.message));
    return () => {
      live = false;
    };
  }, [ym, rev, again]);

  const nowYm = kstNowYm();
  const [y, mm] = ym.split('-').map(Number);
  const opts: TbOption[] = [
    { value: '', label: '전체 매장' },
    ...brandStores(stores ?? []).map((s) => ({ value: s.id, label: storeShort(s.name), hint: s.status === 'PREPARING' ? '오픈 준비' : undefined })),
  ];
  const ctl = (
    <div className="tb-ctl">
      <TbStepper prev="이전 달" next="다음 달" onPrev={() => setYm(addYm(ym, -1))} onNext={() => setYm(addYm(ym, 1))} nextOff={ym >= nowYm}>
        {y}년 {mm}월
      </TbStepper>
      <TbSelect label="매장" value={store} options={opts} onChange={setStore} searchable />
      <span className="tb-logi-ctl-n">취소 · 반려 · 저장만 한 발주는 빼고 셌어요</span>
    </div>
  );

  if (!data || data.ym !== ym || !stores) {
    return (
      <div className="tb-stack tb-logi-month">
        {ctl}
        {err ? (
          <TbPanel title="월 발주 현황">
            <p className="tb-empty">
              발주를 불러오지 못했어요 ({err}).{' '}
              <button type="button" className="tb-link" onClick={() => setAgain((n) => n + 1)}>
                다시 불러오기
              </button>
            </p>
          </TbPanel>
        ) : (
          <SkWrap label="월 발주 현황을 불러오는 중" className="sk-page">
            <SkKpis n={4} />
            <SkChart h={200} bars={20} />
          </SkWrap>
        )}
      </div>
    );
  }

  const m = model(data, stores, store);
  if (!m.totalAll)
    return (
      <div className="tb-stack tb-logi-month">
        {ctl}
        <TbPanel title={`${mm}월 발주`}>
          <p className="tb-empty">이 달 발주가 없어요</p>
        </TbPanel>
      </div>
    );

  const kind = v === 'b' ? 'grid' : v === 'c' ? 'daily' : 'rank';
  const view = (k: string, hero: boolean) => {
    const p = { m, hero, store, setStore };
    return k === 'grid' ? <Grid key={k} {...p} /> : k === 'daily' ? <Daily key={k} {...p} stores={stores} /> : <Rank key={k} {...p} />;
  };
  const rest = ['daily', 'rank', 'grid'].filter((k) => k !== kind);
  return (
    <div className="tb-stack tb-logi-month">
      {ctl}
      <TbPanel className="tb-hero tb-logi-hero">
        <MonthK m={m} />
        {view(kind, true)}
      </TbPanel>
      {rest.map((k) => view(k, false))}
      <Items m={m} />
      <p className="tb-foot">
        금액은 점주가 내는 값(부가세 포함)이에요. 앱 발주와 제때 발주를 합쳤어요. 물류 수익(원가 · 마진)은 회계 → 물류 수익에서 봐요.
      </p>
    </div>
  );
}
