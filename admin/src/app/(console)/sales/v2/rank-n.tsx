'use client';

import { useState } from 'react';
import { Icon, TbDelta, TbPanel, TbSelect, TbStepper, TbTag, SkTable, type TbOption } from '@the-besir/ui';
import { storeShort } from '@/design/brand';
import { addDays, addYm, dailyOf, dayxOf, fmt, man, sum, today, ymNow, type SalesData, type SetSub, type Sub } from '../sales-data';
import { menuModel } from '../menu';
import { rkAmt, rkMenuRows, rkNav, rkPeriod, rkShift } from '../rank';
import { Won } from './month';

/* =====================================================================
 * 매출 순위 2차: 월 · 연매출 2차와 같은 틀.
 *   조절 줄: 매장 순위 | 메뉴 순위 · 일 | 월 | 년 · 기간
 *   매장 순위: ① 기간 전체 큰 숫자 | 상위 3곳
 *             ② 순위 줄 (막대 · 매출 · 비중 · 지난 기간 대비 · 작년 대비 · 순위 변동)
 *   메뉴 순위: 매장 · 분류 · 매출순/수량순 → 순위 줄
 * 계산은 기존 rank.tsx 와 같다. 금액은 만원 단위.
 * ===================================================================== */

type P = { data: SalesData; sub: Sub; set: SetSub };
const won = (v: number) => man(Math.round(v));
const DOW = '일월화수목금토';
const pct = (a: number | null | undefined, b: number | null | undefined) => (a == null || !b ? null : (a / b - 1) * 100);

function periodOf(data: SalesData, sub: Sub) {
  const what = (sub.rkWhat as string) || 'store';
  const unit = (sub.rkUnit as string) || 'day';
  const td = today();
  const R = [...dailyOf(data, addYm(ymNow(), -1)), ...dailyOf(data, ymNow())];
  const lastD = R.map((r) => r.date).filter((d) => d <= td).sort().pop() || td;
  const lastMx = [...dayxOf(data, addYm(ymNow(), -1)), ...dayxOf(data, ymNow())].filter((r) => r.top.length).map((r) => r.date).sort().pop();
  const defKey = unit === 'day' ? (what === 'menu' && lastMx ? lastMx : lastD) : unit === 'month' ? ymNow() : td.slice(0, 4);
  let key = (sub['rk_' + unit] as string) || defKey;
  if (key > defKey) key = defKey;
  const [from, to] = rkPeriod(unit, key);
  const partial = (unit === 'month' && key === ymNow()) || (unit === 'year' && key === td.slice(0, 4)) || (unit === 'day' && dailyOf(data, key.slice(0, 7)).some((r) => r.date === key && r.live));
  const label =
    unit === 'day'
      ? `${Number(key.slice(5, 7))}월 ${Number(key.slice(8))}일 (${DOW[new Date(key + 'T12:00:00+09:00').getDay()]})`
      : unit === 'month'
        ? `${key.slice(0, 4)}년 ${Number(key.slice(5))}월`
        : `${key}년`;
  const pName = unit === 'day' ? '지난주 같은 요일' : unit === 'month' ? (partial ? '지난달 같은 기간' : '지난달') : partial ? '작년 같은 기간' : '작년';
  /** 좁은 머리글용 짧은 이름 */
  const pShort = unit === 'day' ? '지난주' : unit === 'month' ? '지난달' : '작년';
  return { what, unit, key, defKey, from, to, partial, label, pName, pShort };
}
type Per = ReturnType<typeof periodOf>;

/* ---------- 조절 줄: 무엇 → 단위 → 기간 ---------- */
function Controls({ p, set }: { p: Per; set: SetSub }) {
  const unitName = p.unit === 'day' ? '날' : p.unit === 'month' ? '달' : '해';
  return (
    <div className="tb-ctl">
      <div className="tb-chips" role="group" aria-label="순위 종류">
        {[['store', '매장 순위'], ['menu', '메뉴 순위']].map(([k, l]) => (
          <button key={k} type="button" className="tb-chip" aria-pressed={p.what === k} onClick={() => set({ rkWhat: k })}>{l}</button>
        ))}
      </div>
      <div className="tb-chips" role="group" aria-label="기간 단위">
        {[['day', '일'], ['month', '월'], ['year', '년']].map(([k, l]) => (
          <button key={k} type="button" className="tb-chip" aria-pressed={p.unit === k} onClick={() => set({ rkUnit: k })}>{l}</button>
        ))}
      </div>
      <TbStepper prev={`이전 ${unitName}`} next={`다음 ${unitName}`} nextOff={p.key >= p.defKey} onPrev={() => set({ ['rk_' + p.unit]: rkNav(p.unit, p.key, -1) })} onNext={() => set({ ['rk_' + p.unit]: rkNav(p.unit, p.key, 1) })}>
        {p.label}
      </TbStepper>
      {p.key !== p.defKey ? (
        <button type="button" className="tb-btn" onClick={() => set({ ['rk_' + p.unit]: '' })}>
          {p.unit === 'day' ? '최근' : p.unit === 'month' ? '이번 달' : '올해'}
        </button>
      ) : null}
    </div>
  );
}

/** 순위 변동: ▲2 · ▼1 · – · 새로 */
function Move({ r, pr }: { r: number; pr?: number }) {
  if (pr == null) return <span className="tb-mv is-new">새로</span>;
  const d = pr - r;
  return d > 0 ? <span className="tb-mv is-up">▲{d}</span> : d < 0 ? <span className="tb-mv is-down">▼{-d}</span> : <span className="tb-mv">–</span>;
}

/* =================== 매장 순위 =================== */
type SR = { n: string; v: number; r: number; pr?: number; pv?: number; yv?: number; chg: number | null };

function storeModel(data: SalesData, p: Per) {
  const cur = rkAmt(data, p.from, p.to);
  const [pf, pt] = rkShift(p.unit, p.from, p.to, -1);
  const prev = rkAmt(data, pf, pt);
  const yo = p.unit === 'year' ? null : p.unit === 'day' ? rkAmt(data, addDays(p.from, -364), addDays(p.to, -364)) : rkAmt(data, ...rkShift('year', p.from, p.to, -1));
  if (!cur || !prev || yo === undefined) return undefined;
  const prk: Record<string, number> = {};
  Object.entries(prev).sort((a, b) => b[1] - a[1]).forEach(([n], i) => (prk[n] = i + 1));
  const rows: SR[] = Object.entries(cur)
    .sort((a, b) => b[1] - a[1])
    .map(([n, v], i) => ({ n, v, r: i + 1, pr: prk[n], pv: prev[n], yv: yo?.[n], chg: pct(v, prev[n]) }));
  const tot = sum(rows.map((x) => x.v));
  const ptot = sum(rows.map((x) => x.pv ?? 0));
  return { rows, tot, ptot, hasYo: !!yo, prevN: Object.keys(prev).length };
}
type SM = NonNullable<ReturnType<typeof storeModel>>;

function StoreK({ p, s }: { p: Per; s: SM }) {
  const { rows, tot } = s;
  const last = rows[rows.length - 1];
  const moved = rows.filter((x) => x.pr != null && x.pr !== x.r).length;
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">
        {p.label} 전체 매출{p.partial ? <TbTag tone="accent">진행 중</TbTag> : null}
      </p>
      <p className="tb-hero-v">
        <Won v={tot} />
      </p>
      <p className="tb-hero-d">
        <TbDelta chip v={pct(tot, s.ptot)} />
        <span>{p.pName} 대비</span>
      </p>
      <dl className="tb-kv">
        <div>
          <dt>1위</dt>
          <dd><span>{storeShort(rows[0].n)}</span>{won(rows[0].v)}</dd>
        </div>
        <div>
          <dt>매장 평균</dt>
          <dd>{won(tot / rows.length)}</dd>
        </div>
        <div>
          <dt>1위와 마지막 차이</dt>
          <dd>{rows.length > 1 ? <><span>{storeShort(last.n)}</span>{(rows[0].v / Math.max(0.1, last.v)).toFixed(1)}배</> : '—'}</dd>
        </div>
        <div>
          <dt>순위가 바뀐 매장</dt>
          <dd>{moved}곳</dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 오른쪽 A: 상위 3곳 ---------- */
function Top3({ p, s }: { p: Per; s: SM }) {
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>상위 3곳</h2>
        <p>{p.pName}와 비교</p>
      </header>
      <div className="tb-top3">
        {s.rows.slice(0, 3).map((x) => (
          <div key={x.n} className="tb-top3-c">
            <p className="r">{x.r}위 <Move r={x.r} pr={x.pr} /></p>
            <p className="n">{storeShort(x.n)}</p>
            <p className="v"><Won v={x.v} /></p>
            <span className="tb-st-b"><i style={{ width: `${((x.v / s.rows[0].v) * 100).toFixed(1)}%` }} /></span>
            <p className="s">
              <span>비중 {((x.v / s.tot) * 100).toFixed(1)}%</span>
              <TbDelta v={x.chg} />
            </p>
          </div>
        ))}
      </div>
      {s.rows.length > 3 ? <p className="tb-top3-f">4위부터는 아래 순위에서 볼 수 있어요</p> : null}
    </div>
  );
}

function StoreRows({ p, s, data }: { p: Per; s: SM; data: SalesData }) {
  const mx = s.rows[0].v;
  const liveOf = (n: string) => p.unit === 'day' && dailyOf(data, p.from.slice(0, 7)).some((r) => r.live && r.store === n && r.date === p.from);
  // 모든 매장이 잠정이면 줄마다 붙이지 않고 제목 옆에 한 번만 적는다
  const allLive = s.rows.every((x) => liveOf(x.n));
  return (
    <TbPanel title={`${p.label} 매장 순위`} note={`${s.rows.length}개 매장 · 순위 변동은 ${p.pName} 순위와 비교${allLive ? ' · 지금까지 모은 값(잠정)' : ''}`}>
      <div className={`tb-st tb-rk ${s.hasYo ? '' : 'no-yo'}`} role="table" aria-label={`${p.label} 매장 순위`}>
        <div className="tb-st-h" role="row">
          <span role="columnheader">순위</span>
          <span role="columnheader">매장</span>
          <span role="columnheader" />
          <span role="columnheader" className="r">매출</span>
          <span role="columnheader" className="r">비중</span>
          <span role="columnheader" className="r">{p.pShort} 대비</span>
          {s.hasYo ? <span role="columnheader" className="r">작년 대비</span> : null}
          <span role="columnheader" className="r">변동</span>
        </div>
        {s.rows.map((x) => {
          const st = data.stores?.find((q) => q.name === x.n);
          return (
            <div key={x.n} className={`tb-st-r ${x.r <= 3 ? 'is-top' : ''}`} role="row">
              <span className="tb-st-i" role="cell">{x.r}</span>
              <span className="tb-st-n" role="cell">
                {storeShort(x.n)}
                {st?.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
                {!allLive && liveOf(x.n) ? <TbTag>잠정</TbTag> : null}
              </span>
              <span className="tb-st-b" role="cell"><i style={{ width: `${((x.v / mx) * 100).toFixed(1)}%` }} /></span>
              <span className="tb-st-v" role="cell">{won(x.v)}</span>
              <span className="tb-st-s" role="cell">{((x.v / s.tot) * 100).toFixed(1)}%</span>
              <span className="tb-st-d" role="cell"><TbDelta chip v={x.chg} /></span>
              {s.hasYo ? <span className="tb-st-d" role="cell"><TbDelta v={pct(x.v, x.yv)} /></span> : null}
              <span className="tb-st-d" role="cell"><Move r={x.r} pr={x.pr} /></span>
            </div>
          );
        })}
      </div>
      <p className="tb-foot">
        {p.unit === 'day'
          ? '하루 매출 기준. 작년 대비는 52주 전 같은 요일. 오늘 · 어제는 실시간으로 모은 값(잠정)일 수 있어요.'
          : p.partial
            ? p.unit === 'month'
              ? '이번 달은 오늘까지, 비교는 지난달 · 작년 같은 날짜까지예요.'
              : '올해는 오늘까지, 비교는 작년 같은 날짜까지예요.'
            : '끝난 달은 월매출 값 기준이에요.'}{' '}
        기록이 없는 매장은 빠져요.
      </p>
    </TbPanel>
  );
}

function Stores({ p, data }: { p: Per; data: SalesData }) {
  const s = storeModel(data, p);
  if (!s) return <SkTable rows={8} cols={4} label="매장 순위를 불러오는 중" />;
  if (!s.rows.length) return <TbPanel title={`${p.label} 매장 순위`}><p className="tb-empty">{p.label}에 기록된 매출이 없어요</p></TbPanel>;
  return (
    <>
      <TbPanel className="tb-hero">
        <StoreK p={p} s={s} />
        <Top3 p={p} s={s} />
      </TbPanel>
      <StoreRows p={p} s={s} data={data} />
    </>
  );
}

/* =================== 메뉴 순위 =================== */
const GROUPS = ['메인(쭈꾸미)', '볶음밥', '사이드', '추가·사리', '주류', '음료'];
function Menus({ p, data, sub, set }: { p: Per; data: SalesData; sub: Sub; set: SetSub }) {
  const [all, setAll] = useState(false);
  const M = menuModel(data);
  if (M === undefined) return <SkTable rows={8} cols={4} label="메뉴 판매 데이터를 불러오는 중" />;
  if (!M) return <TbPanel title="메뉴 순위"><p className="tb-empty">메뉴 데이터를 읽지 못했어요 (서버 응답 오류)</p></TbPanel>;
  const { st, grp, by, val, rows, prev, prk } = rkMenuRows(data, sub, M, p.unit, p.key, p.from, p.to, p.partial);
  const pName = p.partial && p.unit !== 'day' ? (p.unit === 'month' ? '지난달 (같은 일수 환산)' : '작년 같은 기간') : p.pName;
  const options: TbOption[] = [{ value: '전체', label: '전체 매장' }, ...M.stores.map((s) => ({ value: s, label: storeShort(s) }))];
  const tq = sum(rows.map(([, x]) => x.q)), ta = sum(rows.map(([, x]) => x.a));
  const mx = rows.length ? val(rows[0][1]) : 1;
  const N = all ? rows.length : Math.min(30, rows.length);
  return (
    <TbPanel
      title={`${p.label} 메뉴 ${by === 'q' ? '수량' : '매출'} 순위`}
      note={rows.length ? `${rows.length}개 메뉴 · ${fmt(tq)}개 · ${man(Math.round(ta))} · 대비는 ${pName}` : undefined}
    >
      <div className="tb-rk-ctl">
        <TbSelect label="매장" value={st} options={options} onChange={(v) => set({ rkSt: v })} searchable />
        <div className="tb-chips" role="group" aria-label="분류">
          {[['', '전체 메뉴'], ...GROUPS.map((g) => [g, g.replace('(쭈꾸미)', '')])].map(([k, l]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={grp === k} onClick={() => set({ rkG: k })}>{l}</button>
          ))}
        </div>
        <div className="tb-chips" role="group" aria-label="정렬">
          {[['a', '매출순'], ['q', '수량순']].map(([k, l]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={by === k} onClick={() => set({ rkBy: k })}>{l}</button>
          ))}
        </div>
      </div>
      {rows.length ? (
        <div className="tb-st tb-rk tb-rk-m" role="table" aria-label="메뉴 순위">
          <div className="tb-st-h" role="row">
            <span role="columnheader">순위</span>
            <span role="columnheader">메뉴</span>
            <span role="columnheader" />
            <span role="columnheader" className="r">{by === 'q' ? '수량' : '매출'}</span>
            <span role="columnheader" className="r">{by === 'q' ? '매출' : '수량'}</span>
            <span role="columnheader" className="r">비중</span>
            <span role="columnheader" className="r">{p.pShort} 대비</span>
            <span role="columnheader" className="r">변동</span>
          </div>
          {rows.slice(0, N).map(([n, x], i) => {
            const main = by === 'q' ? `${fmt(x.q)}개` : won(x.a);
            const side = by === 'q' ? won(x.a) : `${fmt(x.q)}개`;
            return (
              <div key={n} className={`tb-st-r ${i < 3 ? 'is-top' : ''}`} role="row">
                <span className="tb-st-i" role="cell">{i + 1}</span>
                <span className="tb-st-n" role="cell" title={n}>{n}<em>{(x.g || '').replace('(쭈꾸미)', '')}</em></span>
                <span className="tb-st-b" role="cell"><i style={{ width: `${((val(x) / mx) * 100).toFixed(1)}%` }} /></span>
                <span className="tb-st-v" role="cell">{main}</span>
                <span className="tb-st-t" role="cell">{side}</span>
                <span className="tb-st-s" role="cell">{((val(x) / (by === 'q' ? tq : ta)) * 100).toFixed(1)}%</span>
                <span className="tb-st-d" role="cell"><TbDelta chip v={pct(val(x), prev[n] ? val(prev[n]) : null)} /></span>
                <span className="tb-st-d" role="cell"><Move r={i + 1} pr={prk[n]} /></span>
              </div>
            );
          })}
        </div>
      ) : (
        <p className="tb-empty">{p.label} 메뉴 판매 기록이 없어요{p.unit === 'day' ? ' (POS 연동 매장만 일별 메뉴가 있어요)' : ''}</p>
      )}
      {rows.length > 30 ? (
        <button type="button" className={`tb-more ${all ? 'is-open' : ''}`} aria-expanded={all} onClick={() => setAll((v) => !v)}>
          {all ? '30위까지만 보기' : `${rows.length}개 모두 보기`}
          <Icon name="chevD" size={16} />
        </button>
      ) : null}
      <p className="tb-foot">
        {p.unit === 'day' ? '일별은 POS가 연동된 매장의 그날 많이 팔린 메뉴(매장별 상위 12개) 기준이에요.' : `POS 상품별 매출(월 단위) 기준${p.partial ? ', 진행 중인 기간은 지금까지 들어온 데이터만 있어요.' : '이에요.'}`}{' '}
        옵션(0원) · 배달료 · 리뷰이벤트는 &quot;전체 메뉴&quot;에서 빠져요.
      </p>
    </TbPanel>
  );
}

export function RankN({ data, sub, set }: P) {
  const p = periodOf(data, sub);
  return (
    <div className="tb-stack tb-sales">
      <Controls p={p} set={set} />
      {p.what === 'store' ? <Stores p={p} data={data} /> : <Menus p={p} data={data} sub={sub} set={set} />}
    </div>
  );
}
