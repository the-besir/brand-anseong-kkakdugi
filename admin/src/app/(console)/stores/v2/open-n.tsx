'use client';

import { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import { TbPanel, TbSelect, TbTag, type TbOption } from '@the-besir/ui';
import { useOption } from '@/design/options';
import { Ico, Lv, StLv } from './parts';
import { CBar, StoreSheet, type Can } from './sheet-n';
import {
  STATUS_LABEL,
  TILE,
  cityOf,
  contractOf,
  dot,
  hit,
  leftText,
  md,
  missingOf,
  needIds,
  placeOf,
  regionOf,
  short,
  todosOf,
  type Store,
  type Todo,
} from './model';

/* =====================================================================
 * 매장 2차 · 운영 탭: "지금 챙길 매장이 어디인가"를 먼저, 그다음 매장 하나를 빨리 찾아 보기.
 *   ① 윗부분 왼쪽: 문 연 매장 수(큰 숫자) · 챙길 매장 · 상태 막대 · 직영/가맹 · 오픈 준비 · 계약 만료 · 시 · 도
 *      윗부분 오른쪽(stores_top): A 챙길 매장 · B 지역 판 · C 문 연 해
 *   ② 매장 목록: 찾기 · 칩 · 지역 · 정렬 → (stores_list) A 목록 + 옆 상세 · B 지역별 묶음
 * ===================================================================== */

type F = 'all' | 'DIRECT' | 'FRANCHISE' | 'PREPARING' | 'need';
type Sort = 'code' | 'name' | 'end';

export function OpenN({
  list,
  all,
  td,
  can,
  canWrite,
  onShow,
  onEdit,
  onAdd,
}: {
  /** 이 탭 매장 (직영 · 가맹, 폐업 뺌) */
  list: Store[];
  /** 거래처 · 폐업까지 전부 (문 연 해 그림에만) */
  all: Store[];
  td: string;
  can: Can;
  canWrite: boolean;
  onShow: (s: Store) => void;
  onEdit: (s: Store) => void;
  onAdd: () => void;
}) {
  const top = useOption('stores_top');
  const lv = useOption('stores_list');
  const todos = useMemo(() => todosOf(list, td), [list, td]);
  const need = useMemo(() => needIds(todos), [todos]);
  const [q, setQ] = useState('');
  const [f, setF] = useState<F>('all');
  const [region, setRegion] = useState('');
  const [sort, setSort] = useState<Sort>('code');

  if (!list.length)
    return (
      <TbPanel title="매장">
        <p className="tb-empty tb-stores-empty">
          아직 등록한 직영 · 가맹 매장이 없어요.
          {canWrite ? (
            <button type="button" className="tb-btn tb-btn-pri" onClick={onAdd}>
              <Ico n="plus" />
              매장 추가
            </button>
          ) : null}
        </p>
      </TbPanel>
    );

  return (
    <div className="tb-stack tb-stores-x">
      <TbPanel className="tb-hero tb-stores-hero">
        <HeroK list={list} todos={todos} need={need.size} />
        {top === 'b' ? (
          <TopGeo list={list} region={region} setRegion={setRegion} onShow={onShow} td={td} />
        ) : top === 'c' ? (
          <TopYears all={all} td={td} onShow={onShow} />
        ) : (
          <TopTodo todos={todos} can={can} canWrite={canWrite} onShow={onShow} onEdit={onEdit} />
        )}
      </TbPanel>
      <Directory
        v={lv}
        list={list}
        need={need}
        td={td}
        can={can}
        canWrite={canWrite}
        q={q}
        setQ={setQ}
        f={f}
        setF={setF}
        region={region}
        setRegion={setRegion}
        sort={sort}
        setSort={setSort}
        onShow={onShow}
        onEdit={onEdit}
      />
      <p className="tb-foot">
        문 연 매장 = 운영 + 확인 필요. 계약 만료는 가맹점만 챙겨요 (만료 180~90일 전이 가맹사업법 갱신 · 조건 변경 통지 기간). 빠진 정보 = 사업자등록번호 · 점주 연락처 · 점주 이메일 · 계약 기간 · 로열티 조건 · POS 중 빈 것.
      </p>
    </div>
  );
}

/* ---------- 윗부분 왼쪽 ---------- */
function HeroK({ list, todos, need }: { list: Store[]; todos: Todo[]; need: number }) {
  const live = list.filter((s) => s.status === 'OPEN' || s.status === 'CHECK');
  const prep = list.filter((s) => s.status === 'PREPARING').sort((a, b) => (a.contractStart ?? '9').localeCompare(b.contractStart ?? '9'));
  const parts: [string, number, string][] = [
    ['ok', live.filter((s) => s.status === 'OPEN').length, '운영'],
    ['warn', live.filter((s) => s.status === 'CHECK').length, '확인 필요'],
    ['prep', prep.length, '오픈 준비'],
  ];
  const past = todos.filter((t) => t.kind === 'past').length;
  const soon = todos.filter((t) => t.kind === 'd90' || t.kind === 'd180').length;
  const regions = new Map<string, number>();
  for (const s of live) regions.set(regionOf(s), (regions.get(regionOf(s)) ?? 0) + 1);
  const rs = [...regions].sort((a, b) => b[1] - a[1]);
  return (
    <div className="tb-hero-k">
      <p className="tb-hero-l">문 연 매장</p>
      <p className="tb-hero-v">
        {live.length}
        <span className="tb-u">곳</span>
      </p>
      <p className="tb-hero-d">
        {need ? <TbTag tone="warn">챙길 매장 {need}곳</TbTag> : <TbTag tone="info">챙길 매장 없음</TbTag>}
        <span>{prep.length ? `오픈 준비 ${prep.length}곳 더` : `직영 ${live.filter((s) => s.type === 'DIRECT').length} · 가맹 ${live.filter((s) => s.type === 'FRANCHISE').length}`}</span>
      </p>
      <div className="tb-lvbar tb-stores-lvbar" role="img" aria-label={parts.map(([, v, l]) => `${l} ${v}곳`).join(', ')}>
        {parts.map(([k, v]) => (v ? <i key={k} className={`is-${k}`} style={{ flexGrow: v }} /> : null))}
      </div>
      <p className="tb-lvbar-l tb-stores-lvbar-l">
        {parts
          .filter(([, v]) => v)
          .map(([k, v, l]) => (
            <span key={k}>
              <i className={`is-${k}`} />
              {l} {v}
            </span>
          ))}
      </p>
      <dl className="tb-kv">
        <div>
          <dt>직영 · 가맹</dt>
          <dd>
            <span>직영 {live.filter((s) => s.type === 'DIRECT').length}</span>가맹 {live.filter((s) => s.type === 'FRANCHISE').length}곳
          </dd>
        </div>
        <div>
          <dt>오픈 준비</dt>
          <dd>{prep.length ? <><span>{short(prep[0])}{prep[0].contractStart ? ` ${md(prep[0].contractStart)}` : ''}</span>{prep.length}곳</> : '없음'}</dd>
        </div>
        <div>
          <dt>가맹계약 만료</dt>
          <dd>
            {past || soon ? (
              <>
                <span className={past ? 'is-down' : ''}>{past ? `지남 ${past}` : ''}{past && soon ? ' · ' : ''}{soon ? `180일 안 ${soon}` : ''}</span>
                {past + soon}곳
              </>
            ) : (
              '없음'
            )}
          </dd>
        </div>
        <div>
          <dt>시 · 도</dt>
          <dd>
            <span>{rs.slice(0, 2).map(([r, n]) => `${r} ${n}`).join(' · ')}{rs.length > 2 ? ' · …' : ''}</span>
            {rs.length}곳
          </dd>
        </div>
      </dl>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 A: 챙길 매장 ---------- */
function TopTodo({ todos, can, canWrite, onShow, onEdit }: { todos: Todo[]; can: Can; canWrite: boolean; onShow: (s: Store) => void; onEdit: (s: Store) => void }) {
  const [more, setMore] = useState(false);
  const N = 5;
  const shown = more ? todos : todos.slice(0, N);
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>챙길 매장</h2>
        <p>{todos.length ? `${todos.length}건 · 급한 순` : '없어요'}</p>
      </header>
      {todos.length ? (
        <ul className="tb-stores-todo">
          {shown.map((x) => (
            <li key={`${x.kind}-${x.s.id}`}>
              <Lv tone={x.tone}>{x.tag}</Lv>
              <button type="button" className="txt" onClick={() => onShow(x.s)}>
                <span className="t">{x.t}</span>
                <span className="d">{x.d}</span>
              </button>
              <TodoBtn x={x} can={can} canWrite={canWrite} onShow={onShow} onEdit={onEdit} />
            </li>
          ))}
        </ul>
      ) : (
        <p className="tb-empty">확인할 매장 · 끝나 가는 가맹계약 · 빠진 정보가 없어요</p>
      )}
      {todos.length > N ? (
        <button type="button" className="tb-btn-text tb-btn tb-stores-more" onClick={() => setMore((v) => !v)}>
          {more ? '줄이기' : `${todos.length - N}건 더 보기`}
        </button>
      ) : null}
    </div>
  );
}
function TodoBtn({ x, can, canWrite, onShow, onEdit }: { x: Todo; can: Can; canWrite: boolean; onShow: (s: Store) => void; onEdit: (s: Store) => void }) {
  if ((x.kind === 'past' || x.kind === 'd90' || x.kind === 'd180') && can.contract)
    return (
      <Link className="tb-btn" href="/contract?tab=expiry">
        계약서
      </Link>
    );
  if (x.kind === 'prep' && can.open)
    return (
      <Link className="tb-btn" href="/open">
        가맹 개설
      </Link>
    );
  if (x.kind === 'miss' && canWrite)
    return (
      <button type="button" className="tb-btn" onClick={() => onEdit(x.s)}>
        채우기
      </button>
    );
  return (
    <button type="button" className="tb-btn" onClick={() => onShow(x.s)}>
      정보 보기
    </button>
  );
}

/* ---------- 윗부분 오른쪽 B: 지역 판 (시 · 도 칸 지도) ---------- */
function TopGeo({ list, region, setRegion, onShow, td }: { list: Store[]; region: string; setRegion: (r: string) => void; onShow: (s: Store) => void; td: string }) {
  const by = new Map<string, Store[]>();
  for (const s of list) by.set(regionOf(s), [...(by.get(regionOf(s)) ?? []), s]);
  const known = new Set(TILE.map(([r]) => r));
  const extra = [...by.keys()].filter((r) => !known.has(r));
  const rank = [...by].sort((a, b) => b[1].length - a[1].length);
  const max = rank[0]?.[1].length ?? 1;
  const cur = region ? by.get(region) ?? [] : [];
  const step = (n: number) => (!n ? 0 : n >= Math.max(5, max * 0.6) ? 3 : n >= 2 ? 2 : 1);
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>지역 판</h2>
        <p>칸을 누르면 아래 목록도 그 지역만 보여요</p>
      </header>
      <div className="tb-stores-geo">
        <div className="tb-stores-tiles" role="group" aria-label="시 · 도별 매장 수">
          {TILE.map(([r, c, w]) => {
            const n = by.get(r)?.length ?? 0;
            return (
              <button
                key={r}
                type="button"
                className={`t is-${step(n)}`}
                style={{ gridColumn: c, gridRow: w }}
                disabled={!n}
                aria-pressed={region === r}
                onClick={() => setRegion(region === r ? '' : r)}
              >
                <span className="r">{r}</span>
                <span className="v">{n || ''}</span>
              </button>
            );
          })}
        </div>
        <div className="tb-stores-geo-l">
          {region ? (
            <>
              <p className="h">
                <b>{region}</b>
                {cur.length}곳
                <button type="button" className="tb-btn tb-btn-text" onClick={() => setRegion('')}>
                  전체 보기
                </button>
              </p>
              <ul>
                {cur.map((s) => {
                  const c = contractOf(s, td);
                  return (
                    <li key={s.id}>
                      <button type="button" onClick={() => onShow(s)}>
                        <span className="n">{short(s)}</span>
                        <span className="c">{cityOf(s)}</span>
                        <span className="g">
                          <StLv st={s.status} quiet />
                          {c.lv === 'past' || c.lv === 'd90' ? <Lv tone="risk">{leftText(c.left)}</Lv> : c.lv === 'd180' ? <Lv tone="warn">{leftText(c.left)}</Lv> : null}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          ) : (
            <>
              <p className="h">
                <b>시 · 도별</b>
                {rank.length}곳에 {list.length}개 매장
              </p>
              <ul className="is-rank">
                {rank.map(([r, ss]) => (
                  <li key={r}>
                    <button type="button" onClick={() => setRegion(r)}>
                      <span className="n">{r}</span>
                      <span className="bar">
                        <i style={{ width: `${(ss.length / max) * 100}%` }} />
                      </span>
                      <span className="v">{ss.length}곳</span>
                    </button>
                  </li>
                ))}
              </ul>
              {extra.length ? <p className="tb-foot">칸 지도에 없는 지역: {extra.join(' · ')}</p> : null}
            </>
          )}
        </div>
      </div>
    </div>
  );
}

/* ---------- 윗부분 오른쪽 C: 문 연 해 (벽돌 하나 = 매장 하나) ---------- */
/** 한 줄 풀이: 가장 많이 연 해 · 올해 · 오픈 예정 */
function yearsSay(brand: Store[], years: number[], ty: number) {
  const n = (y: number) => brand.filter((s) => Number(s.contractStart!.slice(0, 4)) === y).length;
  const past = years.filter((y) => y < ty);
  const max = Math.max(0, ...past.map(n));
  const top = past.filter((y) => max && n(y) === max).map((y) => `${String(y).slice(2)}년`);
  const next = brand.filter((s) => s.status === 'PREPARING').length;
  const closed = brand.filter((s) => s.status === 'CLOSED').length;
  return [
    top.length ? `가장 많이 연 해 ${top.join(' · ')} (${max}곳${top.length > 1 ? '씩' : ''})` : null,
    `올해 ${n(ty)}곳`,
    next ? `오픈 준비 ${next}곳` : null,
    closed ? `폐업 ${closed}곳` : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

function TopYears({ all, td, onShow }: { all: Store[]; td: string; onShow: (s: Store) => void }) {
  const brand = all.filter((s) => s.type !== 'PARTNER' && s.contractStart);
  const y0 = Math.min(...brand.map((s) => Number(s.contractStart!.slice(0, 4))));
  const y1 = Math.max(Number(td.slice(0, 4)), ...brand.map((s) => Number(s.contractStart!.slice(0, 4))));
  const years = Number.isFinite(y0) ? Array.from({ length: y1 - y0 + 1 }, (_, i) => y0 + i) : [];
  const ty = Number(td.slice(0, 4));
  let acc = 0;
  return (
    <div className="tb-hero-c">
      <header className="tb-sec-h">
        <h2>문 연 해</h2>
        <p>계약 시작일 기준 · 벽돌 하나가 매장 하나</p>
      </header>
      {years.length ? (
        <>
          <div className="tb-stores-yrs" style={{ gridTemplateColumns: `repeat(${years.length}, minmax(0, 1fr))` }}>
            {years.map((y) => {
              const ss = brand.filter((s) => Number(s.contractStart!.slice(0, 4)) === y).sort((a, b) => a.contractStart!.localeCompare(b.contractStart!));
              acc += ss.filter((s) => s.status !== 'CLOSED' && s.status !== 'PREPARING').length;
              return (
                <div key={y} className={`col ${y === ty ? 'is-now' : ''} ${y > ty ? 'is-next' : ''}`}>
                  <div className="stk">
                    {ss.map((s) => (
                      <button key={s.id} type="button" className={`b is-${s.status.toLowerCase()}`} title={`${short(s)} · ${STATUS_LABEL[s.status]} · ${dot(s.contractStart)} 계약 시작`} onClick={() => onShow(s)}>
                        {short(s).replace(/점$/, '')}
                      </button>
                    ))}
                  </div>
                  <p className="y" title={`${y}년까지 문 연 매장 ${acc}곳`}>
                    {y === ty ? '올해' : `${String(y).slice(2)}년`}
                  </p>
                  <p className="c">{ss.length ? `+${ss.length}` : '—'}</p>
                </div>
              );
            })}
          </div>
          <p className="tb-stores-yrs-s">{yearsSay(brand, years, ty)}</p>
          <p className="tb-legend tb-stores-yrs-k">
            <span><i className="tb-sw tb-stores-sw is-open" />운영</span>
            <span><i className="tb-sw tb-stores-sw is-check" />확인 필요</span>
            <span><i className="tb-sw tb-stores-sw is-preparing" />오픈 준비</span>
            <span><i className="tb-sw tb-stores-sw is-closed" />폐업</span>
          </p>
        </>
      ) : (
        <p className="tb-empty">계약 시작일이 있는 매장이 없어요</p>
      )}
    </div>
  );
}

/* ---------- 매장 목록 ---------- */
function Directory({
  v,
  list,
  need,
  td,
  can,
  canWrite,
  q,
  setQ,
  f,
  setF,
  region,
  setRegion,
  sort,
  setSort,
  onShow,
  onEdit,
}: {
  v: string;
  list: Store[];
  need: Set<string>;
  td: string;
  can: Can;
  canWrite: boolean;
  q: string;
  setQ: (v: string) => void;
  f: F;
  setF: (v: F) => void;
  region: string;
  setRegion: (v: string) => void;
  sort: Sort;
  setSort: (v: Sort) => void;
  onShow: (s: Store) => void;
  onEdit: (s: Store) => void;
}) {
  const chips: [F, string, number][] = [
    ['all', '전체', list.length],
    ['DIRECT', '직영', list.filter((s) => s.type === 'DIRECT').length],
    ['FRANCHISE', '가맹', list.filter((s) => s.type === 'FRANCHISE').length],
    ['PREPARING', '오픈 준비', list.filter((s) => s.status === 'PREPARING').length],
    ['need', '챙길 곳', need.size],
  ];
  const regions = new Map<string, number>();
  for (const s of list) regions.set(regionOf(s), (regions.get(regionOf(s)) ?? 0) + 1);
  const rOpts: TbOption[] = [{ value: '', label: '전체' }, ...[...regions].sort((a, b) => b[1] - a[1]).map(([r, n]) => ({ value: r, label: r, hint: `${n}곳` }))];
  const sOpts: TbOption[] = [
    { value: 'code', label: '등록 순' },
    { value: 'name', label: '이름 순' },
    { value: 'end', label: '계약 만료 가까운 순' },
  ];
  const shown = list
    .filter((s) => (f === 'all' ? true : f === 'need' ? need.has(s.id) : f === 'PREPARING' ? s.status === 'PREPARING' : s.type === f))
    .filter((s) => !region || regionOf(s) === region)
    .filter((s) => hit(s, q))
    .sort((a, b) =>
      sort === 'name'
        ? short(a).localeCompare(short(b), 'ko')
        : sort === 'end'
          ? (contractOf(a, td).watch ? a.contractEnd ?? '9' : '9').localeCompare(contractOf(b, td).watch ? b.contractEnd ?? '9' : '9')
          : a.code.localeCompare(b.code),
    );
  const off = f !== 'all' || !!region || !!q.trim();
  const clear = () => {
    setF('all');
    setRegion('');
    setQ('');
  };
  return (
    <TbPanel className="tb-stores-dir">
      <header className="tb-sec-h">
        <h2>매장 목록</h2>
        <p>{off ? `${shown.length}곳 · 전체 ${list.length}곳` : `${list.length}곳`}</p>
      </header>
      <div className="tb-stores-tbar">
        <span className="tb-stores-qi">
          <Ico n="search" />
          <input className="tb-in tb-stores-in" aria-label="매장 찾기" placeholder="매장 · 점주 · 전화 · 주소" value={q} onChange={(e) => setQ(e.target.value)} />
        </span>
        <div className="tb-chips" role="group" aria-label="구분으로 거르기">
          {chips.map(([k, l, n]) => (
            <button key={k} type="button" className="tb-chip" aria-pressed={f === k} disabled={!n && k !== 'all'} onClick={() => setF(k)}>
              {l} {n}
            </button>
          ))}
        </div>
        <span className="tb-stores-sel">
          <TbSelect label="지역" value={region} options={rOpts} onChange={setRegion} />
          <TbSelect label="정렬" value={sort} options={sOpts} onChange={(x) => setSort(x as Sort)} />
        </span>
      </div>
      {!shown.length ? (
        <p className="tb-empty tb-stores-empty">
          {q.trim() ? `'${q.trim()}'에 맞는 매장이 없어요.` : '이 조건에 맞는 매장이 없어요.'}
          <button type="button" className="tb-btn" onClick={clear}>
            거르기 풀기
          </button>
        </p>
      ) : v === 'b' ? (
        <ListB shown={shown} td={td} onShow={onShow} />
      ) : (
        <ListA shown={shown} td={td} can={can} canWrite={canWrite} onShow={onShow} onEdit={onEdit} />
      )}
    </TbPanel>
  );
}

/** 줄 오른쪽 짧은 이름표: 상태(운영이면 없음) · 계약 만료 · 빠진 정보 */
function Flags({ s, td, noContract }: { s: Store; td: string; noContract?: boolean }) {
  const c = contractOf(s, td);
  const miss = missingOf(s).length;
  return (
    <span className="tb-stores-flags">
      <StLv st={s.status} quiet />
      {noContract ? null : c.lv === 'past' || c.lv === 'd90' ? <Lv tone="risk">{c.left! < 0 ? '계약 만료' : leftText(c.left)}</Lv> : c.lv === 'd180' ? <Lv tone="warn">{leftText(c.left)}</Lv> : null}
      {miss ? <Lv tone="warn">빠진 정보 {miss}</Lv> : null}
    </span>
  );
}

/* 목록 A: 왼쪽 짧은 목록 + 오른쪽 고른 매장 정보 (본문이 좁으면 옆 칸 대신 정보 창) */
function ListA({ shown, td, can, canWrite, onShow, onEdit }: { shown: Store[]; td: string; can: Can; canWrite: boolean; onShow: (s: Store) => void; onEdit: (s: Store) => void }) {
  const [sel, setSel] = useState('');
  const side = useRef<HTMLDivElement>(null);
  const cur = shown.find((s) => s.id === sel) ?? shown[0];
  useEffect(() => {
    // 고른 매장이 걸러져 사라지면 첫 매장으로
    if (sel && !shown.some((s) => s.id === sel)) setSel('');
  }, [shown, sel]);
  const pick = (s: Store) => {
    if (side.current && getComputedStyle(side.current).display === 'none') return onShow(s);
    setSel(s.id);
  };
  return (
    <div className="tb-stores-md">
      <ul className="tb-stores-ls" aria-label="매장">
        {shown.map((s) => (
          <li key={s.id}>
            <button type="button" className="tb-stores-li" aria-current={cur?.id === s.id ? 'true' : undefined} onClick={() => pick(s)}>
              <span className="n">
                {short(s)}
                {s.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
              </span>
              <span className="s">
                {placeOf(s)}
                {s.ownerName ? ` · ${s.ownerName}` : ''}
              </span>
              <span className="x is-p">{s.phone ?? '—'}</span>
              <span className="x is-o">{s.ownerPhone ? `점주 ${s.ownerPhone}` : '—'}</span>
              <Flags s={s} td={td} />
            </button>
          </li>
        ))}
      </ul>
      <div className="tb-stores-side" ref={side} aria-live="polite">
        {cur ? (
          <>
            <StoreSheet s={cur} td={td} can={can} />
            {canWrite ? (
              <p className="tb-stores-side-a">
                <button type="button" className="tb-btn" onClick={() => onEdit(cur)}>
                  <Ico n="pen" />
                  정보 고치기
                </button>
              </p>
            ) : null}
          </>
        ) : null}
      </div>
    </div>
  );
}

/* 목록 B: 시 · 도로 묶은 줄 (누르면 정보 창) */
function ListB({ shown, td, onShow }: { shown: Store[]; td: string; onShow: (s: Store) => void }) {
  const groups = new Map<string, Store[]>();
  for (const s of shown) groups.set(regionOf(s), [...(groups.get(regionOf(s)) ?? []), s]);
  const gs = [...groups].sort((a, b) => b[1].length - a[1].length);
  return (
    <div className="tb-stores-grp">
      <div className="tb-stores-bh" aria-hidden="true">
        <span>매장</span>
        <span>매장 전화</span>
        <span>점주</span>
        <span>가맹계약</span>
        <span />
      </div>
      {gs.map(([r, ss]) => (
        <section key={r}>
          <h3>
            {r}
            <span>{ss.length}곳</span>
          </h3>
          {ss.map((s) => {
            const c = contractOf(s, td);
            return (
              <div key={s.id} className="tb-stores-br">
                <button type="button" className="nm" onClick={() => onShow(s)}>
                  <span className="n">
                    {short(s)}
                    {s.type === 'DIRECT' ? <TbTag tone="info">직영</TbTag> : null}
                    <Flags s={s} td={td} noContract />
                  </span>
                  <span className="s">{s.address ?? '주소 없음'}</span>
                </button>
                <span className="v">{s.phone ?? '—'}</span>
                <span className="o">
                  <span>{s.ownerName ?? '—'}</span>
                  <span className="s">{s.ownerPhone ?? ''}</span>
                </span>
                <span className="c">
                  {c.watch || c.lv === 'before' ? <CBar s={s} td={td} /> : <span className="s">{s.type === 'DIRECT' ? '직영 · 만료 알림 없음' : '—'}</span>}
                </span>
                <button type="button" className="tb-btn" onClick={() => onShow(s)}>
                  정보
                </button>
              </div>
            );
          })}
        </section>
      ))}
    </div>
  );
}
